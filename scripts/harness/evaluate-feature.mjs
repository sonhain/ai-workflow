import { spawnSync } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const FEATURE_ID = process.env.FEATURE_ID;
const EVAL_CMD = process.env.EVAL_CMD;
const TARGET_DIR = process.env.TARGET_DIR ?? process.cwd();
const TASK = process.env.TASK;

const scriptDir = dirname(fileURLToPath(import.meta.url));
const verifierPath = join(scriptDir, "verify-contract.mjs");

function fail(reason) {
  console.log(`ERROR: ${reason}`);
  process.exit(1);
}

function requireTask() {
  if (!TASK || !/^[a-z0-9]+([._-][a-z0-9]+)*$/.test(TASK)) {
    fail("TASK must be a lowercase slug (letters, digits, '.', '_' or '-')");
  }
  return TASK;
}

function gitStatus() {
  const result = spawnSync("git", ["status", "--porcelain"], {
    cwd: TARGET_DIR,
    encoding: "utf8",
  });
  if (result.status !== 0) {
    fail("git status --porcelain failed");
  }
  return result.stdout;
}

if (!FEATURE_ID) {
  fail("FEATURE_ID is required");
}

if (!EVAL_CMD) {
  fail("EVAL_CMD is required");
}

const task = requireTask();
const featureListPath = join(TARGET_DIR, "docs", "specs", `${task}.features.json`);
const progressPath = join(TARGET_DIR, "docs", "specs", `${task}.state.md`);

const verify = spawnSync(process.execPath, [verifierPath, featureListPath], {
  encoding: "utf8",
  env: { ...process.env, TASK: task },
});
if (verify.stdout) {
  process.stdout.write(verify.stdout);
}
if (verify.status !== 0) {
  process.exit(1);
}

const features = JSON.parse(readFileSync(featureListPath, "utf8"));
const feature = features.find((item) => item.id === FEATURE_ID);
if (!feature) {
  fail(`FEATURE_ID not found: ${FEATURE_ID}`);
}

if (gitStatus().trim() !== "") {
  fail("git status --porcelain is not clean");
}

const evalResult = spawnSync(EVAL_CMD, {
  cwd: TARGET_DIR,
  env: { ...process.env, FEATURE_ID, TASK: task, TARGET_DIR },
  encoding: "utf8",
  shell: true,
});

if (evalResult.status !== 0) {
  fail(`EVAL_CMD failed with exit code ${evalResult.status}`);
}

const dirtyAfterEval = gitStatus();
if (dirtyAfterEval.trim() !== "") {
  fail(`evaluator modified files: ${dirtyAfterEval.trim()}`);
}

const lines = evalResult.stdout.split(/\r?\n/).filter((line) => line.trim() !== "");
if (lines.length === 0) {
  fail("evaluator produced no stdout");
}

let parsed;
try {
  parsed = JSON.parse(lines[lines.length - 1]);
} catch {
  fail("evaluator last stdout line is not valid JSON");
}

if (
  parsed === null ||
  typeof parsed !== "object" ||
  Array.isArray(parsed) ||
  (parsed.verdict !== "PASS" && parsed.verdict !== "FAIL") ||
  typeof parsed.reason !== "string" ||
  parsed.reason.trim() === ""
) {
  fail("evaluator JSON must be {verdict: PASS|FAIL, reason: non-empty string}");
}

if (parsed.verdict === "PASS") {
  feature.passes = true;
  writeFileSync(featureListPath, `${JSON.stringify(features, null, 2)}\n`);
  console.log(`PASS: ${FEATURE_ID} - ${parsed.reason}`);
  process.exit(0);
}

mkdirSync(dirname(progressPath), { recursive: true });
appendFileSync(progressPath, `EVAL FAIL ${FEATURE_ID}: ${parsed.reason}\n`);
console.log(`FAIL: ${FEATURE_ID} - ${parsed.reason}`);
process.exit(2);
