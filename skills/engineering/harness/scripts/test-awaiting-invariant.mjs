import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const scheduler = fileURLToPath(new URL("./scheduler.mjs", import.meta.url));
const root = mkdtempSync(join(tmpdir(), "awaiting-invariant-"));

function git(...args) {
  const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
}

try {
  git("init");
  git("config", "user.email", "harness@example.test");
  git("config", "user.name", "Harness Test");
  mkdirSync(join(root, "docs", "specs"), { recursive: true });
  mkdirSync(join(root, "invariants"), { recursive: true });
  writeFileSync(join(root, ".gitignore"), ".worktrees/\n.harness/\n");
  writeFileSync(join(root, "docs", "specs", "demo.features.json"), JSON.stringify({
    features: [
      {
        id: "A",
        description: "manual A",
        steps: ["node --version"],
        acceptance_steps: ["MANUAL: confirm A"],
        needs_human: true,
        depends_on: [],
        files: ["out/A.txt"],
        passes: false,
      },
      {
        id: "B",
        description: "auto B",
        steps: ["node --version"],
        depends_on: [],
        files: ["out/B.txt"],
        passes: false,
      },
    ],
    invariants: [
      {
        id: "a-and-b-present",
        description: "both outputs exist once B merges after A awaits",
        features: ["A", "B"],
        test: "node invariants/a-and-b-present.mjs",
      },
    ],
  }, null, 2));
  writeFileSync(join(root, "docs", "specs", "demo.state.md"), "# State\n");
  writeFileSync(join(root, "verify.mjs"), "process.exit(0)");
  writeFileSync(join(root, "invariants", "a-and-b-present.mjs"),
    `import { existsSync } from "node:fs";
process.exit(existsSync("out/A.txt") && existsSync("out/B.txt") ? 0 : 1);
`);
  writeFileSync(join(root, "fake-agent.mjs"), `import { mkdirSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
const id = process.env.FEATURE_ID;
mkdirSync("out", { recursive: true });
writeFileSync("out/" + id + ".txt", id);
spawnSync("git", ["add", "out/" + id + ".txt"], { stdio: "inherit" });
process.exit(spawnSync("git", ["commit", "-m", "implement " + id], { stdio: "inherit" }).status);
`);
  writeFileSync(join(root, "fake-eval.mjs"), `console.log(JSON.stringify({ verdict: "PASS", reason: "ok" }));`);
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
      MAX_LOOPS: "6",
      HARNESS_FEATURE_MAX_LOOPS: "2",
      HARNESS_FEATURE_MAX_FAILS: "2",
      HARNESS_HEARTBEAT_SEC: "3600",
      HARNESS_EVALUATE_FIRST: "0",
      HARNESS_MERGE_VERIFY_CMD: "node verify.mjs",
      AGENT_CMD: "node fake-agent.mjs",
      EVAL_CMD: "node fake-eval.mjs",
    },
  });
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  assert.match(result.stdout, /awaiting_human: A/);
  const integration = result.stdout.match(/^worktree: (.+)$/m)?.[1]?.trim();
  assert.ok(existsSync(join(integration, "out", "A.txt")));
  assert.ok(existsSync(join(integration, "out", "B.txt")));
  const status = JSON.parse(readFileSync(join(integration, ".harness", "status.json"), "utf8"));
  assert.equal(status.features.A.state, "awaiting_human");
  assert.equal(status.features.B.state, "merged");
  assert.equal(status.invariants["a-and-b-present"]?.passed, true);
  const eventsPath = result.stdout.match(/^events: (.+)$/m)?.[1]?.trim();
  const events = readFileSync(eventsPath, "utf8").split(/\r?\n/).filter(Boolean).map(JSON.parse);
  assert.ok(events.some((e) =>
    e.type === "invariant_end" && e.invariant === "a-and-b-present" && e.ok === true && e.feature === "B",
  ));
  console.log("awaiting + invariant: OK");
} finally {
  rmSync(root, { recursive: true, force: true });
}
