import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { contract, featuresOf } from "./test-contract-helpers.mjs";

const loopPath = join(dirname(fileURLToPath(import.meta.url)), "ralph-loop.mjs");
const root = mkdtempSync(join(tmpdir(), "evaluate-first-"));
const TASK = "demo";

function git(...args) {
  const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
}

try {
  git("init");
  git("config", "user.email", "harness@example.test");
  git("config", "user.name", "Harness Test");
  mkdirSync(join(root, "docs", "specs"), { recursive: true });
  writeFileSync(join(root, "docs", "specs", `${TASK}.features.json`), JSON.stringify(contract([
    {
      id: "F1",
      description: "already implemented",
      steps: ["node --version"],
      depends_on: [],
      files: ["out/F1.txt"],
      passes: false,
    },
  ]), null, 2));
  writeFileSync(join(root, "docs", "specs", `${TASK}.state.md`), "# State\n");
  mkdirSync(join(root, "out"), { recursive: true });
  writeFileSync(join(root, "out", "F1.txt"), "ready");
  writeFileSync(join(root, "fake-agent.mjs"), `import { appendFileSync } from "node:fs";
appendFileSync("agent-ran.log", "ran\\n");
process.exit(1);
`);
  writeFileSync(join(root, "fake-eval.mjs"), `import { existsSync } from "node:fs";
if (existsSync("out/F1.txt")) {
  console.log(JSON.stringify({ verdict: "PASS", reason: "tiers already green" }));
} else {
  console.log(JSON.stringify({ verdict: "FAIL", reason: "missing" }));
}
`);
  git("add", ".");
  git("commit", "-m", "fixture with existing code");

  const result = spawnSync(process.execPath, [loopPath], {
    cwd: root,
    encoding: "utf8",
    env: {
      ...process.env,
      TARGET_DIR: root,
      TASK,
      FEATURE_ID: "F1",
      MAX_LOOPS: "3",
      AGENT_CMD: "node fake-agent.mjs",
      EVAL_CMD: "node fake-eval.mjs",
      HARNESS_EVALUATE_FIRST: "1",
    },
  });
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  assert.match(result.stdout, /evaluate-first|DONE:/);
  assert.equal(existsSync(join(root, "agent-ran.log")), false, "generator must be skipped");
  const features = featuresOf(JSON.parse(readFileSync(join(root, "docs", "specs", `${TASK}.features.json`), "utf8")));
  assert.equal(features[0].passes, true);
  console.log("evaluate-first: OK");
} finally {
  rmSync(root, { recursive: true, force: true });
}
