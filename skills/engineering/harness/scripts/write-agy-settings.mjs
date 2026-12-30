#!/usr/bin/env node
// Write a session-only Antigravity --settings file. Never writes global settings.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const out = process.argv[2];
const role = process.argv[3] ?? "generator";
const worktree = process.argv[4];
if (!out) {
  console.error("ERROR: usage: write-agy-settings.mjs <out.json> <generator|evaluator> [worktree]");
  process.exit(1);
}

const allow = [];
if (worktree) {
  allow.push(`read_file(${worktree})`);
}
if (role === "evaluator") {
  allow.push("command(git status)", "command(git diff)", "command(git log)", "command(git show)", "command(node)", "command(bash scripts/check-test-integrity.sh)", "command(npx)");
} else {
  allow.push("command(git)", "command(node)");
}

const check = process.env.HARNESS_CHECK_CMD?.trim();
if (check) {
  const first = check.split(/\s+/)[0];
  if (first) {
    allow.push(`command(${first})`);
  }
}

for (const name of ["pnpm", "npm", "yarn"]) {
  allow.push(`command(${name})`);
}

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, `${JSON.stringify({ permissions: { allow } }, null, 2)}\n`);
process.stdout.write(`${out}\n`);
