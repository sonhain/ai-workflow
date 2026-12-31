import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { contract, featuresOf } from "./test-contract-helpers.mjs";

const script = fileURLToPath(new URL("./accept-features.mjs", import.meta.url));
const root = mkdtempSync(join(tmpdir(), "accept-features-"));

function git(...args) {
  const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

function run(ids, env = {}) {
  return spawnSync(process.execPath, [script, ids], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, TARGET_DIR: root, TASK: "demo", ...env },
  });
}

try {
  git("init");
  git("config", "user.email", "harness@example.test");
  git("config", "user.name", "Harness Test");
  mkdirSync(join(root, "docs", "specs"), { recursive: true });
  mkdirSync(join(root, ".harness"), { recursive: true });
  writeFileSync(join(root, "docs", "specs", "demo.features.json"), JSON.stringify(contract([
    { id: "A", description: "A", steps: ["node --version"], passes: false, needs_human: true, acceptance_steps: ["MANUAL: check A"] },
    { id: "B", description: "B", steps: ["node --version"], passes: false },
  ]), null, 2));
  writeFileSync(join(root, ".harness", "status.json"), JSON.stringify({
    task: "demo",
    features: { A: { state: "awaiting_human", failures: 0 }, B: { state: "pending", failures: 0 } },
  }, null, 2));
  git("add", ".");
  git("commit", "-m", "fixture");

  const refused = run("A", { FEATURE_ID: "A" });
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /refuse --accept inside a harness worker/);

  const refusedWorker = run("A", { HARNESS_IN_WORKER: "1" });
  assert.equal(refusedWorker.status, 1);

  const ok = run("A");
  assert.equal(ok.status, 0, `${ok.stdout}\n${ok.stderr}`);
  assert.match(ok.stdout, /accepted: A/);
  const features = featuresOf(JSON.parse(readFileSync(join(root, "docs", "specs", "demo.features.json"), "utf8")));
  assert.equal(features[0].passes, true);
  assert.equal(features[1].passes, false);
  assert.match(git("log", "-1", "--pretty=%s"), /^human: accept A$/);
  console.log("accept features: OK");
} finally {
  rmSync(root, { recursive: true, force: true });
}
