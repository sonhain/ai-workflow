import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { contract } from "./test-contract-helpers.mjs";

const scheduler = fileURLToPath(new URL("./scheduler.mjs", import.meta.url));
const root = mkdtempSync(join(tmpdir(), "max-loops-warn-"));

function git(...args) {
  const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
}

try {
  git("init");
  git("config", "user.email", "harness@example.test");
  git("config", "user.name", "Harness Test");
  mkdirSync(join(root, "docs", "specs"), { recursive: true });
  writeFileSync(join(root, ".gitignore"), ".worktrees/\n.harness/\n");
  const features = ["A", "B", "C"].map((id) => ({
    id,
    description: id,
    steps: ["node verify.mjs"],
    depends_on: [],
    files: [`out/${id}.txt`],
    passes: false,
  }));
  writeFileSync(join(root, "docs", "specs", "demo.features.json"), JSON.stringify(contract(features), null, 2));
  writeFileSync(join(root, "docs", "specs", "demo.state.md"), "# State\n");
  writeFileSync(join(root, "verify.mjs"), "process.exit(0)");
  writeFileSync(join(root, "fake-agent.mjs"), `import { mkdirSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
const id = process.env.FEATURE_ID;
mkdirSync("out", { recursive: true });
writeFileSync("out/" + id + ".txt", id);
spawnSync("git", ["add", "out"], { stdio: "inherit" });
process.exit(spawnSync("git", ["commit", "-m", "implement " + id], { stdio: "inherit" }).status);
`);
  writeFileSync(join(root, "fake-eval.mjs"), `import { existsSync } from "node:fs";
const id = process.env.FEATURE_ID;
console.log(JSON.stringify(existsSync("out/" + id + ".txt")
  ? { verdict: "PASS", reason: "ok" }
  : { verdict: "FAIL", reason: "missing" }));
`);
  git("add", ".");
  git("commit", "-m", "fixture");

  const result = spawnSync(process.execPath, [scheduler], {
    cwd: root,
    encoding: "utf8",
    timeout: 120000,
    env: {
      ...process.env,
      TARGET_DIR: root,
      TASK: "demo",
      HARNESS_WORKERS: "1",
      MAX_LOOPS: "1",
      HARNESS_FEATURE_MAX_LOOPS: "1",
      HARNESS_FEATURE_MAX_FAILS: "1",
      HARNESS_HEARTBEAT_SEC: "3600",
      HARNESS_MERGE_VERIFY_CMD: "node verify.mjs",
      AGENT_CMD: "node fake-agent.mjs",
      EVAL_CMD: "node fake-eval.mjs",
    },
  });
  assert.match(
    result.stdout,
    /WARNING: MAX_LOOPS=1 is below 3 pending features/,
    result.stdout,
  );
  assert.match(result.stdout, /scheduler: task=demo.*MAX_LOOPS=1 \(from env\)/);
  console.log("max loops warn: OK");
} finally {
  rmSync(root, { recursive: true, force: true });
}
