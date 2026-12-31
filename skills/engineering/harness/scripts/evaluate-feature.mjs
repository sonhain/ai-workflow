import { spawnSync } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { appendLog, parseUsage } from "./harness-log.mjs";
import { loadPromptEnv } from "./harness-prompt.mjs";
import { permissionDenial } from "./permission-denial.mjs";
import { parsePositiveInt, resolveBash, runTimed } from "./run-with-timeout.mjs";
import { readContract, writeContract } from "./json-file.mjs";

const FEATURE_ID = process.env.FEATURE_ID;
const EVAL_CMD = process.env.EVAL_CMD;
const TARGET_DIR = process.env.TARGET_DIR ?? process.cwd();
const TASK = process.env.TASK;
const LOOP_ROUND = Number(process.env.LOOP_ROUND ?? "0");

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

function writeEvalLog(task, result, verdict, reason, extra = {}) {
  const usage = parseUsage(`${result.stdout}\n${result.stderr}`);
  const record = {
    ts: new Date().toISOString(),
    task,
    round: LOOP_ROUND,
    phase: "eval",
    feature: FEATURE_ID,
    durationMs: result.durationMs,
    exitCode: result.timedOut ? null : result.status,
    timedOut: result.timedOut,
    verdict,
    reason,
    newCommit: true,
    ...extra,
  };
  if (process.env.HARNESS_EVALUATOR_AGENT || process.env.HARNESS_AGENT) {
    record.agent = process.env.HARNESS_EVALUATOR_AGENT || process.env.HARNESS_AGENT;
  }
  if (process.env.HARNESS_AGENT_SOURCE) {
    record.agentSource = process.env.HARNESS_AGENT_SOURCE;
  }
  if (usage?.tokens) {
    record.tokens = usage.tokens;
  }
  if (usage?.costUsd !== undefined) {
    record.costUsd = usage.costUsd;
  }
  appendLog(TARGET_DIR, task, record);
}

function writeTierLogs(task, tiers) {
  for (const entry of tiers) {
    appendLog(TARGET_DIR, task, {
      ts: new Date().toISOString(),
      task,
      round: LOOP_ROUND,
      phase: "eval-tier",
      feature: FEATURE_ID,
      tier: entry.tier,
      ok: Boolean(entry.ok),
    });
  }
}

function compareSemver(a, b) {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i += 1) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) {
      return (pa[i] ?? 0) - (pb[i] ?? 0);
    }
  }
  return 0;
}

function checkRequires(requires) {
  if (!requires || typeof requires !== "object") {
    return null;
  }
  if (requires.os && process.platform !== requires.os) {
    return `environment missing: requires os ${requires.os}, current ${process.platform}`;
  }
  if (Array.isArray(requires.binaries)) {
    for (const spec of requires.binaries) {
      const match = String(spec).trim().match(/^([^>=<\s]+)(?:>=(\d+\.\d+\.\d+))?$/);
      if (!match) {
        return `environment missing: invalid binary spec ${spec}`;
      }
      const [, bin, minVersion] = match;
      const probe = spawnSync(bin, ["--version"], {
        encoding: "utf8",
        shell: process.platform === "win32",
      });
      if (probe.error || probe.status !== 0) {
        return `environment missing: binary ${bin} not found`;
      }
      if (minVersion) {
        const output = `${probe.stdout ?? ""}\n${probe.stderr ?? ""}`;
        const verMatch = output.match(/(\d+\.\d+\.\d+)/);
        if (!verMatch || compareSemver(verMatch[1], minVersion) < 0) {
          return `environment missing: binary ${bin} requires >=${minVersion} (found ${verMatch ? verMatch[1] : "unknown"})`;
        }
      }
    }
  }
  return null;
}

function findManualStep(item) {
  const lists = [
    item.steps ?? [],
    item.contract_steps ?? [],
    item.acceptance_steps ?? [],
  ];
  for (const list of lists) {
    for (const step of list) {
      if (typeof step === "string" && step.trim().startsWith("MANUAL:")) {
        return step.trim();
      }
    }
  }
  return null;
}

function requiresStrictEvidence(item) {
  const kind = item.kind ?? "unit";
  return (
    kind === "integration" ||
    kind === "ui" ||
    Boolean(item.profile) ||
    (Array.isArray(item.acceptance_steps) && item.acceptance_steps.length > 0)
  );
}

function deriveTiers(item, passed, parsedTiers) {
  if (Array.isArray(parsedTiers) && parsedTiers.length > 0) {
    return parsedTiers.filter(
      (t) =>
        t &&
        typeof t === "object" &&
        ["unit", "contract", "acceptance"].includes(t.tier) &&
        typeof t.ok === "boolean",
    );
  }
  const tiers = [{ tier: "unit", ok: passed }];
  if (Array.isArray(item.contract_steps) && item.contract_steps.length > 0) {
    tiers.push({ tier: "contract", ok: passed });
  }
  if (Array.isArray(item.acceptance_steps) && item.acceptance_steps.length > 0) {
    tiers.push({ tier: "acceptance", ok: passed });
  }
  return tiers;
}

if (!FEATURE_ID) {
  fail("FEATURE_ID is required");
}

if (!EVAL_CMD) {
  fail("EVAL_CMD is required");
}

try {
  resolveBash();
} catch (error) {
  fail(error.message);
}

if (EVAL_CMD.includes("--full-auto")) {
  console.log("WARNING: EVAL_CMD contains --full-auto, which Codex no longer supports");
}

let EVAL_TIMEOUT_SEC;
try {
  EVAL_TIMEOUT_SEC = parsePositiveInt("EVAL_TIMEOUT_SEC", process.env.EVAL_TIMEOUT_SEC, 600);
} catch (error) {
  fail(error.message);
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

const contract = readContract(featureListPath);
const features = contract.features;
const feature = features.find((item) => item.id === FEATURE_ID);
if (!feature) {
  fail(`FEATURE_ID not found: ${FEATURE_ID}`);
}

if (gitStatus().trim() !== "") {
  fail("git status --porcelain is not clean");
}

const envMissingReason = checkRequires(feature.requires);
if (envMissingReason) {
  mkdirSync(dirname(progressPath), { recursive: true });
  appendFileSync(progressPath, `EVAL FAIL ${FEATURE_ID}: ${envMissingReason}\n`);
  writeTierLogs(task, [{ tier: "acceptance", ok: false }]);
  writeEvalLog(
    task,
    { stdout: "", stderr: "", durationMs: 0, status: 2, timedOut: false },
    "FAIL",
    envMissingReason,
  );
  console.log(`FAIL: ${FEATURE_ID} - ${envMissingReason}`);
  process.exit(2);
}

let promptEnv;
try {
  promptEnv = loadPromptEnv("evaluator", {
    task,
    featureId: FEATURE_ID,
    targetDir: TARGET_DIR,
  });
} catch (error) {
  fail(error.message);
}

const evalResult = await runTimed(EVAL_CMD, {
  cwd: TARGET_DIR,
  env: { ...process.env, ...promptEnv, FEATURE_ID, TASK: task, TARGET_DIR },
  timeoutSec: EVAL_TIMEOUT_SEC,
  capture: true,
});

if (evalResult.bashMissing) {
  fail(evalResult.stderr || "bash is required to run EVAL_CMD");
}

if (evalResult.timedOut) {
  const dirtyAfterTimeout = gitStatus();
  if (dirtyAfterTimeout.trim() !== "") {
    fail(`evaluator modified files: ${dirtyAfterTimeout.trim()}`);
  }
  mkdirSync(dirname(progressPath), { recursive: true });
  appendFileSync(progressPath, `EVAL TIMEOUT ${FEATURE_ID}\n`);
  writeEvalLog(task, evalResult, "FAIL", `evaluator timed out after ${EVAL_TIMEOUT_SEC}s`);
  console.log(`FAIL: ${FEATURE_ID} - evaluator timed out after ${EVAL_TIMEOUT_SEC}s`);
  process.exit(2);
}

const evalDenial = permissionDenial(`${evalResult.stdout}\n${evalResult.stderr}`);
if (evalDenial) {
  fail(evalDenial);
}

if (evalResult.status !== 0) {
  fail(`EVAL_CMD failed with exit code ${evalResult.status}`);
}

const dirtyAfterEval = gitStatus();
if (dirtyAfterEval.trim() !== "") {
  fail(`evaluator modified files: ${dirtyAfterEval.trim()}`);
}

function isVerdict(value) {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    (value.verdict === "PASS" || value.verdict === "FAIL") &&
    typeof value.reason === "string" &&
    value.reason.trim() !== ""
  );
}

function verdictFromText(text) {
  const lines = String(text).split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    try {
      const parsed = JSON.parse(lines[index]);
      if (isVerdict(parsed)) {
        return parsed;
      }
    } catch {
      // Keep scanning earlier lines.
    }
  }
  return null;
}

const lines = evalResult.stdout.split(/\r?\n/).filter((line) => line.trim() !== "");
if (lines.length === 0) {
  fail("evaluator produced no stdout");
}

let parsed = verdictFromText(evalResult.stdout);
if (!parsed) {
  try {
    const envelope = JSON.parse(lines[lines.length - 1]);
    if (envelope && typeof envelope.response === "string") {
      parsed = verdictFromText(envelope.response);
    }
  } catch {
    parsed = null;
  }
}

if (!parsed) {
  fail("evaluator JSON must be {verdict: PASS|FAIL, reason: non-empty string}");
}

const manualStep = findManualStep(feature);
if (parsed.verdict === "PASS" && (manualStep || feature.needs_human === true)) {
  const manualDesc = manualStep
    ? manualStep.replace(/^MANUAL:\s*/, "")
    : "manual acceptance required";
  const reason = `needs_human: ${manualDesc}`;
  const tiers = [
    { tier: "unit", ok: true },
    ...(Array.isArray(feature.contract_steps) && feature.contract_steps.length > 0
      ? [{ tier: "contract", ok: true }]
      : []),
    { tier: "acceptance", ok: false },
  ];
  mkdirSync(dirname(progressPath), { recursive: true });
  appendFileSync(progressPath, `EVAL AWAITING_HUMAN ${FEATURE_ID}: ${reason}\n`);
  writeTierLogs(task, tiers);
  writeEvalLog(task, evalResult, "FAIL", reason);
  console.log(`FAIL: ${FEATURE_ID} - ${reason}`);
  process.exit(2);
}

if (parsed.verdict === "PASS" && requiresStrictEvidence(feature)) {
  const hasEvidence = Array.isArray(parsed.evidence) && parsed.evidence.length > 0;
  const hasNegativeCheck =
    parsed.negative_check !== null &&
    typeof parsed.negative_check === "object" &&
    !Array.isArray(parsed.negative_check);
  if (!hasEvidence || !hasNegativeCheck) {
    const reason = `missing required evidence or negative_check for ${feature.kind ?? "strict"} feature`;
    mkdirSync(dirname(progressPath), { recursive: true });
    appendFileSync(progressPath, `EVAL FAIL ${FEATURE_ID}: ${reason}\n`);
    writeTierLogs(task, deriveTiers(feature, false, parsed.tiers));
    writeEvalLog(task, evalResult, "FAIL", reason);
    console.log(`FAIL: ${FEATURE_ID} - ${reason}`);
    process.exit(2);
  }
}

if (parsed.verdict === "PASS") {
  feature.passes = true;
  writeContract(featureListPath, { ...contract, features });
  writeTierLogs(task, deriveTiers(feature, true, parsed.tiers));
  const extra = {};
  if (parsed.profile) extra.profile = parsed.profile;
  if (Array.isArray(parsed.evidence)) extra.evidence = parsed.evidence;
  if (parsed.negative_check) extra.negative_check = parsed.negative_check;
  writeEvalLog(task, evalResult, "PASS", parsed.reason, extra);
  console.log(`PASS: ${FEATURE_ID} - ${parsed.reason}`);
  process.exit(0);
}

mkdirSync(dirname(progressPath), { recursive: true });
appendFileSync(progressPath, `EVAL FAIL ${FEATURE_ID}: ${parsed.reason}\n`);
writeTierLogs(task, deriveTiers(feature, false, parsed.tiers));
writeEvalLog(task, evalResult, "FAIL", parsed.reason);
console.log(`FAIL: ${FEATURE_ID} - ${parsed.reason}`);
process.exit(2);
