import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const verifierPath = join(dirname(fileURLToPath(import.meta.url)), "verify-contract.mjs");
const tempDir = mkdtempSync(join(tmpdir(), "verify-contract-"));

function writeFixture(name, data) {
  const filePath = join(tempDir, name);
  writeFileSync(filePath, JSON.stringify(data, null, 2));
  return filePath;
}

function runVerifier(filePath) {
  return spawnSync(process.execPath, [verifierPath, filePath], {
    encoding: "utf8",
  });
}

function validItem(id, passes) {
  return {
    id,
    description: `Feature ${id}`,
    steps: [`Verify ${id}`],
    passes,
  };
}

try {
  {
    const fixture = writeFixture("normal.json", [
      validItem("F1", true),
      validItem("F2", false),
      validItem("F3", false),
    ]);
    const result = runVerifier(fixture);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), "OK: 1/3 features passing");
  }

  {
    const fixture = writeFixture("boundary.json", [
      validItem("F1", true),
      validItem("F2", true),
      validItem("F3", true),
    ]);
    const result = runVerifier(fixture);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), "OK: 3/3 features passing");
  }

  {
    const fixture = writeFixture("empty-array.json", []);
    const result = runVerifier(fixture);
    assert.equal(result.status, 1);
    assert.ok(result.stdout.trim().startsWith("ERROR:"), result.stdout);
  }

  {
    const fixture = writeFixture("empty-steps.json", [
      {
        id: "F1",
        description: "Add a todo",
        steps: [],
        passes: false,
      },
    ]);
    const result = runVerifier(fixture);
    assert.equal(result.status, 1);
    assert.ok(result.stdout.trim().startsWith("ERROR:"), result.stdout);
  }

  {
    const fixture = writeFixture("whitespace-steps.json", [
      {
        id: "F1",
        description: "Add a todo",
        steps: ["   "],
        passes: false,
      },
    ]);
    const result = runVerifier(fixture);
    assert.equal(result.status, 1);
    assert.ok(result.stdout.trim().startsWith("ERROR:"), result.stdout);
  }

  {
    const fixture = writeFixture("non-boolean-passes.json", [
      {
        id: "F1",
        description: "Add a todo",
        steps: ["Add a todo and list it"],
        passes: 1,
      },
    ]);
    const result = runVerifier(fixture);
    assert.equal(result.status, 1);
    assert.ok(result.stdout.trim().startsWith("ERROR:"), result.stdout);
  }

  {
    const fixture = writeFixture("duplicate-id.json", [
      validItem("F1", false),
      validItem("F1", true),
    ]);
    const result = runVerifier(fixture);
    assert.equal(result.status, 1);
    assert.ok(result.stdout.trim().startsWith("ERROR:"), result.stdout);
  }

  {
    const fixture = writeFixture("ui-steps.json", [
      {
        ...validItem("F1", false),
        ui_steps: [
          { action: "goto", url: "/" },
          { action: "expectText", text: "Saved" },
        ],
      },
    ]);
    const result = runVerifier(fixture);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), "OK: 0/1 features passing");
  }

  {
    const fixture = writeFixture("bad-ui-steps.json", [
      {
        ...validItem("F1", false),
        ui_steps: "nope",
      },
    ]);
    const result = runVerifier(fixture);
    assert.equal(result.status, 1);
    assert.ok(result.stdout.trim().startsWith("ERROR:"), result.stdout);
  }

  {
    const fixture = writeFixture("wrapper-object.json", {
      features: [validItem("F1", false)],
    });
    const result = runVerifier(fixture);
    assert.equal(result.status, 1);
    assert.ok(result.stdout.includes("top-level array"), result.stdout);
    assert.ok(result.stdout.includes("{\"features\":[...]}"), result.stdout);
  }

  console.log("OK: all contract verifier tests passed");
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}
