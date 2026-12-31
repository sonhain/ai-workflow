import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { contract } from "./test-contract-helpers.mjs";

const scheduler = fileURLToPath(new URL("./scheduler.mjs", import.meta.url));
const root = mkdtempSync(join(tmpdir(), "scheduler-heartbeat-"));

function git(...args) {
  const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
}

try {
  git("init");
  git("config", "user.email", "harness@example.test");
  git("config", "user.name", "Harness Test");
  mkdirSync(join(root, "docs", "specs"), { recursive: true });
  writeFileSync(join(root, ".gitignore"), ".worktrees/\n.harness/\n");
  writeFileSync(join(root, "docs", "specs", "demo.features.json"), JSON.stringify(contract([
    { id: "A", description: "A", steps: ["node --version"], depends_on: [], files: ["out/A.txt"], passes: false },
  ]), null, 2));
  writeFileSync(join(root, "docs", "specs", "demo.state.md"), "# State\n");
  writeFileSync(join(root, "verify.mjs"), "process.exit(0)");
  writeFileSync(join(root, "fake-agent.mjs"), `import { mkdirSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
await new Promise((r) => setTimeout(r, 2500));
mkdirSync("out", { recursive: true });
writeFileSync("out/A.txt", "A");
spawnSync("git", ["add", "out"], { stdio: "inherit" });
process.exit(spawnSync("git", ["commit", "-m", "A"], { stdio: "inherit" }).status);
`);
  writeFileSync(join(root, "fake-eval.mjs"), `import { existsSync } from "node:fs";
if (existsSync("out/A.txt")) console.log(JSON.stringify({ verdict: "PASS", reason: "ok" }));
else console.log(JSON.stringify({ verdict: "FAIL", reason: "missing" }));
`);
  git("add", ".");
  git("commit", "-m", "fixture");

  const result = spawnSync(process.execPath, [scheduler], {
    cwd: root,
    encoding: "utf8",
    timeout: 120000,
    env: {
      ...process.env,
      TARGET_DIR: root,
      TASK: "demo",
      HARNESS_WORKERS: "1",
      MAX_LOOPS: "2",
      HARNESS_FEATURE_MAX_LOOPS: "1",
      HARNESS_HEARTBEAT_SEC: "1",
      HARNESS_MERGE_VERIFY_CMD: "node verify.mjs",
      AGENT_CMD: "node fake-agent.mjs",
      EVAL_CMD: "node fake-eval.mjs",
    },
  });
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  assert.match(result.stdout, /· feature_state ·|· worker_start/);
  const eventsPath = result.stdout.match(/^events: (.+)$/m)?.[1]?.trim();
  assert.ok(eventsPath);
  const events = readFileSync(eventsPath, "utf8").split(/\r?\n/).filter(Boolean).map(JSON.parse);
  assert.ok(events.some((event) => event.type === "heartbeat"), "expected heartbeat events with HARNESS_HEARTBEAT_SEC=1");
  assert.ok(events.some((event) => event.type === "feature_state"));
  assert.ok(events.some((event) => event.type === "merge_end" && event.ok));
  console.log("scheduler heartbeat: OK");
} finally {
  rmSync(root, { recursive: true, force: true });
}
