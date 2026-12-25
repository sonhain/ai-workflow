#!/usr/bin/env node
/**
 * Human acceptance: set passes:true for selected feature ids and commit.
 * Refuse when invoked inside a harness worker / generator environment.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readJsonFile } from "./json-file.mjs";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const root = resolve(process.env.TARGET_DIR || process.cwd());
const task = process.env.TASK;
const idsArg = process.argv[2] || process.env.ACCEPT_IDS || "";

function fail(reason) {
  console.error(`ERROR: ${reason}`);
  process.exit(1);
}

function git(...args) {
  const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  if (result.status !== 0) fail(`git ${args.join(" ")} failed: ${result.stderr.trim()}`);
  return result.stdout.trim();
}

if (process.env.HARNESS_IN_WORKER === "1" || process.env.FEATURE_ID) {
  fail("refuse --accept inside a harness worker/generator (FEATURE_ID or HARNESS_IN_WORKER is set)");
}

const toplevel = spawnSync("git", ["rev-parse", "--show-toplevel"], { cwd: root, encoding: "utf8" });
if (toplevel.status !== 0) fail("not a git repository");
const top = toplevel.stdout.trim().replace(/\\/g, "/");
if (top.includes("/.worktrees/") || /[/\\]\.worktrees[/\\]/.test(root.replace(/\\/g, "/"))) {
  fail("refuse --accept inside a harness worktree; run from the main checkout or integration branch checkout");
}

if (!task || !/^[a-z0-9]+([._-][a-z0-9]+)*$/.test(task)) {
  fail("TASK must be a lowercase slug");
}

const ids = idsArg.split(",").map((id) => id.trim()).filter(Boolean);
if (!ids.length) fail("usage: accept-features.mjs <id,id,...> (with TASK set)");

const featuresPath = join(root, "docs", "specs", `${task}.features.json`);
if (!existsSync(featuresPath)) fail(`missing ${featuresPath}`);

const contract = spawnSync(process.execPath, [join(scriptDir, "verify-contract.mjs"), featuresPath], {
  cwd: root,
  encoding: "utf8",
});
if (contract.status !== 0) fail(contract.stdout.trim() || "invalid contract");

if (git("status", "--porcelain")) fail("git status gate: working tree is dirty");

const features = readJsonFile(featuresPath);
const byId = new Map(features.map((feature) => [feature.id, feature]));
for (const id of ids) {
  if (!byId.has(id)) fail(`unknown feature id: ${id}`);
  byId.get(id).passes = true;
}
writeFileSync(featuresPath, `${JSON.stringify(features, null, 2)}\n`);

const statusPath = join(root, ".harness", "status.json");
if (existsSync(statusPath)) {
  try {
    const status = JSON.parse(readFileSync(statusPath, "utf8"));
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
