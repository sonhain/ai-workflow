#!/usr/bin/env node
// Run HARNESS_SETUP_CMD once inside a fresh harness worktree.
// Auto-detects pnpm / npm / yarn from lockfiles when the command is unset.

import { spawnSync } from "node:child_process";
import { cpSync, existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { appendLog, logRel } from "./harness-log.mjs";
import { parsePositiveInt, runTimed } from "./run-with-timeout.mjs";

const TARGET_DIR = process.env.TARGET_DIR ?? process.cwd();
const TASK = process.env.TASK ?? "setup";

function fail(reason) {
  console.log(`ERROR: ${reason}`);
  process.exit(1);
}

function detectSetupCmd() {
  const configured = process.env.HARNESS_SETUP_CMD?.trim();
  if (configured) {
    return configured;
  }
  if (existsSync(join(TARGET_DIR, "pnpm-lock.yaml"))) {
    return "pnpm install --frozen-lockfile --prefer-offline";
  }
  if (existsSync(join(TARGET_DIR, "package-lock.json"))) {
    return "npm ci --prefer-offline";
  }
  if (existsSync(join(TARGET_DIR, "yarn.lock"))) {
    return "yarn install --frozen-lockfile";
  }
  return null;
}

function reuseDependencies() {
  if (process.env.HARNESS_REUSE_NODE_MODULES !== "1" || !process.env.HARNESS_REUSE_FROM || process.env.HARNESS_SETUP_CMD) return false;
  const source = process.env.HARNESS_REUSE_FROM;
  const manager = ["pnpm-lock.yaml", "package-lock.json", "yarn.lock"].find((name) => existsSync(join(TARGET_DIR, name)));
  if (!manager || !existsSync(join(source, manager)) || !existsSync(join(source, "node_modules"))) return false;
  const hash = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");
  if (hash(join(source, manager)) !== hash(join(TARGET_DIR, manager))) return false;
  if (existsSync(join(TARGET_DIR, "node_modules"))) return false;
  try {
    cpSync(join(source, "node_modules"), join(TARGET_DIR, "node_modules"), { recursive: true, dereference: false, verbatimSymlinks: true });
    console.log(`SETUP: reused node_modules from ${source}`);
    return true;
  } catch {
    rmSync(join(TARGET_DIR, "node_modules"), { recursive: true, force: true });
    return false;
  }
}

let timeoutSec;
try {
  timeoutSec = parsePositiveInt("SETUP_TIMEOUT_SEC", process.env.SETUP_TIMEOUT_SEC, 600);
} catch (error) {
  fail(error.message);
}

const command = detectSetupCmd();
if (reuseDependencies()) process.exit(0);
if (!command) {
  console.log("SETUP: skipped (no HARNESS_SETUP_CMD and no lockfile)");
  process.exit(0);
}

console.log(`SETUP: ${command}`);
const result = await runTimed(command, {
  cwd: TARGET_DIR,
  env: process.env,
  timeoutSec,
  capture: false,
});

if (TASK && /^[a-z0-9]+([._-][a-z0-9]+)*$/.test(TASK)) {
  appendLog(TARGET_DIR, TASK, {
    ts: new Date().toISOString(),
    task: TASK,
    round: 0,
    phase: "setup",
    feature: null,
    durationMs: result.durationMs,
    exitCode: result.timedOut ? null : result.status,
    timedOut: result.timedOut,
    newCommit: true,
    reason: command,
  });
  spawnSync("git", ["add", logRel(TASK)], { cwd: TARGET_DIR, encoding: "utf8" });
  spawnSync("git", ["commit", "-m", "harness: record setup"], {
    cwd: TARGET_DIR,
    encoding: "utf8",
  });
}

if (result.bashMissing) {
  fail(result.stderr || "bash is required to run HARNESS_SETUP_CMD");
}
if (result.timedOut) {
  fail(`setup timed out after ${timeoutSec}s`);
}
if (result.status !== 0) {
  fail(`setup command failed with exit code ${result.status}`);
}

console.log("SETUP: ok");
