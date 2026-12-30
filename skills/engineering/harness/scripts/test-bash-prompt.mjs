import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const loopPath = join(dirname(fileURLToPath(import.meta.url)), "ralph-loop.mjs");
const tempRoot = mkdtempSync(join(tmpdir(), "harness-bash-"));
const TASK = "demo";
const featuresRel = join("docs", "specs", `${TASK}.features.json`);
const stateRel = join("docs", "specs", `${TASK}.state.md`);

function git(cwd, args) {
  const result = spawnSync("git", args, { cwd, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return result;
}

try {
  const dir = join(tempRoot, "repo");
  mkdirSync(join(dir, "docs", "specs"), { recursive: true });
  git(dir, ["init"]);
  git(dir, ["config", "user.name", "Bash Prompt Test"]);
  git(dir, ["config", "user.email", "bash-prompt@example.com"]);
  git(dir, ["config", "commit.gpgsign", "false"]);
  writeFileSync(
    join(dir, featuresRel),
    `${JSON.stringify([{ id: "F1", description: "Feature F1", steps: ["Verify F1"], passes: false }], null, 2)}\n`,
  );
  writeFileSync(join(dir, stateRel), "# State\n");
  git(dir, ["add", featuresRel, stateRel]);
  git(dir, ["commit", "-m", "initial"]);

  const marker = join(dir, "prompt-ok.txt");
  const agentCmd = [
    'test -n "$HARNESS_PROMPT"',
    'test -f "$HARNESS_PROMPT_FILE"',
    'test -d "$HARNESS_SKILL_DIR"',
    'printf "%s" "$(printf bash-expansion-ok)" > prompt-ok.txt',
    'printf "%s\\n" "$HARNESS_PROMPT" >> prompt-ok.txt',
    "git add prompt-ok.txt",
    'git commit -m "record prompt"',
  ].join(" && ");

  const result = spawnSync(process.execPath, [loopPath], {
    encoding: "utf8",
    cwd: dir,
    env: {
      ...process.env,
      AGENT_CMD: agentCmd,
      TARGET_DIR: dir,
      TASK,
      MAX_LOOPS: "1",
      MAX_STUCK: "1",
    },
  });

  assert.equal(result.status, 3, result.stderr || result.stdout);
  const recorded = readFileSync(marker, "utf8");
  assert.ok(recorded.includes("bash-expansion-ok"), recorded);
  assert.ok(recorded.includes("generator"), recorded);
  console.log("OK: bash prompt expansion tests passed");
} finally {
  rmSync(tempRoot, { recursive: true, force: true });
}
