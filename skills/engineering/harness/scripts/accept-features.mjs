#!/usr/bin/env node
/**
 * Human acceptance: set passes:true for selected feature ids and commit.
 * Refuse when invoked inside a harness worker / generator environment.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readContract, readJsonFile, writeContract } from "./json-file.mjs";
import { assertHarnessClean } from "./harness-git-gate.mjs";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const requestedRoot = resolve(process.env.TARGET_DIR || process.cwd());
const task = process.env.TASK;
const idsArg = process.argv[2] || process.env.ACCEPT_IDS || "";

function fail(reason) {
  console.error(`ERROR: ${reason}`);
  process.exit(1);
}

function normalize(path) {
  return path.replace(/\\/g, "/");
}

function isIntegrationWorktree(path) {
  return /\/\.worktrees\/[^/]+\/integration\/?$/.test(normalize(path));
}

function isHarnessWorktree(path) {
  return normalize(path).includes("/.worktrees/");
}

function listWorktrees(cwd) {
  const listed = spawnSync("git", ["worktree", "list", "--porcelain"], { cwd, encoding: "utf8" });
  if (listed.status !== 0) return [];
  const paths = [];
  for (const line of listed.stdout.split(/\r?\n/)) {
    if (line.startsWith("worktree ")) paths.push(line.slice("worktree ".length));
  }
  return paths;
}

function findIntegrationRoot(repoRoot, taskName) {
  const candidates = [];
  for (const path of listWorktrees(repoRoot)) {
    if (!isIntegrationWorktree(path)) continue;
    const featuresPath = join(path, "docs", "specs", `${taskName}.features.json`);
    if (!existsSync(featuresPath)) continue;
    const statusPath = join(path, ".harness", "status.json");
    let updatedAt = 0;
    if (existsSync(statusPath)) {
      try {
        updatedAt = Date.parse(readJsonFile(statusPath).updatedAt) || 0;
      } catch {
        updatedAt = 0;
      }
    }
    candidates.push({ path, updatedAt });
  }
  if (!candidates.length) return null;
  candidates.sort((a, b) => b.updatedAt - a.updatedAt || b.path.localeCompare(a.path));
  return candidates[0].path;
}

function resolveAcceptRoot(root, taskName) {
  const toplevel = spawnSync("git", ["rev-parse", "--show-toplevel"], { cwd: root, encoding: "utf8" });
  if (toplevel.status !== 0) fail("not a git repository");
  const top = toplevel.stdout.trim();

  if (isIntegrationWorktree(root) || isIntegrationWorktree(top)) {
    return isIntegrationWorktree(root) ? root : top;
  }
  if (isHarnessWorktree(root) || isHarnessWorktree(top)) {
    fail("refuse --accept inside a harness worker worktree; run from the main checkout or integration worktree");
  }

  const integration = findIntegrationRoot(top, taskName);
  return integration || root;
}

if (process.env.HARNESS_IN_WORKER === "1" || process.env.FEATURE_ID) {
  fail("refuse --accept inside a harness worker/generator (FEATURE_ID or HARNESS_IN_WORKER is set)");
}

if (!task || !/^[a-z0-9]+([._-][a-z0-9]+)*$/.test(task)) {
  fail("TASK must be a lowercase slug");
}

const ids = idsArg.split(",").map((id) => id.trim()).filter(Boolean);
if (!ids.length) fail("usage: accept-features.mjs <id,id,...> (with TASK set)");

const root = resolveAcceptRoot(requestedRoot, task);

function git(...args) {
  const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  if (result.status !== 0) fail(`git ${args.join(" ")} failed: ${result.stderr.trim()}`);
  return result.stdout.trim();
}

const featuresPath = join(root, "docs", "specs", `${task}.features.json`);
if (!existsSync(featuresPath)) fail(`missing ${featuresPath}`);

const contract = spawnSync(process.execPath, [join(scriptDir, "verify-contract.mjs"), featuresPath], {
  cwd: root,
  encoding: "utf8",
});
if (contract.status !== 0) fail(contract.stdout.trim() || "invalid contract");

try {
  assertHarnessClean(root);
} catch (error) {
  fail(error.message.replace(/^ERROR:\s*/, "") || "git status gate: working tree is dirty");
}

const featureContract = readContract(featuresPath);
const features = featureContract.features;
const byId = new Map(features.map((feature) => [feature.id, feature]));
for (const id of ids) {
  if (!byId.has(id)) fail(`unknown feature id: ${id}`);
  byId.get(id).passes = true;
}
writeContract(featuresPath, { ...featureContract, features });

const statePath = join(root, "docs", "specs", `${task}.state.md`);
if (existsSync(statePath)) {
  const prior = readFileSync(statePath, "utf8");
  const kept = prior.split(/\r?\n/).filter((line) =>
    !ids.some((id) => line.startsWith(`EVAL AWAITING_HUMAN ${id}:`)));
  const next = kept.join("\n");
  if (next !== prior) {
    writeFileSync(statePath, next.endsWith("\n") || next === "" ? next : `${next}\n`);
    git("add", "--", `docs/specs/${task}.state.md`);
  }
}

const statusPath = join(root, ".harness", "status.json");
if (existsSync(statusPath)) {
  try {
    const status = readJsonFile(statusPath);
    status.updatedAt = new Date().toISOString();
    status.features = status.features || {};
    for (const id of ids) {
      status.features[id] = { ...(status.features[id] || {}), state: "merged", failures: 0 };
    }
    writeFileSync(statusPath, `${JSON.stringify(status, null, 2)}\n`);
    spawnSync("git", ["add", "-f", "--", ".harness/status.json"], { cwd: root, encoding: "utf8" });
  } catch {
    // Status is optional; features.json is authoritative for passes.
  }
}

git("add", "--", `docs/specs/${task}.features.json`);
const message = `human: accept ${ids.join(",")}`;
git("commit", "-m", message);
console.log(`accepted: ${ids.join(", ")}`);
console.log(`commit: ${message}`);
console.log(`worktree: ${root}`);
