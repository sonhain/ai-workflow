import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";

const EXCLUDE_LINES = [".worktrees/", ".harness/"];

function excludeFilePath(root) {
  const result = spawnSync("git", ["rev-parse", "--git-path", "info/exclude"], {
    cwd: root,
    encoding: "utf8",
  });
  if (result.status !== 0) {
    const error = new Error(`git rev-parse failed: ${(result.stderr || result.stdout).trim()}`);
    error.code = "GIT_EXCLUDE";
    throw error;
  }
  const reported = result.stdout.trim();
  return isAbsolute(reported) ? reported : resolve(root, reported);
}

export function ensureHarnessExcludes(root) {
  const excludePath = excludeFilePath(root);
  // Worktrees use a .git *file*; always resolve via git-path before mkdir.
  mkdirSync(dirname(excludePath), { recursive: true });
  const prior = existsSync(excludePath) ? readFileSync(excludePath, "utf8") : "";
  const have = new Set(
    prior.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith("#")),
  );
  const missing = EXCLUDE_LINES.filter((line) => !have.has(line));
  if (!missing.length) return false;
  const prefix = prior && !prior.endsWith("\n") ? "\n" : "";
  writeFileSync(excludePath, `${prior}${prefix}${missing.join("\n")}\n`);
  return true;
}

export function harnessStatusPorcelain(root) {
  ensureHarnessExcludes(root);
  const result = spawnSync(
    "git",
    [
      "status",
      "--porcelain",
      "-uall",
      "--",
      ".",
      ":(exclude).worktrees",
      ":(exclude).worktrees/**",
      ":(exclude).harness",
      ":(exclude).harness/**",
    ],
    { cwd: root, encoding: "utf8" },
  );
  if (result.status !== 0) {
    const error = new Error(`git status failed: ${(result.stderr || result.stdout).trim()}`);
    error.code = "GIT_STATUS";
    throw error;
  }
  return result.stdout.trim();
}

export function assertHarnessClean(root) {
  const dirty = harnessStatusPorcelain(root);
  if (dirty) {
    const error = new Error(`git status gate: working tree is dirty\n${dirty}`);
    error.code = "DIRTY_TREE";
    throw error;
  }
}
