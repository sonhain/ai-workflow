import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { samePath } from "./path-normalize.mjs";
import { contract, featuresOf } from "./test-contract-helpers.mjs";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const scheduler = join(scriptDir, "scheduler.mjs");
const accept = join(scriptDir, "accept-features.mjs");
const root = mkdtempSync(join(tmpdir(), "accept-resume-"));

function git(...args) {
  const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

function runScheduler(env = {}) {
  return spawnSync(process.execPath, [scheduler], {
    cwd: root,
    encoding: "utf8",
    timeout: 120000,
    env: {
      ...process.env,
      TARGET_DIR: root,
      TASK: "demo",
      HARNESS_WORKERS: "1",
      MAX_LOOPS: "6",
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
      description: "depends on A",
      steps: ["node --version"],
      depends_on: ["A"],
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

  const first = runScheduler();
  // A awaits human; dependent B stays unfinished → exit 3.
  assert.equal(first.status, 3, `${first.stdout}\n${first.stderr}`);
  const branch = first.stdout.match(/^branch: (.+)$/m)?.[1]?.trim();
  const integration = first.stdout.match(/^worktree: (.+)$/m)?.[1]?.trim();
  assert.ok(branch && integration, first.stdout);
  assert.match(first.stdout, /awaiting_human: A/);
  assert.match(first.stdout, /unfinished: B/);

  const beforeAccept = featuresOf(JSON.parse(readFileSync(join(integration, "docs", "specs", "demo.features.json"), "utf8")));
  assert.equal(beforeAccept.find((f) => f.id === "A").passes, false);
  assert.equal(beforeAccept.find((f) => f.id === "B").passes, false);

  // Accept from the main checkout — must land on the integration branch.
  const accepted = spawnSync(process.execPath, [accept, "A"], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, TARGET_DIR: root, TASK: "demo" },
  });
  assert.equal(accepted.status, 0, `${accepted.stdout}\n${accepted.stderr}`);
  assert.match(accepted.stdout, /accepted: A/);
  const acceptedWorktree = accepted.stdout.match(/^worktree: (.+)$/m)?.[1]?.trim();
  assert.ok(samePath(acceptedWorktree, integration), accepted.stdout);

  const afterAccept = featuresOf(JSON.parse(readFileSync(join(integration, "docs", "specs", "demo.features.json"), "utf8")));
  assert.equal(afterAccept.find((f) => f.id === "A").passes, true, "accept must set passes on integration");
  assert.equal(afterAccept.find((f) => f.id === "B").passes, false);
  const mainFeatures = featuresOf(JSON.parse(readFileSync(join(root, "docs", "specs", "demo.features.json"), "utf8")));
  assert.equal(mainFeatures.find((f) => f.id === "A").passes, false, "main checkout must stay unchanged");

  const second = runScheduler({ HARNESS_RESUME_FROM: branch });
  assert.equal(second.status, 0, `${second.stdout}\n${second.stderr}`);
  const secondIntegration = second.stdout.match(/^worktree: (.+)$/m)?.[1]?.trim();
  const resumed = featuresOf(JSON.parse(readFileSync(join(secondIntegration, "docs", "specs", "demo.features.json"), "utf8")));
  assert.equal(resumed.find((f) => f.id === "A").passes, true);
  assert.equal(resumed.find((f) => f.id === "B").passes, true, "B should merge after A is accepted");
  const eventsPath = second.stdout.match(/^events: (.+)$/m)?.[1]?.trim();
  const events = readFileSync(eventsPath, "utf8").split(/\r?\n/).filter(Boolean).map(JSON.parse);
  assert.ok(events.some((e) => e.type === "feature_state" && e.feature === "A" && e.state === "merged" && e.resumed));
  assert.ok(events.some((e) => e.type === "worker_start" && e.feature === "B"));
  assert.ok(!events.some((e) => e.type === "worker_start" && e.feature === "A"));
  console.log("accept then resume: OK");
} finally {
  rmSync(root, { recursive: true, force: true });
}
