import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { contract } from "./test-contract-helpers.mjs";

const scheduler = fileURLToPath(new URL("./scheduler.mjs", import.meta.url));
const root = mkdtempSync(join(tmpdir(), "scheduler-stale-lock-"));

function git(...args) {
  const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
}

try {
  git("init");
  git("config", "user.email", "harness@example.test");
  git("config", "user.name", "Harness Test");
  mkdirSync(join(root, "docs", "specs"), { recursive: true });
  mkdirSync(join(root, ".harness"), { recursive: true });
  writeFileSync(join(root, ".gitignore"), ".worktrees/\n.harness/\n");
  writeFileSync(join(root, "docs", "specs", "demo.features.json"), JSON.stringify(contract([
    {
      id: "A",
      description: "A",
      steps: ["node verify.mjs"],
      depends_on: [],
      files: ["out/A.txt"],
      passes: false,
    },
  ]), null, 2));
  writeFileSync(join(root, "docs", "specs", "demo.state.md"), "# State\n");
  writeFileSync(join(root, "verify.mjs"), "process.exit(0)");
  writeFileSync(join(root, "fake-agent.mjs"), `import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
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
  // Stale lock from a dead PID — old scheduler would wait 60s then park the feature.
  writeFileSync(join(root, ".harness", "merge.lock"), `${JSON.stringify({ pid: 2147483647, ts: 1 })}\n`);
  git("add", ".");
  git("commit", "-m", "fixture");

  const started = Date.now();
  const result = spawnSync(process.execPath, [scheduler], {
    cwd: root,
    encoding: "utf8",
    timeout: 120000,
    env: {
      ...process.env,
      TARGET_DIR: root,
      TASK: "demo",
      HARNESS_WORKERS: "1",
      MAX_LOOPS: "2",
      HARNESS_FEATURE_MAX_LOOPS: "1",
      HARNESS_FEATURE_MAX_FAILS: "2",
      HARNESS_HEARTBEAT_SEC: "3600",
      HARNESS_MERGE_VERIFY_CMD: "node verify.mjs",
      AGENT_CMD: "node fake-agent.mjs",
      EVAL_CMD: "node fake-eval.mjs",
    },
  });
  const elapsed = Date.now() - started;
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  assert.ok(elapsed < 45000, `stale lock must not burn the 60s wait (elapsed ${elapsed}ms)`);
  const eventsPath = result.stdout.match(/^events: (.+)$/m)?.[1]?.trim();
  const events = readFileSync(eventsPath, "utf8").split(/\r?\n/).filter(Boolean).map(JSON.parse);
  assert.ok(events.some((event) => event.type === "merge_end" && event.feature === "A" && event.ok));
  assert.ok(!existsSync(join(root, ".harness", "merge.lock")), "lock must be released");
  console.log("scheduler stale lock: OK");
} finally {
  rmSync(root, { recursive: true, force: true });
}
