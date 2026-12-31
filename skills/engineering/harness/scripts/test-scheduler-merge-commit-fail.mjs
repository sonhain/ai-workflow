import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { contract, featuresOf } from "./test-contract-helpers.mjs";

const scheduler = fileURLToPath(new URL("./scheduler.mjs", import.meta.url));
const root = mkdtempSync(join(tmpdir(), "scheduler-merge-commit-fail-"));

function git(...args) {
  const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  assert.equal(result.status, 0, `${args.join(" ")}\n${result.stderr}`);
  return result.stdout.trim();
}

try {
  git("init");
  git("config", "user.email", "harness@example.test");
  git("config", "user.name", "Harness Test");
  mkdirSync(join(root, "docs", "specs"), { recursive: true });
  mkdirSync(join(root, ".git", "hooks"), { recursive: true });
  writeFileSync(join(root, ".gitignore"), ".worktrees/\n.harness/\n");
  writeFileSync(join(root, "docs", "specs", "demo.features.json"), JSON.stringify(contract([
    {
      id: "A",
      description: "A",
      steps: ["node verify.mjs"],
      depends_on: [],
      files: ["out/A.txt"],
      passes: false,
    },
  ]), null, 2));
  writeFileSync(join(root, "docs", "specs", "demo.state.md"), "# State\n");
  writeFileSync(join(root, "verify.mjs"), "process.exit(0)");
  writeFileSync(join(root, "fake-agent.mjs"), `import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
const id = process.env.FEATURE_ID;
mkdirSync("out", { recursive: true });
writeFileSync("out/" + id + ".txt", id);
spawnSync("git", ["add", "out"], { stdio: "inherit" });
process.exit(spawnSync("git", ["commit", "-m", "implement " + id], { stdio: "inherit" }).status);
`);
  writeFileSync(join(root, "fake-eval.mjs"), `import { existsSync } from "node:fs";
const id = process.env.FEATURE_ID;
console.log(JSON.stringify(existsSync("out/" + id + ".txt")
  ? { verdict: "PASS", reason: "ok" }
  : { verdict: "FAIL", reason: "missing" }));
`);
  // Fail only the final merge commit; allow start/fail/park status commits.
  const hook = join(root, ".git", "hooks", "commit-msg");
  writeFileSync(hook, `#!/bin/sh
msg=$(cat "$1")
case "$msg" in
  "harness: merge "*|"harness: await "*) exit 1 ;;
esac
exit 0
`);
  chmodSync(hook, 0o755);
  git("add", ".");
  git("commit", "-m", "fixture");

  const env = {
    ...process.env,
    TARGET_DIR: root,
    TASK: "demo",
    HARNESS_WORKERS: "1",
    MAX_LOOPS: "2",
    HARNESS_FEATURE_MAX_LOOPS: "1",
    HARNESS_FEATURE_MAX_FAILS: "1",
    HARNESS_HEARTBEAT_SEC: "3600",
    HARNESS_MERGE_VERIFY_CMD: "node verify.mjs",
    AGENT_CMD: "node fake-agent.mjs",
    EVAL_CMD: "node fake-eval.mjs",
  };

  const first = spawnSync(process.execPath, [scheduler], {
    cwd: root,
    encoding: "utf8",
    timeout: 120000,
    env,
  });
  assert.notEqual(first.status, 0, `merge commit failure must not exit 0\n${first.stdout}\n${first.stderr}`);
  const integration = first.stdout.match(/^worktree: (.+)$/m)?.[1]?.trim();
  const branch = first.stdout.match(/^branch: (.+)$/m)?.[1]?.trim();
  assert.ok(integration && branch, first.stdout);

  const featuresAfter = featuresOf(JSON.parse(readFileSync(join(integration, "docs", "specs", "demo.features.json"), "utf8")));
  assert.equal(featuresAfter.find((f) => f.id === "A").passes, false, "passes must stay false after failed merge commit");
  assert.equal(
    spawnSync("git", ["rev-parse", "-q", "--verify", "MERGE_HEAD"], { cwd: integration }).status,
    1,
    "MERGE_HEAD must not remain after failed merge commit",
  );
  const log = spawnSync("git", ["log", "--pretty=%s"], { cwd: integration, encoding: "utf8" }).stdout;
  assert.ok(!/^harness: merge A$/m.test(log), `must not complete merge commit\n${log}`);

  rmSync(hook, { force: true });

  const resumed = spawnSync(process.execPath, [scheduler], {
    cwd: root,
    encoding: "utf8",
    timeout: 120000,
    env: { ...env, HARNESS_RESUME_FROM: branch, HARNESS_FEATURE_MAX_FAILS: "2" },
  });
  assert.equal(resumed.status, 0, `${resumed.stdout}\n${resumed.stderr}`);
  const secondIntegration = resumed.stdout.match(/^worktree: (.+)$/m)?.[1]?.trim();
  assert.ok(secondIntegration);
  const resumedFeatures = featuresOf(JSON.parse(
    readFileSync(join(secondIntegration, "docs", "specs", "demo.features.json"), "utf8"),
  ));
  assert.equal(resumedFeatures.find((f) => f.id === "A").passes, true);
  assert.ok(existsSync(join(secondIntegration, "out", "A.txt")));
  console.log("scheduler merge commit fail: OK");
} finally {
  rmSync(root, { recursive: true, force: true });
}
