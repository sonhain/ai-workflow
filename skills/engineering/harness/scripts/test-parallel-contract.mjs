import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { contract } from "./test-contract-helpers.mjs";

const dir = mkdtempSync(join(tmpdir(), "parallel-contract-"));
const path = join(dir, "features.json");
const base = (id, depends_on = [], files = [`${id}.mjs`]) => ({
  id, description: id, steps: ["node --version"], depends_on, files, passes: false,
});
function check(features) {
  writeFileSync(path, JSON.stringify(contract(features)));
  return spawnSync(process.execPath, [fileURLToPath(new URL("./verify-contract.mjs", import.meta.url)), path], { encoding: "utf8" });
}
try {
  assert.equal(check([base("A"), base("B", ["A"])]).status, 0);
  assert.match(check([base("A", ["B"])]).stdout, /unknown id/);
  assert.match(check([base("A", ["B"]), base("B", ["A"])]).stdout, /cycle/);
  assert.match(check([base("A", [], [])]).stdout, /files/);
  assert.match(check([{ ...base("A"), priority: 0 }]).stdout, /priority/);
  const legacy = { id: "A", description: "A", steps: ["node --version"], passes: false };
  assert.equal(check([legacy, { ...legacy, id: "B" }]).status, 0);
  // Top-level array with 2+ features is rejected (must use object + invariants).
  writeFileSync(path, JSON.stringify([base("A"), base("B")]));
  const bare = spawnSync(process.execPath, [fileURLToPath(new URL("./verify-contract.mjs", import.meta.url)), path], { encoding: "utf8" });
  assert.equal(bare.status, 1);
  assert.match(bare.stdout, /2\+ features must use/);
  console.log("parallel contract: OK");
} finally {
  rmSync(dir, { recursive: true, force: true });
}
