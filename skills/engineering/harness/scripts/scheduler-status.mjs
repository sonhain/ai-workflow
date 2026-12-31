#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { readContract } from "./json-file.mjs";

const root = process.argv[2] || process.cwd();
const task = process.argv[3];
const runs = join(root, ".harness", "runs", task || "");
if (!task || !existsSync(runs)) {
  console.error("ERROR: no scheduler run found");
  process.exit(1);
}
const latest = readdirSync(runs).sort().at(-1);
const path = join(runs, latest, "events.jsonl");
const events = readFileSync(path, "utf8").split(/\r?\n/).filter(Boolean).map(JSON.parse);
const contractPath = join(root, "docs", "specs", `${task}.features.json`);
const features = new Map(existsSync(contractPath)
  ? readContract(contractPath).features.map((feature) => [feature.id, { state: feature.passes ? "merged" : "pending", worker: "-", durationMs: 0 }])
  : []);
for (const event of events) {
  if (!event.feature) continue;
  const prior = features.get(event.feature) || {};
  const state = event.type === "worker_start" ? "running" :
    event.type === "merge_start" ? "merging" :
    event.type === "merge_end" ? (event.ok ? "merged" : "pending") :
    event.type === "parked" ? "parked" :
    event.type === "feature_state" ? event.state : prior.state;
  features.set(event.feature, {
    state, worker: event.worker || prior.worker || "-",
    durationMs: event.durationMs ?? prior.durationMs ?? 0,
  });
}
console.log(`task: ${task}`);
console.log(`run: ${latest}`);
console.log("feature | state | worker | duration");
for (const [id, value] of features) {
  console.log(`${id} | ${value.state} | ${value.worker} | ${(value.durationMs / 1000).toFixed(1)}s`);
}
