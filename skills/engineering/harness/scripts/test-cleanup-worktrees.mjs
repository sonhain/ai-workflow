import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { contract } from "./test-contract-helpers.mjs";

const cleanup = fileURLToPath(new URL("./cleanup-worktrees.mjs", import.meta.url));
const root = mkdtempSync(join(tmpdir(), "cleanup-worktrees-"));
const runId = "h-demo-20260101t000000z";

function git(cwd, args) {
  const result = spawnSync("git", args, { cwd, encoding: "utf8" });
  assert.equal(result.status, 0, `${args.join(" ")}\n${result.stderr}`);
  return result.stdout.trim();
}

function runCleanup(extraArgs = []) {
  return spawnSync(process.execPath, [cleanup, runId, ...extraArgs], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, TARGET_DIR: root },
  });
}

function addWorker({ name, featureId, state, dirty = false, extraCommit = false, merged = true }) {
  const path = join(root, ".worktrees", runId, name);
  const branch = `swarm/${runId}/${name}`;
  git(root, ["worktree", "add", "-b", branch, path, "harness/demo-integration"]);
  writeFileSync(join(path, "out.txt"), featureId);
  git(path, ["add", "out.txt"]);
  git(path, ["commit", "-m", `implement ${featureId}`]);
  if (merged) {
    git(join(root, ".worktrees", runId, "integration"), ["merge", "--no-ff", "--no-edit", branch]);
  }
  if (extraCommit) {
    writeFileSync(join(path, "extra.txt"), "extra");
    git(path, ["add", "extra.txt"]);
    git(path, ["commit", "-m", `extra ${featureId}`]);
  }
  if (dirty) {
    writeFileSync(join(path, "dirt.txt"), "dirt");
  }
  return { path, branch, featureId, state };
}

try {
  git(root, ["init"]);
  git(root, ["config", "user.email", "harness@example.test"]);
  git(root, ["config", "user.name", "Harness Test"]);
  mkdirSync(join(root, "docs", "specs"), { recursive: true });
  writeFileSync(join(root, ".gitignore"), ".worktrees/\n.harness/\n");
  writeFileSync(join(root, "README.md"), "root\n");
  git(root, ["add", "."]);
  git(root, ["commit", "-m", "init"]);

  const integration = join(root, ".worktrees", runId, "integration");
  git(root, ["worktree", "add", "-b", "harness/demo-integration", integration, "HEAD"]);
  mkdirSync(join(integration, "docs", "specs"), { recursive: true });
  mkdirSync(join(integration, ".harness"), { recursive: true });
  const features = [
    { id: "A", description: "A", steps: ["x"], depends_on: [], files: ["a.txt"], passes: true },
    { id: "B", description: "B", steps: ["x"], depends_on: [], files: ["b.txt"], passes: false },
    { id: "C", description: "C", steps: ["x"], depends_on: [], files: ["c.txt"], passes: true },
    { id: "D", description: "D", steps: ["x"], depends_on: [], files: ["d.txt"], passes: true },
  ];
  writeFileSync(join(integration, "docs", "specs", "demo.features.json"), JSON.stringify(contract(features), null, 2));
  writeFileSync(join(integration, ".harness", "status.json"), JSON.stringify({
    task: "demo",
    branch: "harness/demo-integration",
    updatedAt: new Date().toISOString(),
    features: {
      A: { state: "merged", failures: 0 },
      B: { state: "parked", failures: 2 },
      C: { state: "merged", failures: 0 },
      D: { state: "merged", failures: 0 },
    },
  }, null, 2));
  git(integration, ["add", "-f", "docs", ".harness/status.json"]);
  git(integration, ["commit", "-m", "harness: start"]);

  const mergedClean = addWorker({ name: "f1-1-1", featureId: "A", state: "merged", merged: true });
  const parked = addWorker({ name: "f2-1-1", featureId: "B", state: "parked", merged: false });
  const dirty = addWorker({ name: "f3-1-1", featureId: "C", state: "merged", dirty: true, merged: true });
  const unmerged = addWorker({ name: "f4-1-1", featureId: "D", state: "merged", extraCommit: true, merged: true });

  const dry = runCleanup(["--dry-run"]);
  assert.equal(dry.status, 0, dry.stdout + dry.stderr);
  assert.match(dry.stdout, /dry-run: would remove worktree/);
  assert.ok(existsSync(mergedClean.path), "dry-run must not remove merged worktree");
  assert.ok(existsSync(integration), "dry-run must not remove integration");

  const live = runCleanup();
  assert.equal(live.status, 0, live.stdout + live.stderr);
  assert.ok(!existsSync(mergedClean.path), "merged+clean worktree must be removed");
  assert.equal(
    spawnSync("git", ["show-ref", "--verify", "--quiet", `refs/heads/${mergedClean.branch}`], { cwd: root }).status,
    1,
    "merged branch must be deleted",
  );
  assert.ok(existsSync(parked.path), "parked worktree must be kept");
  assert.match(live.stdout, /parked|state=parked/);
  assert.ok(existsSync(dirty.path), "dirty worktree must be kept");
  assert.match(live.stdout, /dirty/);
  assert.ok(existsSync(unmerged.path), "unmerged-commit worktree must be kept");
  assert.match(live.stdout, /unmerged commits/);
  assert.ok(existsSync(integration), "integration must be kept by default");
  assert.match(live.stdout, /integration; pass --include-integration/);

  console.log("cleanup worktrees: OK");
} finally {
  rmSync(root, { recursive: true, force: true });
}
