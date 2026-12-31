import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { samePath } from "./path-normalize.mjs";
import { contract } from "./test-contract-helpers.mjs";

const scheduler = fileURLToPath(new URL("./scheduler.mjs", import.meta.url));
const root = mkdtempSync(join(tmpdir(), "scheduler-resume-"));

function git(...args) {
  const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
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
  ]), null, 2));
  writeFileSync(join(root, "docs", "specs", "demo.state.md"), "# State\n");
  writeFileSync(join(root, "verify.mjs"), "process.exit(0)");
  writeFileSync(join(root, "fake-agent.mjs"), `import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
const id = process.env.FEATURE_ID;
appendFileSync("agent-runs.log", id + "\\n");
mkdirSync("out", { recursive: true });
writeFileSync("out/" + id + ".txt", id);
spawnSync("git", ["add", "out", "agent-runs.log"], { stdio: "inherit" });
process.exit(spawnSync("git", ["commit", "-m", "implement " + id], { stdio: "inherit" }).status);
`);
  writeFileSync(join(root, "fake-eval.mjs"), `import { existsSync } from "node:fs";
const id = process.env.FEATURE_ID;
if (id === "A" && existsSync("out/A.txt")) {
  console.log(JSON.stringify({ verdict: "PASS", reason: "automated ok, needs human" }));
} else if (id === "B" && existsSync("out/B.txt")) {
  console.log(JSON.stringify({ verdict: "PASS", reason: "ok" }));
} else {
  console.log(JSON.stringify({ verdict: "FAIL", reason: "missing output" }));
}
`);
  git("add", ".");
  git("commit", "-m", "fixture");

  const first = run();
  assert.equal(first.status, 0, `${first.stdout}\n${first.stderr}`);
  const branch = first.stdout.match(/^branch: (.+)$/m)?.[1]?.trim();
  assert.ok(branch, first.stdout);
  assert.match(first.stdout, /awaiting_human: A/);
  const integration = first.stdout.match(/^worktree: (.+)$/m)?.[1]?.trim();
  assert.ok(existsSync(join(integration, ".harness", "status.json")));
  const status = JSON.parse(readFileSync(join(integration, ".harness", "status.json"), "utf8"));
  assert.equal(status.features.A.state, "awaiting_human");
  assert.equal(status.features.B.state, "merged");
  const firstAgents = readFileSync(join(integration, "agent-runs.log"), "utf8").trim().split(/\n/);
  assert.deepEqual(firstAgents.sort(), ["A", "B"]);

  // Resume must work while the previous integration worktree is still registered
  // (run-l-harness auto-retry leaves it in place).
  assert.ok(existsSync(integration), "prior integration worktree must still exist");
  const listed = spawnSync("git", ["worktree", "list"], { cwd: root, encoding: "utf8" });
  assert.match(listed.stdout, new RegExp(branch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));

  const second = run({ HARNESS_RESUME_FROM: branch });
  assert.equal(second.status, 0, `${second.stdout}\n${second.stderr}`);
  const secondIntegration = second.stdout.match(/^worktree: (.+)$/m)?.[1]?.trim();
  assert.ok(samePath(secondIntegration, integration), "resume should reuse the existing integration worktree");
  const resumedStatus = JSON.parse(readFileSync(join(secondIntegration, ".harness", "status.json"), "utf8"));
  assert.equal(resumedStatus.features.A.state, "awaiting_human");
  assert.equal(resumedStatus.features.B.state, "merged");
  const secondAgents = existsSync(join(secondIntegration, "agent-runs.log"))
    ? readFileSync(join(secondIntegration, "agent-runs.log"), "utf8").trim().split(/\n/)
    : [];
  assert.deepEqual(secondAgents.sort(), ["A", "B"], "resume must not re-run generators");
  const eventsPath = second.stdout.match(/^events: (.+)$/m)?.[1]?.trim();
  const events = readFileSync(eventsPath, "utf8").split(/\r?\n/).filter(Boolean).map(JSON.parse);
  assert.ok(events.some((event) => event.type === "feature_state" && event.feature === "A" && event.resumed));
  assert.ok(!events.some((event) => event.type === "worker_start"));
  console.log("scheduler resume: OK");
} finally {
  rmSync(root, { recursive: true, force: true });
}
