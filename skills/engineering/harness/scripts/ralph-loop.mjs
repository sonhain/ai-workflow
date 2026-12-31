import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  appendLog,
  logPath,
  logRel,
  parseUsage,
  printSummary,
  readLog,
  summarize,
} from "./harness-log.mjs";
import { loadPromptEnv, resolveSkillDir } from "./harness-prompt.mjs";
import { samePath } from "./path-normalize.mjs";
import { permissionDenial } from "./permission-denial.mjs";
import { parsePositiveInt, resolveBash, runTimed } from "./run-with-timeout.mjs";
import { readContract, writeContract } from "./json-file.mjs";

const TARGET_DIR = process.env.TARGET_DIR ?? process.cwd();
const TASK = process.env.TASK;
const AGENT_CMD = process.env.AGENT_CMD;
const EVAL_CMD = process.env.EVAL_CMD;
const FEATURE_ID = process.env.FEATURE_ID;

const scriptDir = dirname(fileURLToPath(import.meta.url));
const verifierPath = join(scriptDir, "verify-contract.mjs");
const evaluatePath = join(scriptDir, "evaluate-feature.mjs");
const loopStarted = Date.now();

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

function readPositive(name, fallback) {
  try {
    return parsePositiveInt(name, process.env[name], fallback);
  } catch (error) {
    fail(error.message);
  }
}

const task = requireTask();
const featureListRel = join("docs", "specs", `${task}.features.json`);
const progressRel = join("docs", "specs", `${task}.state.md`);
const harnessLogRel = logRel(task);
const featureListPath = join(TARGET_DIR, featureListRel);
const progressPath = join(TARGET_DIR, progressRel);
const harnessLogPath = logPath(TARGET_DIR, task);

let MAX_LOOPS;
let MAX_STUCK;
let ROUND_TIMEOUT_SEC;
let EVAL_TIMEOUT_SEC;
let totalBudgetMs = null;

function git(args) {
  return spawnSync("git", args, {
    cwd: TARGET_DIR,
    encoding: "utf8",
  });
}

function gitHead() {
  const result = git(["rev-parse", "HEAD"]);
  if (result.status !== 0) {
    fail("git rev-parse HEAD failed");
  }
  return result.stdout.trim();
}

function gitStatusPorcelain() {
  const result = git(["status", "--porcelain"]);
  if (result.status !== 0) {
    fail("git status --porcelain failed");
  }
  return result.stdout;
}

function readContractFile() {
  return readContract(featureListPath);
}

function readFeatures() {
  return readContractFile().features;
}

function readInvariants() {
  return readContractFile().invariants;
}

const awaitingHumanIds = new Set();

function loadAwaitingHumanFromState() {
  if (!existsSync(progressPath)) {
    return;
  }
  const content = readFileSync(progressPath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const match = line.match(/^EVAL AWAITING_HUMAN ([^:\s]+)/);
    if (match) {
      awaitingHumanIds.add(match[1]);
    }
  }
}

function firstFailingFeature() {
  if (FEATURE_ID) {
    const feature = readFeatures().find((item) => item.id === FEATURE_ID);
    if (!feature) fail(`unknown FEATURE_ID: ${FEATURE_ID}`);
    return feature.passes === false && !awaitingHumanIds.has(feature.id) ? feature : null;
  }
  return (
    readFeatures().find(
      (feature) => feature.passes === false && !awaitingHumanIds.has(feature.id),
    ) ?? null
  );
}

function passesById(features) {
  return new Map(features.map((feature) => [feature.id, feature.passes]));
}

function generatorChangedPasses(before, after) {
  if (before.size !== after.size) {
    return true;
  }
  for (const [id, passes] of before) {
    if (!after.has(id) || after.get(id) !== passes) {
      return true;
    }
  }
  return false;
}

function verifyContract() {
  const result = spawnSync(process.execPath, [verifierPath, featureListPath], {
    encoding: "utf8",
    env: { ...process.env, TASK: task },
  });
  if (result.stdout) {
    process.stdout.write(result.stdout);
  }
  if (result.status !== 0) {
    process.exit(1);
  }

  const features = readFeatures();
  return features.every((feature) => feature.passes === true);
}

function assertTargetToplevel() {
  const result = git(["rev-parse", "--show-toplevel"]);
  if (result.status !== 0) {
    fail("git rev-parse --show-toplevel failed");
  }
  if (!samePath(result.stdout.trim(), TARGET_DIR)) {
    fail("TARGET_DIR must be the git toplevel of the harness worktree");
  }
}

function discardUncommittedInWorktree() {
  assertTargetToplevel();
  const reset = git(["reset", "--hard"]);
  if (reset.status !== 0) {
    fail("git reset --hard failed in the harness worktree");
  }
  const clean = git(["clean", "-fd"]);
  if (clean.status !== 0) {
    fail("git clean -fd failed in the harness worktree");
  }
}

function stagedOrDirty(paths) {
  const result = git(["status", "--porcelain", "--", ...paths]);
  return result.stdout.trim() !== "";
}

function commitFiles(paths, message) {
  const add = git(["add", ...paths]);
  if (add.status !== 0) {
    fail("git add failed");
  }
  if (!stagedOrDirty(paths) && git(["diff", "--cached", "--quiet"]).status === 0) {
    return;
  }
  const cached = git(["diff", "--cached", "--quiet"]);
  if (cached.status === 0) {
    return;
  }
  const commit = git(["commit", "-m", message]);
  if (commit.status !== 0) {
    fail("git commit failed");
  }
}

function writeAgentLog(round, featureId, result, newCommit) {
  const usage = parseUsage(`${result.stdout}\n${result.stderr}`);
  const record = {
    ts: new Date().toISOString(),
    task,
    round,
    phase: "agent",
    feature: featureId,
    durationMs: result.durationMs,
    exitCode: result.timedOut ? null : result.status,
    timedOut: result.timedOut,
    newCommit,
  };
  if (process.env.HARNESS_GENERATOR_AGENT || process.env.HARNESS_AGENT) {
    record.agent = process.env.HARNESS_GENERATOR_AGENT || process.env.HARNESS_AGENT;
  }
  if (process.env.HARNESS_AGENT_SOURCE) {
    record.agentSource = process.env.HARNESS_AGENT_SOURCE;
  }
  if (result.timedOut) {
    record.reason = `agent timed out after ${ROUND_TIMEOUT_SEC}s`;
  }
  if (usage?.tokens) {
    record.tokens = usage.tokens;
  }
  if (usage?.costUsd !== undefined) {
    record.costUsd = usage.costUsd;
  }
  appendLog(TARGET_DIR, task, record);
}

function finish(code, message) {
  if (message) {
    console.log(message);
  }
  if (awaitingHumanIds.size > 0) {
    console.log(
      `AWAITING HUMAN (${awaitingHumanIds.size}): ${[...awaitingHumanIds].join(", ")}`,
    );
  }
  const records = readLog(harnessLogPath);
  printSummary(summarize(records, Date.now() - loopStarted), harnessLogPath);
  process.exit(code);
}

function budgetExceeded() {
  return totalBudgetMs !== null && Date.now() - loopStarted >= totalBudgetMs;
}

async function runAgent(round) {
  let promptEnv;
  try {
    promptEnv = loadPromptEnv("generator", { task, featureId: FEATURE_ID, targetDir: TARGET_DIR });
    if (FEATURE_ID) {
      const feature = readFeatures().find((item) => item.id === FEATURE_ID);
      promptEnv.HARNESS_PROMPT += `\n\nImplement only feature ${FEATURE_ID}: ${JSON.stringify(feature)}. Run focused tests for its changed files; a separate grading step runs the full project check afterward.\n`;
    }
  } catch (error) {
    fail(error.message);
  }
  const result = await runTimed(AGENT_CMD, {
    cwd: TARGET_DIR,
    env: {
      ...process.env,
      ...promptEnv,
      LOOP_ROUND: String(round),
      TASK: task,
      TARGET_DIR,
    },
    timeoutSec: ROUND_TIMEOUT_SEC,
    capture: false,
  });
  if (result.bashMissing) {
    fail(result.stderr || "bash is required to run AGENT_CMD");
  }
  return result;
}

async function evaluateFirstFailingFeature(round) {
  const failing = firstFailingFeature();
  if (!failing) {
    return;
  }

  const result = spawnSync(process.execPath, [evaluatePath], {
    cwd: TARGET_DIR,
    encoding: "utf8",
    env: {
      ...process.env,
      FEATURE_ID: failing.id,
      EVAL_CMD,
      TARGET_DIR,
      TASK: task,
      LOOP_ROUND: String(round),
      EVAL_TIMEOUT_SEC: String(EVAL_TIMEOUT_SEC),
    },
  });

  if (result.stdout) {
    process.stdout.write(result.stdout);
  }
  if (result.stderr) {
    process.stderr.write(result.stderr);
  }

  if (result.status === 0) {
    commitFiles([featureListRel, harnessLogRel], `harness: mark ${failing.id} passing`);
    return;
  }

  if (result.status === 2) {
    if (String(result.stdout ?? "").includes("needs_human:")) {
      awaitingHumanIds.add(failing.id);
      commitFiles([progressRel, harnessLogRel], `harness: mark ${failing.id} awaiting_human`);
      return;
    }
    commitFiles([progressRel, harnessLogRel], `harness: record eval fail ${failing.id}`);
    return;
  }

  process.exit(1);
}

/**
 * Serial-mode cross-feature invariants: when every named feature has
 * passes:true, run the invariant command. On failure, roll back the
 * newly-passed feature ids and stop. Parallel mode also enforces these at
 * merge time (including awaiting_human once landed on integration).
 */
async function enforceReadyInvariants(newlyPassedIds = []) {
  // Parallel workers set FEATURE_ID; the scheduler runs invariants at merge time
  // (including awaiting_human once landed). Serial mode enforces here.
  if (FEATURE_ID) return;
  const contract = readContractFile();
  const byId = new Map(contract.features.map((feature) => [feature.id, feature]));
  for (const item of contract.invariants) {
    if (!item.features.every((featureId) => byId.get(featureId)?.passes === true)) {
      continue;
    }
    console.log(`invariant: ${item.id}`);
    const result = await runTimed(item.test, {
      cwd: TARGET_DIR,
      env: { ...process.env, INVARIANT_ID: item.id },
      timeoutSec: EVAL_TIMEOUT_SEC,
      capture: true,
    });
    const dirty = gitStatusPorcelain().trim() !== "";
    if (result.status === 0 && !result.timedOut && !dirty) {
      continue;
    }
    for (const featureId of newlyPassedIds) {
      if (!item.features.includes(featureId)) continue;
      const feature = byId.get(featureId);
      if (feature) feature.passes = false;
    }
    writeContract(featureListPath, contract);
    appendFileSync(
      progressPath,
      `INVARIANT FAIL ${item.id}: after ${newlyPassedIds.join(",") || "features"}\n`,
    );
    commitFiles(
      [featureListRel, progressRel],
      `harness: invariant ${item.id} failed`,
    );
    fail(
      `invariant ${item.id} failed` +
        (result.timedOut ? " (timed out)" : "") +
        (dirty ? " (modified worktree)" : ""),
    );
  }
}

MAX_LOOPS = readPositive("MAX_LOOPS", 5);
MAX_STUCK = readPositive("MAX_STUCK", 2);
ROUND_TIMEOUT_SEC = readPositive("ROUND_TIMEOUT_SEC", 900);
EVAL_TIMEOUT_SEC = readPositive("EVAL_TIMEOUT_SEC", 600);

if (process.env.MAX_TOTAL_SEC !== undefined && String(process.env.MAX_TOTAL_SEC).trim() !== "") {
  totalBudgetMs = readPositive("MAX_TOTAL_SEC", null) * 1000;
} else if (process.env.MAX_TOTAL_MIN !== undefined && String(process.env.MAX_TOTAL_MIN).trim() !== "") {
  totalBudgetMs = readPositive("MAX_TOTAL_MIN", null) * 60 * 1000;
}

if (!AGENT_CMD) {
  fail("AGENT_CMD is required");
}

try {
  resolveBash();
} catch (error) {
  fail(error.message);
}

if (AGENT_CMD.includes("--full-auto")) {
  console.log("WARNING: AGENT_CMD contains --full-auto, which Codex no longer supports");
}

const skillDir = resolveSkillDir(TARGET_DIR);
process.env.HARNESS_SKILL_DIR = skillDir;

loadAwaitingHumanFromState();

if (verifyContract() || (FEATURE_ID && !firstFailingFeature())) {
  finish(0, "DONE: all features passing");
}

if (!firstFailingFeature() && awaitingHumanIds.size > 0) {
  finish(0, `DONE: all automated features passing (${awaitingHumanIds.size} awaiting_human)`);
}

let stuck = 0;

for (let round = 1; round <= MAX_LOOPS; round += 1) {
  if (budgetExceeded()) {
    finish(4, "STOPPED: time budget");
  }

  // Evaluate-first: skip the generator when automated tiers already pass.
  // Enabled for worker/resume runs via HARNESS_EVALUATE_FIRST=1 (scheduler sets
  // this on resume and for parallel workers). Gated so legacy fixtures that
  // stub EVAL_CMD as unconditional PASS keep exercising the generator path.
  if (
    EVAL_CMD &&
    FEATURE_ID &&
    process.env.HARNESS_EVALUATE_FIRST === "1" &&
    firstFailingFeature()
  ) {
    const beforeEval = passesById(readFeatures());
    await evaluateFirstFailingFeature(0);
    const newlyPassed = readFeatures()
      .filter((feature) => feature.passes === true && beforeEval.get(feature.id) === false)
      .map((feature) => feature.id);
    await enforceReadyInvariants(newlyPassed);
    if (verifyContract()) {
      finish(0, "DONE: evaluate-first marked features passing");
    }
    if (!firstFailingFeature() && awaitingHumanIds.size > 0) {
      finish(
        0,
        `DONE: evaluate-first left ${awaitingHumanIds.size} awaiting_human`,
      );
    }
    if (!firstFailingFeature()) {
      finish(0, "DONE: evaluate-first marked features passing");
    }
  }

  const beforeHash = gitHead();
  const passesBefore = EVAL_CMD ? passesById(readFeatures()) : null;
  const featureId = firstFailingFeature()?.id ?? null;
  if (!featureId) {
    finish(0, `DONE: no failing features at round ${round}`);
  }
  const agentResult = await runAgent(round);

  if (agentResult.timedOut) {
    discardUncommittedInWorktree();
    writeAgentLog(round, featureId, agentResult, false);
    commitFiles([harnessLogRel], `harness: record agent timeout round ${round}`);
    stuck += 1;
    console.log(`TIMEOUT: agent timed out after ${ROUND_TIMEOUT_SEC}s at round ${round}`);
    if (stuck >= MAX_STUCK) {
      finish(2, `STOPPED: max stuck (${stuck}/${MAX_STUCK}) at round ${round}`);
    }
    if (budgetExceeded()) {
      finish(4, "STOPPED: time budget");
    }
    continue;
  }

  const denial = permissionDenial(`${agentResult.stdout}\n${agentResult.stderr}`);
  if (denial) {
    fail(denial);
  }

  const generatorAgent = process.env.HARNESS_GENERATOR_AGENT || process.env.HARNESS_AGENT;
  if (
    generatorAgent === "agy" &&
    String(agentResult.stdout ?? "").trim() === "" &&
    String(agentResult.stderr ?? "").trim() === ""
  ) {
    fail("agent produced no output");
  }

  if (agentResult.status !== 0) {
    fail(`agent command failed at round ${round}`);
  }

  const afterHash = gitHead();
  const newCommit = afterHash !== beforeHash;
  if (newCommit) {
    stuck = 0;
  } else {
    stuck += 1;
  }

  if (EVAL_CMD) {
    if (gitStatusPorcelain().trim() !== "") {
      fail("agent left uncommitted changes");
    }
    if (generatorChangedPasses(passesBefore, passesById(readFeatures()))) {
      fail("generator modified passes");
    }
    verifyContract();
  }

  writeAgentLog(round, featureId, agentResult, newCommit);
  commitFiles([harnessLogRel], `harness: record agent round ${round}`);

  if (EVAL_CMD) {
    const beforeEval = passesById(readFeatures());
    await evaluateFirstFailingFeature(round);
    const newlyPassed = readFeatures()
      .filter((feature) => feature.passes === true && beforeEval.get(feature.id) === false)
      .map((feature) => feature.id);
    await enforceReadyInvariants(newlyPassed);
  }

  if (verifyContract() || (FEATURE_ID && !firstFailingFeature())) {
    finish(0, `DONE: all features passing at round ${round}`);
  }

  if (!firstFailingFeature() && awaitingHumanIds.size > 0) {
    finish(
      0,
      `DONE: all automated features passing at round ${round} (${awaitingHumanIds.size} awaiting_human)`,
    );
  }

  if (stuck >= MAX_STUCK) {
    finish(2, `STOPPED: max stuck (${stuck}/${MAX_STUCK}) at round ${round}`);
  }

  if (budgetExceeded()) {
    finish(4, "STOPPED: time budget");
  }
}

finish(3, `STOPPED: max loops (${MAX_LOOPS}) reached`);
