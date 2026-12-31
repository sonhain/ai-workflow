import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const scheduler = fileURLToPath(new URL("./scheduler.mjs", import.meta.url));
const root = mkdtempSync(join(tmpdir(), "scheduler-awaiting-no-retry-"));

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
  writeFileSync(join(root, "docs", "specs", "demo.features.json"), JSON.stringify({
    features: [
      {
        id: "F8",
        description: "needs human",
        steps: ["node --version"],
        acceptance_steps: ["MANUAL: confirm F8"],
        needs_human: true,
        depends_on: [],
        files: ["out/F8.txt"],
        passes: false,
      },
      {
        id: "F9",
        description: "depends on F8",
        steps: ["node --version"],
        depends_on: ["F8"],
        files: ["out/F9.txt"],
        passes: false,
      },
    ],
    invariants: [
      {
        id: "f8-f9-linked",
        description: "placeholder for both features",
        features: ["F8", "F9"],
        test: "true",
      },
    ],
  }, null, 2));
  writeFileSync(join(root, "docs", "specs", "demo.state.md"), "# State\n");
  writeFileSync(join(root, "verify.mjs"), "process.exit(0)");
  writeFileSync(join(root, "fake-agent.mjs"), `import { mkdirSync, writeFileSync, appendFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
const id = process.env.FEATURE_ID;
appendFileSync("agent-runs.log", id + "\\n");
mkdirSync("out", { recursive: true });
writeFileSync("out/" + id + ".txt", id);
spawnSync("git", ["add", "out", "agent-runs.log"], { stdio: "inherit" });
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
      MAX_LOOPS: "8",
      HARNESS_FEATURE_MAX_LOOPS: "2",
      HARNESS_FEATURE_MAX_FAILS: "2",
      HARNESS_HEARTBEAT_SEC: "3600",
      HARNESS_EVALUATE_FIRST: "0",
      HARNESS_MERGE_VERIFY_CMD: "node verify.mjs",
      AGENT_CMD: "node fake-agent.mjs",
      EVAL_CMD: "node fake-eval.mjs",
    },
  });
  assert.equal(result.status, 3, `${result.stdout}\n${result.stderr}`);
  assert.match(result.stdout, /awaiting_human: F8/);
  assert.match(result.stdout, /unfinished: F9/);
  assert.doesNotMatch(result.stdout, /parked: F8/);

  const eventsPath = result.stdout.match(/^events: (.+)$/m)?.[1]?.trim();
  const integration = result.stdout.match(/^worktree: (.+)$/m)?.[1]?.trim();
  assert.ok(eventsPath && integration, result.stdout);
  const events = readFileSync(eventsPath, "utf8").split(/\r?\n/).filter(Boolean).map(JSON.parse);
  const starts = events.filter((e) => e.type === "worker_start" && e.feature === "F8");
  assert.equal(starts.length, 1, `F8 must not be re-queued, got ${starts.map((s) => s.worker)}`);
  assert.ok(existsSync(join(integration, "out", "F8.txt")), "F8 work must land on integration");
  assert.ok(existsSync(join(integration, "docs", "specs", "demo.acceptance.md")));
  const acceptance = readFileSync(join(integration, "docs", "specs", "demo.acceptance.md"), "utf8");
  assert.match(acceptance, /F8/);
  const status = JSON.parse(readFileSync(join(integration, ".harness", "status.json"), "utf8"));
  assert.equal(status.features.F8.state, "awaiting_human");
  assert.equal(status.features.F9.state, "pending");
  console.log("scheduler awaiting no-retry: OK");
} finally {
  rmSync(root, { recursive: true, force: true });
}
