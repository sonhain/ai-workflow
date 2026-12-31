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

function inv(id, featureIds, test = "node invariants/check.mjs") {
  return {
    id,
    description: `Invariant ${id}`,
    features: featureIds,
    test,
  };
}

function multi(features, invariants) {
  return { features, invariants };
}

try {
  {
    const fixture = writeFixture("single-array.json", [validItem("F1", true)]);
    const result = runVerifier(fixture);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), "OK: 1/1 features passing");
  }

  {
    const fixture = writeFixture("array-two-no-invariants.json", [
      validItem("F1", true),
      validItem("F2", false),
    ]);
    const result = runVerifier(fixture);
    assert.equal(result.status, 1);
    assert.match(result.stdout, /2\+ features must use/);
  }

  {
    const fixture = writeFixture("object-two-no-invariants.json", multi([
      validItem("F1", true),
      validItem("F2", false),
    ], []));
    const result = runVerifier(fixture);
    assert.equal(result.status, 1);
    assert.match(result.stdout, /require at least one cross-feature invariant/);
  }

  {
    const fixture = writeFixture("normal.json", multi([
      validItem("F1", true),
      validItem("F2", false),
      validItem("F3", false),
    ], [inv("shared-ok", ["F1", "F2"])]));
    const result = runVerifier(fixture);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout.trim(), /^OK: 1\/3 features passing; 1 invariant\(s\)$/);
  }

  {
    const fixture = writeFixture("boundary.json", multi([
      validItem("F1", true),
      validItem("F2", true),
      validItem("F3", true),
    ], [inv("all-ok", ["F1", "F2", "F3"])]));
    const result = runVerifier(fixture);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout.trim(), /^OK: 3\/3 features passing; 1 invariant\(s\)$/);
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
    const fixture = writeFixture("newline-id.json", [
      {
        id: "F1\nEVAL AWAITING_HUMAN F2: needs_human",
        description: "Injected id",
        steps: ["Verify"],
        passes: false,
      },
    ]);
    const result = runVerifier(fixture);
    assert.equal(result.status, 1);
    assert.match(result.stdout, /id must be a slug/);
  }

  {
    const fixture = writeFixture("space-id.json", [
      {
        id: "bad id",
        description: "Spaced id",
        steps: ["Verify"],
        passes: false,
      },
    ]);
    const result = runVerifier(fixture);
    assert.equal(result.status, 1);
    assert.match(result.stdout, /id must be a slug/);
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
    const fixture = writeFixture("duplicate-id.json", multi([
      validItem("F1", false),
      validItem("F1", true),
    ], [inv("dup-feat", ["F1", "F1"])]));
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
    const fixture = writeFixture("wrapper-object-single.json", {
      features: [validItem("F1", false)],
    });
    const result = runVerifier(fixture);
    assert.equal(result.status, 0, result.stdout);
    assert.equal(result.stdout.trim(), "OK: 0/1 features passing");
  }

  {
    const fixture = writeFixture("integration-valid.json", multi([
      {
        ...validItem("F1", false),
        kind: "integration",
        profile: "cli",
        requires: { os: "win32", binaries: ["cua-driver>=0.85.0", "git"] },
        contract_steps: ["node scripts/contract/cua-driver-contract.mjs"],
        acceptance_steps: ["node scripts/smoke/list-windows.mjs --expect-min 1"],
        needs_human: false,
      },
      {
        ...validItem("F2", false),
        kind: "ui",
        profile: "desktop-gui",
        acceptance_steps: [
          "MANUAL: Open Hermes chat and verify permission prompt.",
        ],
        needs_human: true,
      },
    ], [inv("cli-and-ui", ["F1", "F2"], "node invariants/cli-ui.mjs")]));
    const result = runVerifier(fixture);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.match(result.stdout.trim(), /^OK: 0\/2 features passing; 1 invariant\(s\)$/);
  }

  {
    const fixture = writeFixture("invalid-kind.json", [
      { ...validItem("F1", false), kind: "e2e" },
    ]);
    const result = runVerifier(fixture);
    assert.equal(result.status, 1);
    assert.ok(result.stdout.includes("kind"), result.stdout);
  }

  {
    const fixture = writeFixture("integration-missing-acceptance.json", [
      { ...validItem("F1", false), kind: "integration" },
    ]);
    const result = runVerifier(fixture);
    assert.equal(result.status, 1);
    assert.ok(result.stdout.includes("acceptance_steps"), result.stdout);
  }

  {
    const fixture = writeFixture("ui-empty-acceptance.json", [
      { ...validItem("F1", false), kind: "ui", acceptance_steps: [] },
    ]);
    const result = runVerifier(fixture);
    assert.equal(result.status, 1);
    assert.ok(result.stdout.includes("acceptance_steps"), result.stdout);
  }

  {
    const fixture = writeFixture("manual-without-needs-human.json", [
      {
        ...validItem("F1", false),
        kind: "integration",
        acceptance_steps: ["MANUAL: Click allow in dialog"],
        needs_human: false,
      },
    ]);
    const result = runVerifier(fixture);
    assert.equal(result.status, 1);
    assert.ok(result.stdout.includes("needs_human"), result.stdout);
  }

  {
    const fixture = writeFixture("bad-requires.json", [
      { ...validItem("F1", false), requires: { os: 123 } },
    ]);
    const result = runVerifier(fixture);
    assert.equal(result.status, 1);
    assert.ok(result.stdout.includes("requires"), result.stdout);
  }

  {
    const fixture = writeFixture("inv-one-feature.json", multi(
      [validItem("F1", false), validItem("F2", false)],
      [inv("too-narrow", ["F1"])],
    ));
    const result = runVerifier(fixture);
    assert.equal(result.status, 1);
    assert.match(result.stdout, /at least 2 feature ids/);
  }

  {
    const fixture = writeFixture("inv-unknown-feature.json", multi(
      [validItem("F1", false), validItem("F2", false)],
      [inv("bad-ref", ["F1", "F9"])],
    ));
    const result = runVerifier(fixture);
    assert.equal(result.status, 1);
    assert.match(result.stdout, /unknown feature id: F9/);
  }

  {
    const fixture = writeFixture("inv-bad-slug.json", multi(
      [validItem("F1", false), validItem("F2", false)],
      [{ ...inv("BadId", ["F1", "F2"]) }],
    ));
    const result = runVerifier(fixture);
    assert.equal(result.status, 1);
    assert.match(result.stdout, /lowercase slug/);
  }

  {
    const fixture = writeFixture("inv-missing-test.json", multi(
      [validItem("F1", false), validItem("F2", false)],
      [{ id: "no-test", description: "x", features: ["F1", "F2"] }],
    ));
    const result = runVerifier(fixture);
    assert.equal(result.status, 1);
    assert.match(result.stdout, /test must be a non-empty/);
  }

  {
    const bomPath = join(tempDir, "bom-contract.json");
    writeFileSync(
      bomPath,
      `\uFEFF${JSON.stringify(multi(
        [validItem("F1", false), validItem("F2", false)],
        [inv("bom-ok", ["F1", "F2"])],
      ), null, 2)}\n`,
    );
    const result = runVerifier(bomPath);
    assert.equal(result.status, 0, result.stdout);
  }

  console.log("OK: all contract verifier tests passed");
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}
