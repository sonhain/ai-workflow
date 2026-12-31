import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isParallelContract, parseJsonText, readJsonFile } from "./json-file.mjs";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const verifierPath = join(scriptDir, "verify-contract.mjs");
const harnessSh = join(scriptDir, "harness.sh");
const tempDir = mkdtempSync(join(tmpdir(), "json-bom-"));
const features = [
  {
    id: "F1",
    description: "BOM feature",
    steps: ["Verify F1"],
    depends_on: [],
    files: ["out/F1.txt"],
    passes: false,
  },
];
const bomJson = `\uFEFF${JSON.stringify(features, null, 2)}\n`;
const serialBom = `\uFEFF${JSON.stringify([
  { id: "S1", description: "serial", steps: ["Verify S1"], passes: false },
], null, 2)}\n`;

try {
  assert.deepEqual(parseJsonText(bomJson), features);
  const filePath = join(tempDir, "demo.features.json");
  writeFileSync(filePath, bomJson);
  assert.deepEqual(readJsonFile(filePath), features);
  const result = spawnSync(process.execPath, [verifierPath, filePath], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stdout || result.stderr);

  assert.equal(isParallelContract(filePath), true, "BOM parallel contract must select parallel mode");
  const serialPath = join(tempDir, "serial.features.json");
  writeFileSync(serialPath, serialBom);
  assert.equal(isParallelContract(serialPath), false, "BOM serial contract must stay serial");

  // Mode selection must not use raw JSON.parse(readFileSync(...)) on contract files.
  const harnessSource = readFileSync(harnessSh, "utf8");
  assert.doesNotMatch(
    harnessSource,
    /JSON\.parse\(\s*(?:f|fs|require\(["']fs["']\))\s*\.readFileSync/,
  );
  assert.match(harnessSource, /isParallelContract/);

  // Scheduler status/resume must use BOM-safe readJsonFile, not raw JSON.parse(readFileSync).
  const schedulerSource = readFileSync(join(scriptDir, "scheduler.mjs"), "utf8");
  assert.doesNotMatch(
    schedulerSource,
    /JSON\.parse\(\s*readFileSync\s*\(/,
  );
  assert.match(schedulerSource, /function readStatusFile[\s\S]*?readJsonFile\s*\(/);

  const bomStatus = join(tempDir, "status.json");
  writeFileSync(bomStatus, `\uFEFF${JSON.stringify({ task: "demo", features: {} }, null, 2)}\n`);
  assert.equal(readJsonFile(bomStatus).task, "demo");

  // Same entry harness.sh uses: BOM file must exit 0 for parallel selection.
  const mode = spawnSync(process.execPath, [
    "--input-type=module",
    "-e",
    `
import { pathToFileURL } from "node:url";
const { isParallelContract } = await import(pathToFileURL(process.argv[1]).href);
process.exit(isParallelContract(process.argv[2]) ? 0 : 1);
`,
    join(scriptDir, "json-file.mjs"),
    filePath,
  ], { encoding: "utf8" });
  assert.equal(mode.status, 0, mode.stderr || "parallel mode selection failed on BOM JSON");

  const modeSerial = spawnSync(process.execPath, [
    "--input-type=module",
    "-e",
    `
import { pathToFileURL } from "node:url";
const { isParallelContract } = await import(pathToFileURL(process.argv[1]).href);
process.exit(isParallelContract(process.argv[2]) ? 0 : 1);
`,
    join(scriptDir, "json-file.mjs"),
    serialPath,
  ], { encoding: "utf8" });
  assert.equal(modeSerial.status, 1);

  console.log("OK: UTF-8 BOM JSON is accepted");
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}
