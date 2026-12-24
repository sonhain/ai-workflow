#!/usr/bin/env node
// Run HARNESS_SETUP_CMD once inside a fresh harness worktree.
// Auto-detects pnpm / npm / yarn from lockfiles when the command is unset.

import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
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

let timeoutSec;
try {
  timeoutSec = parsePositiveInt("SETUP_TIMEOUT_SEC", process.env.SETUP_TIMEOUT_SEC, 600);
} catch (error) {
  fail(error.message);
}

const command = detectSetupCmd();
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
