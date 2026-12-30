import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = mkdtempSync(join(tmpdir(), "measure-log-"));
const path = join(dir, "run.jsonl");
const script = fileURLToPath(new URL("./measure-log.mjs", import.meta.url));
try {
  writeFileSync(path, [
    { phase: "setup", durationMs: 60000 },
    { phase: "agent", feature: "F1", durationMs: 120000, tokens: { input: 2, output: 3 } },
    { phase: "eval", feature: "F1", durationMs: 60000 },
  ].map(JSON.stringify).join("\n"));
  const result = spawnSync(process.execPath, [script, path], { encoding: "utf8" });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /phase setup: 1.0m 25%/);
  assert.match(result.stdout, /feature F1: 3.0m/);
  assert.match(result.stdout, /tokens: 5/);
  assert.match(result.stdout, /ROUND_TIMEOUT_SEC suggestion \(p90 x 1.5\): 180/);
  assert.match(spawnSync(process.execPath, [script, join(dir, "missing")], { encoding: "utf8" }).stdout, /UNAVAILABLE/);
  console.log("measure log: OK");
} finally {
  rmSync(dir, { recursive: true, force: true });
}
