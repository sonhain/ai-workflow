import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const MAX_LOOPS = Number(process.env.MAX_LOOPS ?? "5");
const MAX_STUCK = Number(process.env.MAX_STUCK ?? "2");
const AGENT_CMD = process.env.AGENT_CMD;
const EVAL_CMD = process.env.EVAL_CMD;
const TARGET_DIR = process.env.TARGET_DIR ?? process.cwd();
const TASK = process.env.TASK;

const scriptDir = dirname(fileURLToPath(import.meta.url));
const verifierPath = join(scriptDir, "verify-contract.mjs");
const evaluatePath = join(scriptDir, "evaluate-feature.mjs");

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

const task = requireTask();
const featureListRel = join("docs", "specs", `${task}.features.json`);
const progressRel = join("docs", "specs", `${task}.state.md`);
const featureListPath = join(TARGET_DIR, featureListRel);
const progressPath = join(TARGET_DIR, progressRel);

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

function readFeatures() {
  return JSON.parse(readFileSync(featureListPath, "utf8"));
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

function runAgent(round) {
  const result = spawnSync(AGENT_CMD, {
    cwd: TARGET_DIR,
    env: {
      ...process.env,
      LOOP_ROUND: String(round),
      TASK: task,
      TARGET_DIR,
    },
    shell: true,
    stdio: "inherit",
  });
  if (result.status !== 0) {
    fail(`agent command failed at round ${round}`);
  }
}

function commitFiles(paths, message) {
  const add = git(["add", ...paths]);
  if (add.status !== 0) {
    fail("git add failed");
  }
  const commit = git(["commit", "-m", message]);
  if (commit.status !== 0) {
    fail("git commit failed");
  }
}

function evaluateFirstFailingFeature() {
  const failing = readFeatures().find((feature) => feature.passes === false);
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
    },
  });

  if (result.stdout) {
    process.stdout.write(result.stdout);
  }
  if (result.stderr) {
    process.stderr.write(result.stderr);
  }

  if (result.status === 0) {
    commitFiles([featureListRel], `harness: mark ${failing.id} passing`);
    return;
  }

  if (result.status === 2) {
    commitFiles([progressRel], `harness: record eval fail ${failing.id}`);
    return;
  }

  process.exit(1);
}

if (!Number.isInteger(MAX_LOOPS) || MAX_LOOPS < 1) {
  fail("MAX_LOOPS must be a positive integer");
}

if (!Number.isInteger(MAX_STUCK) || MAX_STUCK < 1) {
  fail("MAX_STUCK must be a positive integer");
}

if (!AGENT_CMD) {
  fail("AGENT_CMD is required");
}

if (verifyContract()) {
  console.log("DONE: all features passing");
  process.exit(0);
}

let stuck = 0;

for (let round = 1; round <= MAX_LOOPS; round += 1) {
  const beforeHash = gitHead();
  const passesBefore = EVAL_CMD ? passesById(readFeatures()) : null;
  runAgent(round);
  const afterHash = gitHead();

  if (afterHash !== beforeHash) {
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
    evaluateFirstFailingFeature();
  }

  if (verifyContract()) {
    console.log(`DONE: all features passing at round ${round}`);
    process.exit(0);
  }

  if (stuck >= MAX_STUCK) {
    console.log(`STOPPED: max stuck (${stuck}/${MAX_STUCK}) at round ${round}`);
    process.exit(2);
  }
}

console.log(`STOPPED: max loops (${MAX_LOOPS}) reached`);
process.exit(3);
