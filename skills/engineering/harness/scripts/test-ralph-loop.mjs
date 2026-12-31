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
import { contract, featuresOf } from "./test-contract-helpers.mjs";

const loopPath = join(dirname(fileURLToPath(import.meta.url)), "ralph-loop.mjs");
const tempRoot = mkdtempSync(join(tmpdir(), "ralph-loop-"));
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

function createRepo(name, featuresJson) {
  const dir = join(tempRoot, name);
  mkdirSync(join(dir, "docs", "specs"), { recursive: true });
  git(dir, ["init"]);
  git(dir, ["config", "user.name", "Ralph Test"]);
  git(dir, ["config", "user.email", "ralph-test@example.com"]);
  git(dir, ["config", "commit.gpgsign", "false"]);
  writeFileSync(join(dir, ".git", "info", "exclude"), "fake-agent.mjs\nrounds.log\n");
  writeFileSync(join(dir, featuresRel), featuresJson);
  writeFileSync(join(dir, stateRel), "# State: demo\n");
  git(dir, ["add", featuresRel, stateRel]);
  git(dir, ["commit", "-m", "initial features"]);
  return dir;
}

function writeAgent(dir, source) {
  const agentPath = join(dir, "fake-agent.mjs");
  writeFileSync(agentPath, source);
  return agentPath;
}

function runLoop(dir, agentPath, extraEnv = {}) {
  return spawnSync(process.execPath, [loopPath], {
    encoding: "utf8",
    env: {
      ...process.env,
      MAX_LOOPS: "3",
      MAX_STUCK: "2",
      AGENT_CMD: `node ${JSON.stringify(agentPath)}`,
      TARGET_DIR: dir,
      TASK,
      ...extraEnv,
    },
  });
}

function roundsExecuted(dir) {
  const logPath = join(dir, "rounds.log");
  if (!existsSync(logPath)) {
    return 0;
  }
  return readFileSync(logPath, "utf8").trim().split("\n").filter(Boolean).length;
}

const agentHelpers = `
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

appendFileSync("rounds.log", process.env.LOOP_ROUND + "\\n");

const featuresPath = "docs/specs/" + process.env.TASK + ".features.json";

function loadContract() {
  const data = JSON.parse(readFileSync(featuresPath, "utf8"));
  if (Array.isArray(data)) return { features: data, rootWasArray: true, invariants: [] };
  return { features: data.features, invariants: data.invariants || [], rootWasArray: false };
}

function loadFeatures() {
  return loadContract().features;
}

function saveAndCommit(features, message) {
  const prior = loadContract();
  const body = prior.rootWasArray && (!prior.invariants || !prior.invariants.length)
    ? features
    : { features, invariants: prior.invariants || [] };
  writeFileSync(featuresPath, JSON.stringify(body, null, 2) + "\\n");
  const add = spawnSync("git", ["add", featuresPath], { encoding: "utf8" });
  if (add.status !== 0) process.exit(1);
  const commit = spawnSync("git", ["commit", "-m", message], { encoding: "utf8" });
  if (commit.status !== 0) process.exit(1);
}

function markPassing(features, id) {
  const item = features.find((feature) => feature.id === id);
  item.passes = true;
}
`;

const startingFeatures = `${JSON.stringify(
  contract([feature("F1", false), feature("F2", false)]),
  null,
  2,
)}\n`;

try {
  {
    const dir = createRepo("happy", startingFeatures);
    const agentPath = writeAgent(
      dir,
      `${agentHelpers}
const round = process.env.LOOP_ROUND;
const features = loadFeatures();
if (round === "1") {
  markPassing(features, "F1");
  saveAndCommit(features, "pass F1");
} else if (round === "2") {
  markPassing(features, "F2");
  saveAndCommit(features, "pass F2");
}
`,
    );
    const result = runLoop(dir, agentPath);
    assert.equal(result.status, 0, result.stderr || result.stdout);
    assert.ok(result.stdout.includes("DONE:"), result.stdout);
    assert.equal(roundsExecuted(dir), 2);
  }

  {
    const dir = createRepo("boundary", startingFeatures);
    const agentPath = writeAgent(
      dir,
      `${agentHelpers}
const round = process.env.LOOP_ROUND;
const features = loadFeatures();
if (round === "2") {
  markPassing(features, "F1");
  saveAndCommit(features, "pass F1");
} else if (round === "3") {
  markPassing(features, "F2");
  saveAndCommit(features, "pass F2");
}
`,
    );
    const result = runLoop(dir, agentPath);
    assert.equal(result.status, 0, result.stderr || result.stdout);
    assert.ok(result.stdout.includes("DONE:"), result.stdout);
    assert.equal(roundsExecuted(dir), 3);
  }

  {
    const dir = createRepo("max-stuck", startingFeatures);
    const agentPath = writeAgent(dir, `${agentHelpers}\n`);
    const result = runLoop(dir, agentPath);
    assert.equal(result.status, 2, result.stderr || result.stdout);
    assert.ok(result.stdout.includes("STOPPED: max stuck"), result.stdout);
    assert.equal(roundsExecuted(dir), 2);
  }

  {
    const dir = createRepo("max-loops", startingFeatures);
    const agentPath = writeAgent(
      dir,
      `${agentHelpers}
const round = process.env.LOOP_ROUND;
const features = loadFeatures();
if (round === "2") {
  markPassing(features, "F1");
  saveAndCommit(features, "pass F1 only");
}
`,
    );
    const result = runLoop(dir, agentPath);
    assert.equal(result.status, 3, result.stderr || result.stdout);
    assert.ok(result.stdout.includes("STOPPED: max loops"), result.stdout);
    assert.equal(roundsExecuted(dir), 3);
  }

  {
    const dir = createRepo("malformed", "{ this is not valid json\n");
    const agentPath = writeAgent(dir, `${agentHelpers}\n`);
    const result = runLoop(dir, agentPath);
    assert.equal(result.status, 1, result.stderr || result.stdout);
    assert.ok(result.stdout.includes("ERROR:"), result.stdout);
    assert.equal(roundsExecuted(dir), 0);
  }

  {
    const dir = createRepo("invalid-max-loops", startingFeatures);
    const agentPath = writeAgent(dir, `${agentHelpers}\n`);
    const result = runLoop(dir, agentPath, { MAX_LOOPS: "abc" });
    assert.equal(result.status, 1, result.stderr || result.stdout);
    assert.ok(result.stdout.includes("ERROR:"), result.stdout);
    assert.equal(roundsExecuted(dir), 0);
  }

  {
    const dir = createRepo("invalid-max-stuck", startingFeatures);
    const agentPath = writeAgent(dir, `${agentHelpers}\n`);
    const result = runLoop(dir, agentPath, { MAX_STUCK: "0" });
    assert.equal(result.status, 1, result.stderr || result.stdout);
    assert.ok(result.stdout.includes("ERROR:"), result.stdout);
    assert.equal(roundsExecuted(dir), 0);
  }

  const evaluatorPath = join(tempRoot, "pass-eval.mjs");
  writeFileSync(
    evaluatorPath,
    `console.log(JSON.stringify({ verdict: "PASS", reason: "checked " + process.env.FEATURE_ID }));\n`,
  );

  {
    const dir = createRepo("eval-happy", startingFeatures);
    const agentPath = writeAgent(
      dir,
      `${agentHelpers}
import { writeFileSync as writeWork } from "node:fs";
const round = process.env.LOOP_ROUND;
writeWork("work-" + round + ".txt", "round " + round + "\\n");
const add = spawnSync("git", ["add", "work-" + round + ".txt"], { encoding: "utf8" });
if (add.status !== 0) process.exit(1);
const commit = spawnSync("git", ["commit", "-m", "work round " + round], { encoding: "utf8" });
if (commit.status !== 0) process.exit(1);
`,
    );
    const result = runLoop(dir, agentPath, {
      EVAL_CMD: `node ${JSON.stringify(evaluatorPath)}`,
    });
    assert.equal(result.status, 0, result.stderr || result.stdout);
    assert.ok(result.stdout.includes("DONE:"), result.stdout);
    const features = featuresOf(JSON.parse(readFileSync(join(dir, featuresRel), "utf8")));
    assert.equal(features[0].passes, true);
    assert.equal(features[1].passes, true);
    assert.equal(roundsExecuted(dir), 2);
    const log = git(dir, ["log", "--pretty=%s"]).stdout;
    assert.ok(log.includes("harness: mark F1 passing"), log);
    assert.ok(log.includes("harness: mark F2 passing"), log);
  }

  {
    const dir = createRepo("eval-generator-flips", startingFeatures);
    const agentPath = writeAgent(
      dir,
      `${agentHelpers}
const features = loadFeatures();
markPassing(features, "F1");
saveAndCommit(features, "generator flipped F1");
`,
    );
    const result = runLoop(dir, agentPath, {
      EVAL_CMD: `node ${JSON.stringify(evaluatorPath)}`,
    });
    assert.equal(result.status, 1, result.stderr || result.stdout);
    assert.ok(result.stdout.includes("ERROR: generator modified passes"), result.stdout);
    assert.equal(roundsExecuted(dir), 1);
  }

  {
    const dir = createRepo("eval-fail-progress", startingFeatures);
    const failEvalPath = join(tempRoot, "fail-eval.mjs");
    writeFileSync(
      failEvalPath,
      `console.log(JSON.stringify({ verdict: "FAIL", reason: "seeded bug" }));\n`,
    );
    const agentPath = writeAgent(
      dir,
      `${agentHelpers}
import { writeFileSync as writeWork } from "node:fs";
const round = process.env.LOOP_ROUND;
writeWork("work-" + round + ".txt", "round " + round + "\\n");
const add = spawnSync("git", ["add", "work-" + round + ".txt"], { encoding: "utf8" });
if (add.status !== 0) process.exit(1);
const commit = spawnSync("git", ["commit", "-m", "work round " + round], { encoding: "utf8" });
if (commit.status !== 0) process.exit(1);
`,
    );
    const result = runLoop(dir, agentPath, {
      EVAL_CMD: `node ${JSON.stringify(failEvalPath)}`,
    });
    assert.equal(result.status, 3, result.stderr || result.stdout);
    assert.ok(result.stdout.includes("FAIL: F1 - seeded bug"), result.stdout);
    const log = git(dir, ["log", "--pretty=%s"]).stdout;
    assert.ok(log.includes("harness: record eval fail F1"), log);
    const progress = readFileSync(join(dir, stateRel), "utf8");
    assert.ok(progress.includes("EVAL FAIL F1: seeded bug"), progress);
    const status = git(dir, ["status", "--porcelain"]).stdout.trim();
    assert.equal(status, "");
    const features = featuresOf(JSON.parse(readFileSync(join(dir, featuresRel), "utf8")));
    assert.equal(features[0].passes, false);
  }

  console.log("OK: all ralph-loop tests passed");
} finally {
  rmSync(tempRoot, { recursive: true, force: true });
}
