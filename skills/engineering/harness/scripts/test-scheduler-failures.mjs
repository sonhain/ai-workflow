import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { contract } from "./test-contract-helpers.mjs";

const scheduler = fileURLToPath(new URL("./scheduler.mjs", import.meta.url));
const feature = (id, files = [`out/${id}.txt`]) => ({ id, description: id, steps: ["node verify.mjs"], depends_on: [], files, passes: false });
function scenario(name, features, agentBody, verifyBody, expectedExit) {
  const root = mkdtempSync(join(tmpdir(), `scheduler-${name}-`));
  const git = (...args) => {
    const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
  };
  try {
    git("init"); git("config", "user.email", "harness@example.test"); git("config", "user.name", "Harness Test");
    mkdirSync(join(root, "docs", "specs"), { recursive: true });
    writeFileSync(join(root, ".gitignore"), ".worktrees/\n.harness/\n");
    writeFileSync(join(root, "docs", "specs", "demo.features.json"), JSON.stringify(contract(features)));
    writeFileSync(join(root, "docs", "specs", "demo.state.md"), "# State\n");
    writeFileSync(join(root, "verify.mjs"), verifyBody);
    writeFileSync(join(root, "fake-agent.mjs"), `import {spawnSync} from 'node:child_process'; import {mkdirSync,writeFileSync,readFileSync,existsSync} from 'node:fs';
      const id=process.env.FEATURE_ID; mkdirSync('out',{recursive:true}); ${agentBody}
      const result=spawnSync('git',['add','.'],{stdio:'inherit'}); if(result.status) process.exit(result.status);
      process.exit(spawnSync('git',['commit','-m','implement '+id],{stdio:'inherit'}).status);`);
    writeFileSync(join(root, "fake-eval.mjs"), `import {existsSync} from 'node:fs';
      const id=process.env.FEATURE_ID;
      console.log(JSON.stringify(existsSync('out/'+id+'.txt')
        ? {verdict:'PASS',reason:'fake evaluator passed'}
        : {verdict:'FAIL',reason:'missing output'}));`);
    git("add", "."); git("commit", "-m", "fixture");
    const result = spawnSync(process.execPath, [scheduler], {
      cwd: root, encoding: "utf8", timeout: 120000,
      env: { ...process.env, TARGET_DIR: root, TASK: "demo", HARNESS_WORKERS: "2", MAX_LOOPS: "8",
        HARNESS_FEATURE_MAX_FAILS: "2", HARNESS_FEATURE_MAX_LOOPS: "1",
        HARNESS_MERGE_VERIFY_CMD: "node verify.mjs", AGENT_CMD: "node fake-agent.mjs", EVAL_CMD: "node fake-eval.mjs" },
    });
    assert.equal(result.status, expectedExit, `${result.stdout}\n${result.stderr}`);
    const eventsPath = result.stdout.match(/^events: (.+)$/m)?.[1]?.trim();
    const integration = result.stdout.match(/^worktree: (.+)$/m)?.[1]?.trim();
    assert.ok(eventsPath && integration, result.stdout);
    const events = readFileSync(eventsPath, "utf8").split(/\r?\n/).filter(Boolean).map(JSON.parse);
    return { events, hasA: existsSync(join(integration, "out", "A.txt")), hasB: existsSync(join(integration, "out", "B.txt")) };
  } finally {
    // Inspect results before cleanup through returned content only.
    rmSync(root, { recursive: true, force: true });
  }
}

const overlap = scenario("overlap", [feature("A", ["out/shared.txt"]), feature("B", ["out/shared.txt"])],
  "writeFileSync('out/'+id+'.txt',id);", "process.exit(0)", 0);
assert.ok(overlap.events.findIndex((x) => x.type === "worker_start" && x.feature === "B") >
  overlap.events.findIndex((x) => x.type === "merge_end" && x.feature === "A"));

const parked = scenario("park", [feature("A"), feature("B")],
  "if(id==='A') process.exit(1); writeFileSync('out/'+id+'.txt',id);", "process.exit(0)", 2);
assert.ok(parked.events.some((x) => x.type === "parked" && x.feature === "A"));
assert.ok(parked.events.some((x) => x.type === "merge_end" && x.feature === "B" && x.ok));

const rollback = scenario("rollback", [feature("A"), feature("B")],
  "writeFileSync('out/'+id+'.txt',id);", "import {existsSync} from 'node:fs'; process.exit(existsSync('out/B.txt')?1:0)", 2);
assert.ok(rollback.events.some((x) => x.type === "merge_end" && x.feature === "B" && !x.ok));
assert.ok(rollback.events.some((x) => x.type === "parked" && x.feature === "B"));
assert.equal(rollback.hasA, true);
assert.equal(rollback.hasB, false);

const conflict = scenario("conflict", [feature("A"), feature("B")],
  "if(id==='B') await new Promise(r=>setTimeout(r,1500)); writeFileSync('shared.txt',id); writeFileSync('out/'+id+'.txt',id);",
  "process.exit(0)", 0);
assert.ok(conflict.events.some((x) => x.type === "merge_end" && x.feature === "B" && !x.ok));
assert.ok(conflict.events.some((x) => x.type === "merge_end" && x.feature === "B" && x.ok));
console.log("scheduler failures: OK");
