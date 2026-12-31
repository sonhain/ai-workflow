import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ensureHarnessExcludes, assertHarnessClean } from "./harness-git-gate.mjs";
import { contract } from "./test-contract-helpers.mjs";

const scheduler = fileURLToPath(new URL("./scheduler.mjs", import.meta.url));
const root = mkdtempSync(join(tmpdir(), "awaiting-retry-gate-"));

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
      HARNESS_WORKERS: "2",
      MAX_LOOPS: "8",
      HARNESS_FEATURE_MAX_LOOPS: "2",
      HARNESS_FEATURE_MAX_FAILS: "2",
      HARNESS_HEARTBEAT_SEC: "3600",
      HARNESS_EVALUATE_FIRST: "0",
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
  // No .gitignore for .worktrees/.harness — desk-pilot retry died on exit 3 without that.
  assert.equal(existsSync(join(root, ".gitignore")), false);
  writeFileSync(join(root, "docs", "specs", "demo.features.json"), JSON.stringify(contract([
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
  // Per-feature outputs only — shared agent-runs.log would conflict under parallel merge.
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

  // Precondition: without excludes, an untracked .worktrees path dirties raw status.
  mkdirSync(join(root, ".worktrees", "probe"), { recursive: true });
  writeFileSync(join(root, ".worktrees", "probe", "x"), "x");
  const rawBefore = spawnSync("git", ["status", "--porcelain"], { cwd: root, encoding: "utf8" });
  assert.match(rawBefore.stdout, /\.worktrees/, "precondition: raw git status sees .worktrees without .gitignore");
  rmSync(join(root, ".worktrees"), { recursive: true, force: true });

  const first = run();
  assert.equal(first.status, 0, `${first.stdout}\n${first.stderr}`);
  assert.match(first.stdout, /awaiting_human: F8/);
  assert.doesNotMatch(first.stdout + first.stderr, /git status gate/);
  const branch = first.stdout.match(/^branch: (.+)$/m)?.[1]?.trim();
  const integration = first.stdout.match(/^worktree: (.+)$/m)?.[1]?.trim();
  const eventsPath = first.stdout.match(/^events: (.+)$/m)?.[1]?.trim();
  assert.ok(branch && integration && eventsPath, first.stdout);
  const events1 = readFileSync(eventsPath, "utf8").split(/\r?\n/).filter(Boolean).map(JSON.parse);
  assert.equal(events1.filter((e) => e.type === "worker_start" && e.feature === "F8").length, 1);
  assert.equal(events1.filter((e) => e.type === "worker_start" && e.feature === "B").length, 1);
  assert.ok(existsSync(join(integration, "out", "F8.txt")), "F8 work must land on integration");
  assert.ok(existsSync(join(integration, "out", "B.txt")));
  assert.ok(existsSync(join(integration, "docs", "specs", "demo.acceptance.md")));
  const status1 = JSON.parse(readFileSync(join(integration, ".harness", "status.json"), "utf8"));
  assert.equal(status1.features.F8.state, "awaiting_human");
  assert.equal(status1.features.B.state, "merged");

  // Harness wrote local excludes; repo still has no .gitignore entry for runtime dirs.
  assert.equal(existsSync(join(root, ".gitignore")), false);
  const exclude = readFileSync(join(root, ".git", "info", "exclude"), "utf8");
  assert.match(exclude, /\.worktrees\//);
  assert.match(exclude, /\.harness\//);
  // accept-features runs the gate from the integration worktree (.git is a file).
  assert.equal(ensureHarnessExcludes(integration), false);
  assertHarnessClean(integration);

  const second = run({ HARNESS_RESUME_FROM: branch });
  assert.equal(second.status, 0, `${second.stdout}\n${second.stderr}`);
  assert.doesNotMatch(second.stdout + second.stderr, /git status gate/);
  const eventsPath2 = second.stdout.match(/^events: (.+)$/m)?.[1]?.trim();
  const events2 = readFileSync(eventsPath2, "utf8").split(/\r?\n/).filter(Boolean).map(JSON.parse);
  assert.equal(
    events2.filter((e) => e.type === "worker_start" && e.feature === "F8").length,
    0,
    "resume must not redo awaiting_human F8",
  );
  assert.equal(
    events2.filter((e) => e.type === "worker_start").length,
    0,
    "resume with only awaiting_human + merged must start no workers",
  );
  console.log("awaiting + retry gate: OK");
} finally {
  rmSync(root, { recursive: true, force: true });
}
