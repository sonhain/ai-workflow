#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { readContract, readJsonFile } from "./json-file.mjs";
import { samePath } from "./path-normalize.mjs";

const root = resolve(process.env.TARGET_DIR || process.cwd());

function fail(reason) {
  console.error(`ERROR: ${reason}`);
  process.exit(1);
}

function git(cwd, args, { check = true } = {}) {
  const result = spawnSync("git", args, { cwd, encoding: "utf8" });
  if (check && result.status !== 0) {
    fail(`git ${args.join(" ")} failed: ${(result.stderr || result.stdout).trim()}`);
  }
  return result;
}

function parseArgs(argv) {
  const out = { runId: null, dryRun: false, includeIntegration: false, base: "HEAD" };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--dry-run") out.dryRun = true;
    else if (arg === "--include-integration") out.includeIntegration = true;
    else if (arg === "--base") {
      out.base = argv[++i];
    } else if (arg === "--run" || arg === "--cleanup") {
      out.runId = argv[++i];
    } else if (!arg.startsWith("-") && !out.runId) {
      out.runId = arg;
    } else if (arg === "-h" || arg === "--help") {
      console.log("usage: cleanup-worktrees.mjs <runId> [--dry-run] [--include-integration] [--base <ref>]");
      process.exit(0);
    } else {
      fail(`unknown option: ${arg}`);
    }
  }
  return out;
}

function listWorktrees(cwd) {
  const listed = git(cwd, ["worktree", "list", "--porcelain"]);
  const entries = [];
  let current = null;
  for (const line of listed.stdout.split(/\r?\n/)) {
    if (line.startsWith("worktree ")) {
      current = { path: line.slice("worktree ".length), branch: null };
      entries.push(current);
    } else if (line.startsWith("branch ") && current) {
      const ref = line.slice("branch ".length);
      current.branch = ref.startsWith("refs/heads/") ? ref.slice("refs/heads/".length) : ref;
    } else if (line === "") {
      current = null;
    }
  }
  return entries;
}

function isDirty(path) {
  return git(path, ["status", "--porcelain", "--untracked-files=all"]).stdout.trim() !== "";
}

function isAncestor(integrationPath, branch) {
  return git(integrationPath, ["merge-base", "--is-ancestor", branch, "HEAD"], { check: false }).status === 0;
}

function featureIndexFromName(name) {
  const match = /^f(\d+)(?:-|$)/i.exec(name);
  return match ? Number(match[1]) : null;
}

function loadStatus(integrationPath) {
  const statusPath = join(integrationPath, ".harness", "status.json");
  if (!existsSync(statusPath)) return null;
  try {
    return readJsonFile(statusPath);
  } catch {
    return null;
  }
}

function loadFeatures(integrationPath, task) {
  if (!task) return [];
  const featuresPath = join(integrationPath, "docs", "specs", `${task}.features.json`);
  if (!existsSync(featuresPath)) return [];
  try {
    return readContract(featuresPath).features;
  } catch {
    return [];
  }
}

function resolveFeature(features, childName) {
  const index = featureIndexFromName(childName);
  if (!index || index < 1 || index > features.length) return null;
  return features[index - 1];
}

function featureBlockReason(feature, status) {
  if (!feature) return "cannot map to a feature";
  const state = status?.features?.[feature.id]?.state;
  if (state && state !== "merged") return `feature ${feature.id} state=${state}`;
  if (feature.passes !== true && state !== "merged") return `feature ${feature.id} not merged`;
  return null;
}

function removeWorktree(path, { dryRun }) {
  if (dryRun) {
    console.log(`dry-run: would remove worktree ${path}`);
    return true;
  }
  const result = git(root, ["worktree", "remove", path], { check: false });
  if (result.status !== 0) {
    console.log(`keep: ${path} (git worktree remove failed: ${(result.stderr || result.stdout).trim()})`);
    return false;
  }
  console.log(`removed worktree: ${path}`);
  return true;
}

function deleteBranch(branch, integrationPath, { dryRun }) {
  if (!branch) return;
  if (dryRun) {
    console.log(`dry-run: would delete branch ${branch}`);
    return;
  }
  // Judge "fully merged" against the integration HEAD, not the main checkout.
  const cwd = integrationPath && existsSync(integrationPath) ? integrationPath : root;
  const result = git(cwd, ["branch", "-d", branch], { check: false });
  if (result.status !== 0) {
    console.log(`keep branch: ${branch} (${(result.stderr || result.stdout).trim() || "not deleted"})`);
    return;
  }
  console.log(`deleted branch: ${branch}`);
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.runId || !/^[a-zA-Z0-9]+([._-][a-zA-Z0-9]+)*$/.test(args.runId)) {
    fail("usage: cleanup-worktrees.mjs <runId> [--dry-run] [--include-integration] [--base <ref>]");
  }

  const runRoot = join(root, ".worktrees", args.runId);
  if (!existsSync(runRoot) || !statSync(runRoot).isDirectory()) {
    fail(`run worktree directory not found: ${runRoot}`);
  }

  const registered = listWorktrees(root);
  const integrationPath = join(runRoot, "integration");
  const integrationEntry = registered.find((entry) => samePath(entry.path, integrationPath));
  const status = integrationEntry && existsSync(integrationPath) ? loadStatus(integrationPath) : null;
  const task = status?.task || null;
  const features = integrationEntry ? loadFeatures(integrationPath, task) : [];

  const children = readdirSync(runRoot)
    .map((name) => ({ name, path: join(runRoot, name) }))
    .filter((entry) => statSync(entry.path).isDirectory());

  let removed = 0;
  let kept = 0;

  for (const child of children) {
    const isIntegration = child.name === "integration";
    const entry = registered.find((item) => samePath(item.path, child.path));
    if (!entry) {
      console.log(`keep: ${child.path} (not a registered git worktree)`);
      kept += 1;
      continue;
    }

    if (isIntegration) {
      if (!args.includeIntegration) {
        console.log(`keep: ${child.path} (integration; pass --include-integration to consider)`);
        kept += 1;
        continue;
      }
      if (isDirty(child.path)) {
        console.log(`keep: ${child.path} (integration dirty)`);
        kept += 1;
        continue;
      }
      const branch = entry.branch || "HEAD";
      const baseOk = git(root, ["merge-base", "--is-ancestor", branch, args.base], { check: false });
      if (baseOk.status !== 0) {
        console.log(`keep: ${child.path} (integration branch not merged into ${args.base})`);
        kept += 1;
        continue;
      }
      if (removeWorktree(child.path, args)) {
        deleteBranch(entry.branch, null, args);
        removed += 1;
      } else {
        kept += 1;
      }
      continue;
    }

    if (!integrationEntry || !existsSync(integrationPath)) {
      console.log(`keep: ${child.path} (no integration worktree to verify merge)`);
      kept += 1;
      continue;
    }

    const feature = resolveFeature(features, child.name);
    const blocked = featureBlockReason(feature, status);
    if (blocked) {
      console.log(`keep: ${child.path} (${blocked})`);
      kept += 1;
      continue;
    }

    if (!entry.branch) {
      console.log(`keep: ${child.path} (detached HEAD)`);
      kept += 1;
      continue;
    }

    if (isDirty(child.path)) {
      console.log(`keep: ${child.path} (dirty)`);
      kept += 1;
      continue;
    }

    if (!isAncestor(integrationPath, entry.branch)) {
      console.log(`keep: ${child.path} (unmerged commits vs integration)`);
      kept += 1;
      continue;
    }

    if (removeWorktree(child.path, args)) {
      deleteBranch(entry.branch, integrationPath, args);
      removed += 1;
    } else {
      kept += 1;
    }
  }

  if (!args.dryRun) {
    git(root, ["worktree", "prune"], { check: false });
  } else {
    console.log("dry-run: would run git worktree prune");
  }

  console.log(`cleanup: removed ${removed}, kept ${kept}${args.dryRun ? " (dry-run)" : ""}`);
}

main();
