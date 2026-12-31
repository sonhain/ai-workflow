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
import { featuresOf } from "./test-contract-helpers.mjs";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const loopPath = join(scriptDir, "ralph-loop.mjs");
const evaluatePath = join(scriptDir, "evaluate-feature.mjs");
const tempRoot = mkdtempSync(join(tmpdir(), "harness-timeout-"));
const TASK = "demo";
const featuresRel = join("docs", "specs", `${TASK}.features.json`);
const stateRel = join("docs", "specs", `${TASK}.state.md`);
const logRel = join("docs", "specs", `${TASK}.harness-log.jsonl`);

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
  git(dir, ["config", "user.name", "Timeout Test"]);
  git(dir, ["config", "user.email", "timeout-test@example.com"]);
  git(dir, ["config", "commit.gpgsign", "false"]);
  writeFileSync(
    join(dir, featuresRel),
    `${JSON.stringify([feature("F1", false)], null, 2)}\n`,
  );
  writeFileSync(join(dir, stateRel), "# State: demo\n");
  writeFileSync(join(dir, "tracked.txt"), "original\n");
  git(dir, ["add", featuresRel, stateRel, "tracked.txt"]);
  git(dir, ["commit", "-m", "initial"]);
  return dir;
}

function runLoop(dir, extraEnv) {
  return spawnSync(process.execPath, [loopPath], {
    encoding: "utf8",
    env: {
      ...process.env,
      MAX_LOOPS: "3",
      MAX_STUCK: "2",
      TARGET_DIR: dir,
      TASK,
      ...extraEnv,
    },
  });
}

try {
  {
    const dir = createRepo("invalid-timeout");
    const agentPath = join(dir, "agent.mjs");
    writeFileSync(agentPath, "process.exit(0);\n");
    const result = runLoop(dir, {
      AGENT_CMD: `node ${JSON.stringify(agentPath)}`,
      ROUND_TIMEOUT_SEC: "0",
    });
    assert.equal(result.status, 1, result.stderr || result.stdout);
    assert.ok(result.stdout.includes("ERROR: ROUND_TIMEOUT_SEC must be a positive integer"), result.stdout);
  }

  {
    const dir = createRepo("agent-timeout");
    const agentPath = join(tempRoot, "sleep-agent.mjs");
    writeFileSync(
      agentPath,
      `import { writeFileSync } from "node:fs";
writeFileSync("tracked.txt", "dirty\\n");
writeFileSync("untracked.txt", "leftover\\n");
await new Promise((resolve) => setTimeout(resolve, 8000));
`,
    );
    const started = Date.now();
    const result = runLoop(dir, {
      AGENT_CMD: `node ${JSON.stringify(agentPath)}`,
      ROUND_TIMEOUT_SEC: "1",
      MAX_STUCK: "1",
      MAX_LOOPS: "2",
    });
    const elapsed = Date.now() - started;
    assert.equal(result.status, 2, result.stderr || result.stdout);
    assert.ok(result.stdout.includes("TIMEOUT: agent timed out after 1s"), result.stdout);
    assert.ok(elapsed < 7000, `timeout took too long: ${elapsed}ms`);
    assert.equal(readFileSync(join(dir, "tracked.txt"), "utf8"), "original\n");
    assert.equal(existsSync(join(dir, "untracked.txt")), false);
    const records = readFileSync(join(dir, logRel), "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    assert.equal(records[0].phase, "agent");
    assert.equal(records[0].timedOut, true);
    assert.ok(result.stdout.includes("=== harness summary ==="), result.stdout);
    assert.ok(result.stdout.includes("timeouts: 1"), result.stdout);
  }

  {
    const dir = createRepo("eval-timeout");
    const agentPath = join(tempRoot, "commit-agent.mjs");
    writeFileSync(
      agentPath,
      `import { writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
writeFileSync("work.txt", "ok\\n");
spawnSync("git", ["add", "work.txt"]);
spawnSync("git", ["commit", "-m", "work"]);
`,
    );
    const evalPath = join(tempRoot, "sleep-eval.mjs");
    writeFileSync(
      evalPath,
      `await new Promise((resolve) => setTimeout(resolve, 8000));
console.log(JSON.stringify({ verdict: "PASS", reason: "should not finish" }));
`,
    );
    const result = spawnSync(process.execPath, [evaluatePath], {
      encoding: "utf8",
      env: {
        ...process.env,
        FEATURE_ID: "F1",
        EVAL_CMD: `node ${JSON.stringify(evalPath)}`,
        EVAL_TIMEOUT_SEC: "1",
        TARGET_DIR: dir,
        TASK,
        LOOP_ROUND: "1",
      },
    });
    assert.equal(result.status, 2, result.stderr || result.stdout);
    assert.ok(result.stdout.includes("FAIL: F1 - evaluator timed out after 1s"), result.stdout);
    const features = featuresOf(JSON.parse(readFileSync(join(dir, featuresRel), "utf8")));
    assert.equal(features[0].passes, false);
    const state = readFileSync(join(dir, stateRel), "utf8");
    assert.ok(state.includes("EVAL TIMEOUT F1"), state);
    const records = readFileSync(join(dir, logRel), "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    assert.equal(records[0].phase, "eval");
    assert.equal(records[0].timedOut, true);
    assert.equal(records[0].verdict, "FAIL");
  }

  {
    const dir = createRepo("time-budget");
    const agentPath = join(tempRoot, "slow-noop.mjs");
    writeFileSync(
      agentPath,
      `await new Promise((resolve) => setTimeout(resolve, 400));
`,
    );
    const result = runLoop(dir, {
      AGENT_CMD: `node ${JSON.stringify(agentPath)}`,
      MAX_LOOPS: "20",
      MAX_STUCK: "20",
      ROUND_TIMEOUT_SEC: "5",
      MAX_TOTAL_SEC: "1",
    });
    assert.equal(result.status, 4, result.stderr || result.stdout);
    assert.ok(result.stdout.includes("STOPPED: time budget"), result.stdout);
  }

  {
    const dir = createRepo("log-and-usage");
    const agentPath = join(tempRoot, "usage-agent.mjs");
    writeFileSync(
      agentPath,
      `import { writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
writeFileSync("work.txt", "ok\\n");
spawnSync("git", ["add", "work.txt"]);
spawnSync("git", ["commit", "-m", "work"]);
console.log(JSON.stringify({ usage: { input_tokens: 11, output_tokens: 7 }, total_cost_usd: 0.02 }));
`,
    );
    const evalPath = join(tempRoot, "pass-eval.mjs");
    writeFileSync(
      evalPath,
      `console.log(JSON.stringify({ verdict: "PASS", reason: "ok" }));\n`,
    );
    const result = runLoop(dir, {
      AGENT_CMD: `node ${JSON.stringify(agentPath)}`,
      EVAL_CMD: `node ${JSON.stringify(evalPath)}`,
      MAX_LOOPS: "2",
    });
    assert.equal(result.status, 0, result.stderr || result.stdout);
    const records = readFileSync(join(dir, logRel), "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    assert.ok(records.some((record) => record.phase === "agent"), JSON.stringify(records));
    assert.ok(records.some((record) => record.phase === "eval" && record.verdict === "PASS"), JSON.stringify(records));
    const agentRecord = records.find((record) => record.phase === "agent");
    assert.equal(agentRecord.tokens.input, 11);
    assert.equal(agentRecord.tokens.output, 7);
    assert.equal(agentRecord.costUsd, 0.02);
    const committed = git(dir, ["log", "--pretty=%s"]).stdout;
    assert.ok(committed.includes("harness: record agent round"), committed);
    assert.ok(result.stdout.includes("=== harness summary ==="), result.stdout);
    assert.ok(result.stdout.includes("PASS: 1"), result.stdout);
    assert.ok(result.stdout.includes(join(dir, logRel)) || result.stdout.includes(logRel), result.stdout);
    const status = git(dir, ["status", "--porcelain"]).stdout.trim();
    assert.equal(status, "");
  }

  console.log("OK: all timeout and log tests passed");
} finally {
  rmSync(tempRoot, { recursive: true, force: true });
}
