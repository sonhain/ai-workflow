import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const scheduler = fileURLToPath(new URL("./scheduler.mjs", import.meta.url));
const root = mkdtempSync(join(tmpdir(), "invariant-merge-"));

function git(...args) {
  const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
}

try {
  git("init");
  git("config", "user.email", "harness@example.test");
  git("config", "user.name", "Harness Test");
  mkdirSync(join(root, "docs", "specs"), { recursive: true });
  mkdirSync(join(root, "invariants"), { recursive: true });
  writeFileSync(join(root, ".gitignore"), ".worktrees/\n.harness/\n");

  // DeepSWE-style: each feature's own test passes; shared constraint fails.
  writeFileSync(join(root, "docs", "specs", "demo.features.json"), JSON.stringify({
    features: [
      {
        id: "F1",
        description: "per-call timeoutMs=5000",
        steps: ["node --version"],
        depends_on: [],
        files: ["src/timeout.mjs", "test/timeout.test.mjs"],
        passes: false,
      },
      {
        id: "F2",
        description: "retry 3x with 2000ms wait",
        steps: ["node --version"],
        depends_on: ["F1"],
        files: ["src/retry.mjs", "test/retry.test.mjs"],
        passes: false,
      },
    ],
    invariants: [
      {
        id: "retry-within-timeout",
        description: "total call time incl. retries <= timeoutMs",
        features: ["F1", "F2"],
        test: "node invariants/retry-within-timeout.mjs",
      },
    ],
  }, null, 2));
  writeFileSync(join(root, "docs", "specs", "demo.state.md"), "# State\n");
  writeFileSync(join(root, "verify.mjs"), "process.exit(0)");
  writeFileSync(join(root, "invariants", "retry-within-timeout.mjs"), `import { readFileSync, existsSync } from "node:fs";
if (!existsSync("src/timeout.mjs") || !existsSync("src/retry.mjs")) process.exit(1);
const timeout = Number(readFileSync("src/timeout.mjs", "utf8").match(/timeoutMs\\s*=\\s*(\\d+)/)?.[1]);
const retries = Number(readFileSync("src/retry.mjs", "utf8").match(/retries\\s*=\\s*(\\d+)/)?.[1]);
const waitMs = Number(readFileSync("src/retry.mjs", "utf8").match(/waitMs\\s*=\\s*(\\d+)/)?.[1]);
const total = retries * waitMs;
if (!(timeout > 0) || !(retries > 0) || !(waitMs > 0)) process.exit(1);
if (total > timeout) {
  console.error("invariant retry-within-timeout: total", total, "> timeoutMs", timeout);
  process.exit(1);
}
`);
  writeFileSync(join(root, "fake-agent.mjs"), `import { mkdirSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
const id = process.env.FEATURE_ID;
mkdirSync("src", { recursive: true });
mkdirSync("test", { recursive: true });
if (id === "F1") {
  writeFileSync("src/timeout.mjs", "export const timeoutMs = 5000;\\n");
  writeFileSync("test/timeout.test.mjs", "import assert from 'node:assert/strict';\\nimport { timeoutMs } from '../src/timeout.mjs';\\nassert.equal(timeoutMs, 5000);\\n");
  spawnSync("node", ["test/timeout.test.mjs"], { stdio: "inherit" });
} else if (id === "F2") {
  writeFileSync("src/retry.mjs", "export const retries = 3;\\nexport const waitMs = 2000;\\n");
  writeFileSync("test/retry.test.mjs", "import assert from 'node:assert/strict';\\nimport { retries, waitMs } from '../src/retry.mjs';\\nassert.equal(retries, 3);\\nassert.equal(waitMs, 2000);\\n");
  spawnSync("node", ["test/retry.test.mjs"], { stdio: "inherit" });
}
spawnSync("git", ["add", "src", "test"], { stdio: "inherit" });
process.exit(spawnSync("git", ["commit", "-m", "implement " + id], { stdio: "inherit" }).status);
`);
  writeFileSync(join(root, "fake-eval.mjs"), `import { existsSync } from "node:fs";
const id = process.env.FEATURE_ID;
const ok = id === "F1" ? existsSync("src/timeout.mjs") : existsSync("src/retry.mjs");
console.log(JSON.stringify(ok ? { verdict: "PASS", reason: "own test ok" } : { verdict: "FAIL", reason: "missing" }));
`);
  git("add", ".");
  git("commit", "-m", "fixture");

  // Prove each feature's own test passes in isolation.
  mkdirSync(join(root, "src"), { recursive: true });
  mkdirSync(join(root, "test"), { recursive: true });
  writeFileSync(join(root, "src", "timeout.mjs"), "export const timeoutMs = 5000;\n");
  writeFileSync(join(root, "test", "timeout.test.mjs"),
    "import assert from 'node:assert/strict';\nimport { timeoutMs } from '../src/timeout.mjs';\nassert.equal(timeoutMs, 5000);\n");
  assert.equal(spawnSync(process.execPath, [join(root, "test", "timeout.test.mjs")], { cwd: root }).status, 0);
  writeFileSync(join(root, "src", "retry.mjs"), "export const retries = 3;\nexport const waitMs = 2000;\n");
  writeFileSync(join(root, "test", "retry.test.mjs"),
    "import assert from 'node:assert/strict';\nimport { retries, waitMs } from '../src/retry.mjs';\nassert.equal(retries, 3);\nassert.equal(waitMs, 2000);\n");
  assert.equal(spawnSync(process.execPath, [join(root, "test", "retry.test.mjs")], { cwd: root }).status, 0);
  // Clean isolated proof files so the agent starts from the fixture commit.
  rmSync(join(root, "src"), { recursive: true, force: true });
  rmSync(join(root, "test"), { recursive: true, force: true });

  const result = spawnSync(process.execPath, [scheduler], {
    cwd: root,
    encoding: "utf8",
    timeout: 120000,
    env: {
      ...process.env,
      TARGET_DIR: root,
      TASK: "demo",
      HARNESS_WORKERS: "1",
      MAX_LOOPS: "6",
      HARNESS_FEATURE_MAX_LOOPS: "2",
      HARNESS_FEATURE_MAX_FAILS: "1",
      HARNESS_HEARTBEAT_SEC: "3600",
      HARNESS_EVALUATE_FIRST: "0",
      HARNESS_MERGE_VERIFY_CMD: "node verify.mjs",
      AGENT_CMD: "node fake-agent.mjs",
      EVAL_CMD: "node fake-eval.mjs",
    },
  });
  assert.equal(result.status, 2, `${result.stdout}\n${result.stderr}`);
  assert.match(result.stdout + result.stderr, /invariant retry-within-timeout/);
  assert.match(result.stdout, /parked: F2/);

  const integration = result.stdout.match(/^worktree: (.+)$/m)?.[1]?.trim();
  assert.ok(integration, result.stdout);
  assert.ok(existsSync(join(integration, "src", "timeout.mjs")), "F1 must remain on integration");
  assert.equal(existsSync(join(integration, "src", "retry.mjs")), false, "F2 must be rolled back");
  const status = JSON.parse(readFileSync(join(integration, ".harness", "status.json"), "utf8"));
  assert.equal(status.features.F1.state, "merged");
  assert.equal(status.features.F2.state, "parked");
  const eventsPath = result.stdout.match(/^events: (.+)$/m)?.[1]?.trim();
  const events = readFileSync(eventsPath, "utf8").split(/\r?\n/).filter(Boolean).map(JSON.parse);
  assert.ok(events.some((e) => e.type === "invariant_end" && e.invariant === "retry-within-timeout" && e.ok === false));
  console.log("invariant merge rollback: OK");
} finally {
  rmSync(root, { recursive: true, force: true });
}
