import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { contract } from "./test-contract-helpers.mjs";

const root = mkdtempSync(join(tmpdir(), "parallel-harness-"));
const scheduler = fileURLToPath(new URL("./scheduler.mjs", import.meta.url));
function git(...args) {
  const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
}
function feature(id, depends_on = [], files = [`out/${id}.txt`]) {
  return { id, description: id, steps: ["node verify.mjs"], depends_on, files, passes: false };
}
function fixture(features, verifyCode = "process.exit(0)") {
  mkdirSync(join(root, "docs", "specs"), { recursive: true });
  writeFileSync(join(root, ".gitignore"), ".worktrees/\n.harness/\n");
  writeFileSync(join(root, "docs", "specs", "demo.features.json"), JSON.stringify(contract(features), null, 2));
  writeFileSync(join(root, "docs", "specs", "demo.state.md"), "# State\n");
  writeFileSync(join(root, "verify.mjs"), verifyCode);
  writeFileSync(join(root, "fake-agent.mjs"), `import {spawnSync} from 'node:child_process'; import {mkdirSync,writeFileSync} from 'node:fs';
    const id=process.env.FEATURE_ID; await new Promise(r=>setTimeout(r,700)); mkdirSync('out',{recursive:true});
    writeFileSync('out/'+id+'.txt',id); spawnSync('git',['add','out'],{stdio:'inherit'});
    const result=spawnSync('git',['commit','-m','implement '+id],{stdio:'inherit'}); process.exit(result.status);`);
  writeFileSync(join(root, "fake-eval.mjs"), `import {existsSync} from 'node:fs';
    const id=process.env.FEATURE_ID;
    console.log(JSON.stringify(existsSync('out/'+id+'.txt')
      ? {verdict:'PASS',reason:'fake evaluator passed'}
      : {verdict:'FAIL',reason:'missing output'}));`);
  git("add", "."); git("commit", "-m", "fixture");
}
function run() {
  return spawnSync(process.execPath, [scheduler], {
    cwd: root, encoding: "utf8", timeout: 120000,
    env: {
      ...process.env, TARGET_DIR: root, TASK: "demo", HARNESS_WORKERS: "2", MAX_LOOPS: "8",
      HARNESS_FEATURE_MAX_FAILS: "2", HARNESS_FEATURE_MAX_LOOPS: "1",
      HARNESS_MERGE_VERIFY_CMD: "node verify.mjs", AGENT_CMD: "node fake-agent.mjs",
      EVAL_CMD: "node fake-eval.mjs",
    },
  });
}
try {
  git("init"); git("config", "user.email", "harness@example.test"); git("config", "user.name", "Harness Test");
  fixture([feature("A"), feature("B"), feature("C", ["A", "B"])]);
  const result = run();
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  const eventsPath = result.stdout.match(/^events: (.+)$/m)?.[1]?.trim();
  assert.ok(eventsPath, result.stdout);
  const events = readFileSync(eventsPath, "utf8").split(/\r?\n/).filter(Boolean).map(JSON.parse);
  const started = (id) => events.findIndex((event) => event.type === "worker_start" && event.feature === id);
  const ended = (id) => events.findIndex((event) => event.type === "worker_end" && event.feature === id);
  const merged = (id) => events.findIndex((event) => event.type === "merge_end" && event.feature === id && event.ok);
  assert.ok(started("A") < ended("B") && started("B") < ended("A"), "A and B should overlap");
  assert.ok(started("C") > merged("A") && started("C") > merged("B"), "C waits for merged dependencies");
  console.log("scheduler: OK");
} finally {
  rmSync(root, { recursive: true, force: true });
}
