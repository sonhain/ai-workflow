#!/usr/bin/env node
import { existsSync } from "node:fs";
import { readLog } from "./harness-log.mjs";

const path = process.argv[2];
if (!path || !existsSync(path)) {
  console.log("UNAVAILABLE: harness log not found");
  process.exit(path ? 0 : 1);
}

const rows = readLog(path);
const phases = new Map();
const features = new Map();
const agentDurations = [];
let tokens = 0;
let tokensKnown = false;
for (const row of rows) {
  const duration = Number(row.durationMs) || 0;
  const phase = row.phase || "other";
  phases.set(phase, (phases.get(phase) || 0) + duration);
  if (row.feature) features.set(row.feature, (features.get(row.feature) || 0) + duration);
  if (row.phase === "agent" && duration > 0) agentDurations.push(duration);
  if (row.tokens) {
    tokensKnown = true;
    tokens += (Number(row.tokens.input) || 0) + (Number(row.tokens.output) || 0);
  }
}
const total = [...phases.values()].reduce((a, b) => a + b, 0);
for (const [name, duration] of phases) {
  console.log(`phase ${name}: ${(duration / 60000).toFixed(1)}m ${total ? ((duration / total) * 100).toFixed(0) : 0}%`);
}
for (const [name, duration] of features) {
  console.log(`feature ${name}: ${(duration / 60000).toFixed(1)}m`);
}
console.log(`tokens: ${tokensKnown ? tokens : "unavailable"}`);
if (agentDurations.length) {
  agentDurations.sort((a, b) => a - b);
  const p90 = agentDurations[Math.min(agentDurations.length - 1, Math.floor(agentDurations.length * 0.9))];
  const suggestion = Math.max(60, Math.ceil((p90 * 1.5) / 1000));
  console.log(`agent p90: ${(p90 / 1000).toFixed(1)}s`);
  console.log(`ROUND_TIMEOUT_SEC suggestion (p90 x 1.5): ${suggestion}`);
} else {
  console.log("ROUND_TIMEOUT_SEC suggestion: unavailable");
}
