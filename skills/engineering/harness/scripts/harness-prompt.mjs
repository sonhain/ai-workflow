import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const scriptDir = dirname(fileURLToPath(import.meta.url));

function gitToplevel(cwd) {
  const result = spawnSync("git", ["rev-parse", "--show-toplevel"], {
    cwd,
    encoding: "utf8",
  });
  if (result.status !== 0) {
    return null;
  }
  return result.stdout.trim();
}

function gitMainRoot(cwd) {
  const common = spawnSync("git", ["rev-parse", "--git-common-dir"], {
    cwd,
    encoding: "utf8",
  });
  if (common.status !== 0) {
    return gitToplevel(cwd);
  }
  let gitCommon = common.stdout.trim();
  if (!gitCommon.startsWith("/") && !/^[A-Za-z]:[\\/]/.test(gitCommon)) {
    gitCommon = resolve(cwd, gitCommon);
  }
  return resolve(gitCommon, "..");
}

export function resolveSkillDir(targetDir = process.cwd()) {
  if (process.env.HARNESS_SKILL_DIR) {
    const configured = resolve(process.env.HARNESS_SKILL_DIR);
    if (existsSync(join(configured, "prompts", "generator.md"))) {
      return configured;
    }
  }

  const siblingSkill = resolve(scriptDir, "..");
  if (existsSync(join(siblingSkill, "prompts", "generator.md"))) {
    return siblingSkill;
  }

  const mainRoot = gitMainRoot(targetDir) ?? targetDir;
  const candidates = [
    join(mainRoot, ".agents", "skills", "harness"),
    join(mainRoot, ".cursor", "skills", "harness"),
    join(mainRoot, ".claude", "skills", "harness"),
    join(mainRoot, "skills", "engineering", "harness"),
  ];
  for (const candidate of candidates) {
    if (existsSync(join(candidate, "prompts", "generator.md"))) {
      return resolve(candidate);
    }
  }
  return siblingSkill;
}

export function promptFileFor(role, skillDir = resolveSkillDir()) {
  if (role === "generator") {
    return join(skillDir, "prompts", "generator.md");
  }
  if (process.env.HARNESS_UI === "1") {
    return join(skillDir, "prompts", "evaluator-ui.md");
  }
  return join(skillDir, "prompts", "evaluator.md");
}

export function renderPrompt(text, { task, featureId } = {}) {
  let rendered = text;
  if (task) {
    rendered = rendered.replaceAll("<task>", task);
  }
  if (featureId) {
    rendered = rendered.replaceAll("<feature>", featureId);
  }
  return rendered;
}

export function loadPromptEnv(role, { task, featureId, targetDir } = {}) {
  const skillDir = resolveSkillDir(targetDir);
  const file = promptFileFor(role, skillDir);
  if (!existsSync(file)) {
    const error = new Error(`missing prompt file: ${file}`);
    error.code = "PROMPT_MISSING";
    throw error;
  }
  const text = readFileSync(file, "utf8");
  return {
    HARNESS_SKILL_DIR: skillDir,
    HARNESS_PROMPT_FILE: resolve(file),
    HARNESS_PROMPT: renderPrompt(text, { task, featureId }),
  };
}
