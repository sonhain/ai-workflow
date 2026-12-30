import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseJsonText, readJsonFile } from "./json-file.mjs";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const verifierPath = join(scriptDir, "verify-contract.mjs");
const tempDir = mkdtempSync(join(tmpdir(), "json-bom-"));
const features = [
  {
    id: "F1",
    description: "BOM feature",
    steps: ["Verify F1"],
    passes: false,
  },
];
const bomJson = `\uFEFF${JSON.stringify(features, null, 2)}\n`;

try {
  assert.deepEqual(parseJsonText(bomJson), features);
  const filePath = join(tempDir, "demo.features.json");
  writeFileSync(filePath, bomJson);
  assert.deepEqual(readJsonFile(filePath), features);
  const result = spawnSync(process.execPath, [verifierPath, filePath], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stdout || result.stderr);
  console.log("OK: UTF-8 BOM JSON is accepted");
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}
