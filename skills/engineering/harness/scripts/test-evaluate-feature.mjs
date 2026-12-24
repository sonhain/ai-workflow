import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const evaluatePath = join(dirname(fileURLToPath(import.meta.url)), "evaluate-feature.mjs");
const tempRoot = mkdtempSync(join(tmpdir(), "evaluate-feature-"));
const TASK = "demo";
const featuresRel = join("docs", "specs", `${TASK}.features.json`);
const stateRel = join("docs", "specs", `${TASK}.state.md`);

function git(cwd, args) {
  const result = spawnSync("git", args, { cwd, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return result;
}

function feature(id, passes) {
  return {
    id,
    description: `Feature ${id}`,
    steps: [`Verify ${id}`],
    passes,
  };
}

function createRepo(name) {
  const dir = join(tempRoot, name);
  mkdirSync(join(dir, "docs", "specs"), { recursive: true });
  git(dir, ["init"]);
  git(dir, ["config", "user.name", "Eval Test"]);
  git(dir, ["config", "user.email", "eval-test@example.com"]);
  git(dir, ["config", "commit.gpgsign", "false"]);
  writeFileSync(
    join(dir, featuresRel),
    `${JSON.stringify([feature("F1", false), feature("F2", false)], null, 2)}\n`,
  );
  writeFileSync(join(dir, stateRel), "Session start\n");
  writeFileSync(join(dir, "notes.txt"), "tracked notes\n");
  git(dir, ["add", featuresRel, stateRel, "notes.txt"]);
  git(dir, ["commit", "-m", "initial contract"]);
  return dir;
}

function writeEvaluator(name, source) {
  const evaluatorPath = join(tempRoot, name);
  writeFileSync(evaluatorPath, source);
  return evaluatorPath;
}

function runEvaluate(dir, featureId, evaluatorPath) {
  return spawnSync(process.execPath, [evaluatePath], {
    encoding: "utf8",
    env: {
      ...process.env,
      FEATURE_ID: featureId,
      EVAL_CMD: `node ${JSON.stringify(evaluatorPath)}`,
      TARGET_DIR: dir,
      TASK,
    },
  });
}

function readFeatures(dir) {
  return JSON.parse(readFileSync(join(dir, featuresRel), "utf8"));
}

try {
  {
    const dir = createRepo("pass");
    const evaluatorPath = writeEvaluator(
      "pass-eval.mjs",
      `console.log(JSON.stringify({ verdict: "PASS", reason: "F1 works" }));\n`,
    );
    const result = runEvaluate(dir, "F1", evaluatorPath);
    assert.equal(result.status, 0, result.stderr || result.stdout);
    assert.ok(result.stdout.includes("PASS: F1 - F1 works"), result.stdout);
    const features = readFeatures(dir);
    assert.equal(features[0].passes, true);
    assert.equal(features[1].passes, false);
    const raw = readFileSync(join(dir, featuresRel), "utf8");
    assert.equal(raw, `${JSON.stringify(features, null, 2)}\n`);
  }

  {
    const dir = createRepo("fail");
    const evaluatorPath = writeEvaluator(
      "fail-eval.mjs",
      `console.log("debug line");\nconsole.log(JSON.stringify({ verdict: "FAIL", reason: "list is empty" }));\n`,
    );
    const result = runEvaluate(dir, "F1", evaluatorPath);
    assert.equal(result.status, 2, result.stderr || result.stdout);
    assert.ok(result.stdout.includes("FAIL: F1 - list is empty"), result.stdout);
    assert.equal(readFeatures(dir)[0].passes, false);
    const progress = readFileSync(join(dir, stateRel), "utf8");
    assert.ok(progress.includes("EVAL FAIL F1: list is empty"), progress);
  }

  {
    const dir = createRepo("dirty-eval");
    const evaluatorPath = writeEvaluator(
      "dirty-eval.mjs",
      `import { writeFileSync } from "node:fs";\nwriteFileSync("notes.txt", "tampered\\n");\nconsole.log(JSON.stringify({ verdict: "PASS", reason: "should not count" }));\n`,
    );
    const result = runEvaluate(dir, "F1", evaluatorPath);
    assert.equal(result.status, 1, result.stderr || result.stdout);
    assert.ok(result.stdout.includes("ERROR: evaluator modified files:"), result.stdout);
    assert.equal(readFeatures(dir)[0].passes, false);
    assert.equal(readFileSync(join(dir, "notes.txt"), "utf8"), "tampered\n");
  }

  {
    const dir = createRepo("non-json");
    const evaluatorPath = writeEvaluator("non-json-eval.mjs", `console.log("not json");\n`);
    const result = runEvaluate(dir, "F1", evaluatorPath);
    assert.equal(result.status, 1, result.stderr || result.stdout);
    assert.ok(result.stdout.includes("ERROR:"), result.stdout);
    assert.equal(readFeatures(dir)[0].passes, false);
  }

  {
    const dir = createRepo("missing-id");
    const markerPath = join(dir, "evaluator-ran.txt");
    const evaluatorPath = writeEvaluator(
      "marker-eval.mjs",
      `import { writeFileSync } from "node:fs";\nwriteFileSync("evaluator-ran.txt", "ran\\n");\nconsole.log(JSON.stringify({ verdict: "PASS", reason: "should not run" }));\n`,
    );
    const result = runEvaluate(dir, "F9", evaluatorPath);
    assert.equal(result.status, 1, result.stderr || result.stdout);
    assert.ok(result.stdout.includes("ERROR:"), result.stdout);
    assert.equal(existsSync(markerPath), false);
    assert.equal(readFeatures(dir)[0].passes, false);
  }

  {
    const dir = createRepo("agy-envelope");
    const evaluatorPath = writeEvaluator(
      "agy-eval.mjs",
      `const verdict = JSON.stringify({ verdict: "PASS", reason: "from agy response" });
console.log(JSON.stringify({ status: "SUCCESS", response: verdict + "\\n", usage: { input_tokens: 3, output_tokens: 2 } }));
`,
    );
    const result = runEvaluate(dir, "F1", evaluatorPath);
    assert.equal(result.status, 0, result.stderr || result.stdout);
    assert.ok(result.stdout.includes("PASS: F1 - from agy response"), result.stdout);
    assert.equal(readFeatures(dir)[0].passes, true);
  }

  console.log("OK: all evaluator tests passed");
} finally {
  rmSync(tempRoot, { recursive: true, force: true });
}
