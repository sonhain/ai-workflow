import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { contract } from "./test-contract-helpers.mjs";

const root = mkdtempSync(join(tmpdir(), "scheduler-status-"));
const run = join(root, ".harness", "runs", "demo", "run-1");
try {
  mkdirSync(run, { recursive: true });
  mkdirSync(join(root, "docs", "specs"), { recursive: true });
  writeFileSync(join(root, "docs", "specs", "demo.features.json"), JSON.stringify(contract([
    { id: "A", passes: false }, { id: "B", passes: false },
  ])));
  writeFileSync(join(run, "events.jsonl"), [
    { type: "worker_start", feature: "A", worker: "w1" },
    { type: "worker_end", feature: "A", worker: "w1", durationMs: 2300 },
    { type: "merge_end", feature: "A", ok: true },
  ].map(JSON.stringify).join("\n"));
  const script = fileURLToPath(new URL("./scheduler-status.mjs", import.meta.url));
  const result = spawnSync(process.execPath, [script, root, "demo"], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /A \| merged \| w1 \| 2.3s/);
  assert.match(result.stdout, /B \| pending \| - \| 0.0s/);
  console.log("scheduler status: OK");
} finally {
  rmSync(root, { recursive: true, force: true });
}
