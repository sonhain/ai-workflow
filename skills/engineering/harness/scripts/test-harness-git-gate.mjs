import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { assertHarnessClean, ensureHarnessExcludes, harnessStatusPorcelain } from "./harness-git-gate.mjs";
import { contract } from "./test-contract-helpers.mjs";

const scheduler = fileURLToPath(new URL("./scheduler.mjs", import.meta.url));
const root = mkdtempSync(join(tmpdir(), "harness-git-gate-"));

function git(...args) {
  const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
}

try {
  git("init");
  git("config", "user.email", "harness@example.test");
  git("config", "user.name", "Harness Test");
  mkdirSync(join(root, "docs", "specs"), { recursive: true });
  // Intentionally NO .gitignore entries for .worktrees/ or .harness/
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

  mkdirSync(join(root, ".worktrees", "stale", "loop"), { recursive: true });
  writeFileSync(join(root, ".worktrees", "stale", "loop", "junk.txt"), "leftover\n");
  mkdirSync(join(root, ".harness", "runs"), { recursive: true });
  writeFileSync(join(root, ".harness", "runs", "note.txt"), "runtime\n");

  const raw = spawnSync("git", ["status", "--porcelain"], { cwd: root, encoding: "utf8" });
  assert.match(raw.stdout, /\.worktrees/, "precondition: raw git status sees .worktrees");

  assert.equal(harnessStatusPorcelain(root), "");
  assertHarnessClean(root);
  const exclude = readFileSync(join(root, ".git", "info", "exclude"), "utf8");
  assert.match(exclude, /^\.worktrees\/$/m);
  assert.match(exclude, /^\.harness\/$/m);
  assert.equal(ensureHarnessExcludes(root), false, "second call is a no-op");

  const first = spawnSync(process.execPath, [scheduler], {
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
      HARNESS_FEATURE_MAX_FAILS: "1",
      HARNESS_HEARTBEAT_SEC: "3600",
      HARNESS_MERGE_VERIFY_CMD: "node verify.mjs",
      AGENT_CMD: "node fake-agent.mjs",
      EVAL_CMD: "node fake-eval.mjs",
    },
  });
  assert.equal(first.status, 0, `${first.stdout}\n${first.stderr}`);
  assert.doesNotMatch(first.stderr + first.stdout, /git status gate/);

  // Simulate auto-retry: leftovers remain untracked; gate must still pass.
  const branch = first.stdout.match(/^branch: (.+)$/m)?.[1]?.trim();
  assert.ok(branch);
  const second = spawnSync(process.execPath, [scheduler], {
    cwd: root,
    encoding: "utf8",
    timeout: 120000,
    env: {
      ...process.env,
      TARGET_DIR: root,
      TASK: "demo",
      HARNESS_RESUME_FROM: branch,
      HARNESS_WORKERS: "1",
      MAX_LOOPS: "2",
      HARNESS_FEATURE_MAX_LOOPS: "1",
      HARNESS_FEATURE_MAX_FAILS: "1",
      HARNESS_HEARTBEAT_SEC: "3600",
      HARNESS_MERGE_VERIFY_CMD: "node verify.mjs",
      AGENT_CMD: "node fake-agent.mjs",
      EVAL_CMD: "node fake-eval.mjs",
    },
  });
  assert.equal(second.status, 0, `${second.stdout}\n${second.stderr}`);
  assert.doesNotMatch(second.stderr + second.stdout, /git status gate/);
  assert.ok(existsSync(join(root, ".worktrees")));
  console.log("harness git gate: OK");
} finally {
  rmSync(root, { recursive: true, force: true });
}
