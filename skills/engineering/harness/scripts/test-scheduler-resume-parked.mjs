import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { contract, featuresOf } from "./test-contract-helpers.mjs";

const scheduler = fileURLToPath(new URL("./scheduler.mjs", import.meta.url));
const root = mkdtempSync(join(tmpdir(), "scheduler-resume-parked-"));

function git(...args) {
  const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
}

function run(env = {}) {
  return spawnSync(process.execPath, [scheduler], {
    cwd: root,
    encoding: "utf8",
    timeout: 120000,
    env: {
      ...process.env,
      TARGET_DIR: root,
      TASK: "demo",
      HARNESS_WORKERS: "1",
      MAX_LOOPS: "4",
      HARNESS_FEATURE_MAX_LOOPS: "1",
      HARNESS_FEATURE_MAX_FAILS: "2",
      HARNESS_HEARTBEAT_SEC: "3600",
      HARNESS_MERGE_VERIFY_CMD: "node verify.mjs",
      AGENT_CMD: "node fake-agent.mjs",
      EVAL_CMD: "node fake-eval.mjs",
      ...env,
    },
  });
}

try {
  git("init");
  git("config", "user.email", "harness@example.test");
  git("config", "user.name", "Harness Test");
  mkdirSync(join(root, "docs", "specs"), { recursive: true });
  writeFileSync(join(root, ".gitignore"), ".worktrees/\n.harness/\n");
  writeFileSync(join(root, "docs", "specs", "demo.features.json"), JSON.stringify(contract([
    {
      id: "A",
      description: "flaky then ok",
      steps: ["node verify.mjs"],
      depends_on: [],
      files: ["out/A.txt"],
      passes: false,
    },
  ]), null, 2));
  writeFileSync(join(root, "docs", "specs", "demo.state.md"), "# State\n");
  writeFileSync(join(root, "verify.mjs"), "process.exit(0)");
  // Fail until RESUME_OK=1 is set (simulates a fix applied before auto-retry).
  writeFileSync(join(root, "fake-agent.mjs"), `import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
if (process.env.RESUME_OK !== "1") process.exit(1);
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

  const first = run();
  assert.equal(first.status, 2, `${first.stdout}\n${first.stderr}`);
  assert.match(first.stdout, /parked: A/);
  const branch = first.stdout.match(/^branch: (.+)$/m)?.[1]?.trim();
  const integration = first.stdout.match(/^worktree: (.+)$/m)?.[1]?.trim();
  assert.ok(branch && integration);
  const status = JSON.parse(readFileSync(join(integration, ".harness", "status.json"), "utf8"));
  assert.equal(status.features.A.state, "parked");
  assert.ok(status.features.A.failures >= 2);
  assert.ok(existsSync(integration), "prior worktree remains for resume");

  const second = run({ HARNESS_RESUME_FROM: branch, RESUME_OK: "1" });
  assert.equal(second.status, 0, `${second.stdout}\n${second.stderr}`);
  const eventsPath = second.stdout.match(/^events: (.+)$/m)?.[1]?.trim();
  const events = readFileSync(eventsPath, "utf8").split(/\r?\n/).filter(Boolean).map(JSON.parse);
  assert.ok(events.some((e) => e.type === "feature_state" && e.feature === "A" && e.unparked && e.state === "pending"));
  assert.ok(events.some((e) => e.type === "worker_start" && e.feature === "A"), "resume must retry parked features");
  assert.ok(events.some((e) => e.type === "merge_end" && e.feature === "A" && e.ok));
  const secondIntegration = second.stdout.match(/^worktree: (.+)$/m)?.[1]?.trim();
  const resumed = featuresOf(JSON.parse(readFileSync(join(secondIntegration, "docs", "specs", "demo.features.json"), "utf8")));
  assert.equal(resumed.find((f) => f.id === "A").passes, true);
  console.log("scheduler resume parked: OK");
} finally {
  rmSync(root, { recursive: true, force: true });
}
