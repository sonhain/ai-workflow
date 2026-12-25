#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, openSync, closeSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runTimed } from "./run-with-timeout.mjs";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const root = resolve(process.env.TARGET_DIR || process.cwd());
const task = process.env.TASK;
const slug = /^[a-z0-9]+([._-][a-z0-9]+)*$/;
function positive(name, fallback, ceiling = Infinity) {
  const value = process.env[name] === undefined || process.env[name] === "" ? fallback : Number(process.env[name]);
  if (!Number.isInteger(value) || value < 1 || value > ceiling) throw new Error(`${name} must be an integer from 1 to ${ceiling}`);
  return value;
}
function git(cwd, ...args) {
  const result = spawnSync("git", args, { cwd, encoding: "utf8" });
  if (result.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${result.stderr.trim()}`);
  return result.stdout.trim();
}
function runProcess(command, args, cwd, env) {
  return new Promise((done) => {
    const child = spawn(command, args, { cwd, env, stdio: "inherit" });
    child.on("error", (error) => done({ status: 1, error: error.message }));
    child.on("exit", (code) => done({ status: code ?? 1 }));
  });
}
function dependencies(features, feature, index) {
  return feature.depends_on === undefined || feature.files === undefined
    ? (index > 0 ? [features[index - 1].id] : []) : feature.depends_on;
}
function prefix(pattern) { return pattern.split(/[*?[{]/, 1)[0]; }
function overlaps(a, b) {
  if (!a.files || !b.files) return true;
  return a.files.some((left) => b.files.some((right) => {
    const l = prefix(left), r = prefix(right);
    return l.startsWith(r) || r.startsWith(l);
  }));
}

async function main() {
  if (!task || !slug.test(task)) throw new Error("TASK must be a lowercase slug");
  const workers = positive("HARNESS_WORKERS", 2, 4);
  const maxFails = positive("HARNESS_FEATURE_MAX_FAILS", 2);
  const featuresPath = join(root, "docs", "specs", `${task}.features.json`);
  const contract = spawnSync(process.execPath, [join(scriptDir, "verify-contract.mjs"), featuresPath], { cwd: root, encoding: "utf8" });
  if (contract.status !== 0) throw new Error(contract.stdout.trim() || "invalid contract");
  if (git(root, "status", "--porcelain")) throw new Error("git status gate: working tree is dirty");
  const features = JSON.parse(readFileSync(featuresPath, "utf8"));
  const maxLoops = positive("MAX_LOOPS", 2 * features.length);
  const started = Date.now();
  const budgetMs = process.env.MAX_TOTAL_SEC ? positive("MAX_TOTAL_SEC", 1) * 1000 :
    process.env.MAX_TOTAL_MIN ? positive("MAX_TOTAL_MIN", 1) * 60000 : Infinity;
  const runId = `h-${task}-${new Date().toISOString().replace(/[-:.]/g, "").toLowerCase()}`;
  const runDir = join(root, ".harness", "runs", task, runId);
  mkdirSync(runDir, { recursive: true });
  const events = join(runDir, "events.jsonl");
  const runLog = join(runDir, "harness-log.jsonl");
  const lockPath = join(root, ".harness", "merge.lock");
  const event = (type, feature, extra = {}) => appendFileSync(events, `${JSON.stringify({ ts: new Date().toISOString(), type, feature, ...extra })}\n`);
  const integration = join(root, ".worktrees", runId, "integration");
  const integrationBranch = `harness/${task}-${runId.slice(-15)}`;
  mkdirSync(dirname(integration), { recursive: true });
  git(root, "worktree", "add", "-b", integrationBranch, integration, "HEAD");
  event("integration_start", null, { branch: integrationBranch });
  const state = new Map(features.map((feature) => [feature.id, feature.passes ? "merged" : "pending"]));
  const failures = new Map(features.map((feature) => [feature.id, 0]));
  const active = new Map();
  let roundsUsed = 0;
  let reservedRounds = 0;
  let reuseSource = integration;
  let budgetHit = false;

  function ready() {
    return features.map((feature, index) => ({ feature, index }))
      .filter(({ feature, index }) => state.get(feature.id) === "pending" &&
        dependencies(features, feature, index).every((id) => state.get(id) === "merged") &&
        [...active.keys()].every((id) => !overlaps(feature, features.find((item) => item.id === id))))
      .sort((a, b) => (a.feature.priority ?? Infinity) - (b.feature.priority ?? Infinity) || a.index - b.index);
  }

  async function worker(feature, loopLimit) {
    const attempt = failures.get(feature.id) + 1;
    const name = `f${features.indexOf(feature) + 1}-${Date.now()}-${attempt}`;
    const path = join(root, ".worktrees", runId, name);
    const branch = `swarm/${runId}/${name}`;
    git(root, "worktree", "add", "-b", branch, path, integrationBranch);
    const env = {
      ...process.env, TARGET_DIR: path, TASK: task, FEATURE_ID: feature.id,
      MAX_LOOPS: String(loopLimit),
      HARNESS_REUSE_FROM: reuseSource,
    };
    if (Number.isFinite(budgetMs)) env.MAX_TOTAL_SEC = String(Math.max(1, Math.ceil((budgetMs - (Date.now() - started)) / 1000)));
    state.set(feature.id, "running");
    event("worker_start", feature.id, { worker: name, branch });
    const since = Date.now();
    const log = join(path, "docs", "specs", `${task}.harness-log.jsonl`);
    const readRows = () => existsSync(log) ? readFileSync(log, "utf8").split(/\r?\n/).filter(Boolean)
      .flatMap((line) => { try { return [JSON.parse(line)]; } catch { return []; } }) : [];
    const priorRows = readRows();
    const setup = await runProcess(process.execPath, [join(scriptDir, "setup-worktree.mjs")], path, env);
    if (setup.status === 0) reuseSource = path;
    const result = setup.status === 0
      ? await runProcess(process.execPath, [join(scriptDir, "ralph-loop.mjs")], path, env) : setup;
    const newRows = readRows().slice(priorRows.length);
    roundsUsed += newRows.filter((row) => row.phase === "agent").length;
    for (const row of newRows) appendFileSync(runLog, `${JSON.stringify({ ...row, worker: name, feature: feature.id })}\n`);
    reservedRounds -= loopLimit;
    const passed = result.status === 0 && JSON.parse(readFileSync(join(path, "docs", "specs", `${task}.features.json`), "utf8"))
      .find((item) => item.id === feature.id)?.passes === true;
    const awaitingHuman = readFileSync(join(path, "docs", "specs", `${task}.state.md`), "utf8")
      .split(/\r?\n/).some((line) => line.startsWith(`EVAL AWAITING_HUMAN ${feature.id}:`));
    event("worker_end", feature.id, { worker: name, passed, exitCode: result.status, durationMs: Date.now() - since });
    return { feature, path, branch, passed, awaitingHuman };
  }

  async function merge(job) {
    const id = job.feature.id;
    state.set(id, "merging");
    event("merge_start", id, { branch: job.branch });
    let fd;
    for (let tries = 0; tries < 600 && fd === undefined; tries += 1) {
      try { fd = openSync(lockPath, "wx"); }
      catch (error) {
        if (error.code !== "EEXIST") throw error;
        await new Promise((done) => setTimeout(done, 100));
      }
    }
    if (fd === undefined) throw new Error("merge lock was not released within 60 seconds");
    try {
      const previousHead = git(integration, "rev-parse", "HEAD");
      const result = spawnSync("git", ["merge", "--no-ff", "--no-commit", job.branch], { cwd: integration, encoding: "utf8" });
      if (result.status !== 0) {
        const conflicts = git(integration, "diff", "--name-only", "--diff-filter=U").split(/\r?\n/).filter(Boolean);
        const owned = new Set([
          `docs/specs/${task}.features.json`, `docs/specs/${task}.state.md`,
          `docs/specs/${task}.harness-log.jsonl`,
        ]);
        if (!conflicts.length || conflicts.some((path) => !owned.has(path))) {
          git(integration, "merge", "--abort");
          event("merge_end", id, { ok: false, reason: "conflict" });
          return false;
        }
        for (const path of conflicts) git(integration, "checkout", "--ours", "--", path);
      }
      const mergedFeaturesPath = join(integration, "docs", "specs", `${task}.features.json`);
      const mergedFeatures = JSON.parse(readFileSync(mergedFeaturesPath, "utf8"));
      mergedFeatures.find((feature) => feature.id === id).passes = true;
      writeFileSync(mergedFeaturesPath, `${JSON.stringify(mergedFeatures, null, 2)}\n`);
      git(integration, "add", "--", `docs/specs/${task}.features.json`);
      for (const path of git(integration, "diff", "--name-only", "--diff-filter=U").split(/\r?\n/).filter(Boolean)) {
        git(integration, "add", "--", path);
      }
      const check = process.env.HARNESS_MERGE_VERIFY_CMD || process.env.HARNESS_CHECK_CMD ||
        (existsSync(join(integration, "verify.mjs")) ? "node verify.mjs" : null);
      if (!check) {
        git(integration, "reset", "--hard", previousHead);
        throw new Error("HARNESS_MERGE_VERIFY_CMD or HARNESS_CHECK_CMD is required for merge verification");
      }
      const verified = await runTimed(check, { cwd: integration, env: process.env, timeoutSec: positive("EVAL_TIMEOUT_SEC", 600), capture: false });
      const unstaged = spawnSync("git", ["diff", "--quiet"], { cwd: integration }).status !== 0;
      const untracked = git(integration, "ls-files", "--others", "--exclude-standard") !== "";
      if (verified.status !== 0 || verified.timedOut || unstaged || untracked) {
        git(integration, "reset", "--hard", previousHead);
        event("merge_end", id, { ok: false, reason: "verification failed or modified integration tree" });
        return false;
      }
      git(integration, "commit", "-m", `harness: merge ${id}`);
      state.set(id, "merged");
      event("merge_end", id, { ok: true, branch: integrationBranch });
      return true;
    } finally {
      closeSync(fd);
      rmSync(lockPath, { force: true });
    }
  }

  function failed(feature, reason) {
    const count = failures.get(feature.id) + 1;
    failures.set(feature.id, count);
    const parked = count >= maxFails;
    state.set(feature.id, parked ? "parked" : "pending");
    event(parked ? "parked" : "feature_state", feature.id, { state: state.get(feature.id), failures: count, reason });
  }

  while (true) {
    if (Date.now() - started >= budgetMs) { budgetHit = true; break; }
    if (roundsUsed >= maxLoops) break;
    while (active.size < workers && roundsUsed + reservedRounds < maxLoops) {
      const next = ready()[0];
      if (!next) break;
      const feature = next.feature;
      state.set(feature.id, "running");
      const loopLimit = Math.min(positive("HARNESS_FEATURE_MAX_LOOPS", 3), maxLoops - roundsUsed - reservedRounds);
      reservedRounds += loopLimit;
      const promise = worker(feature, loopLimit).then((job) => ({ id: feature.id, job }), (error) => {
        reservedRounds -= loopLimit;
        return { id: feature.id, error };
      });
      active.set(feature.id, promise);
    }
    if (active.size === 0) break;
    const outcome = await Promise.race(active.values());
    active.delete(outcome.id);
    if (outcome.error) { failed(features.find((item) => item.id === outcome.id), outcome.error.message); continue; }
    const job = outcome.job;
    if (job.awaitingHuman) {
      state.set(job.feature.id, "awaiting_human");
      event("feature_state", job.feature.id, { state: "awaiting_human" });
      continue;
    }
    if (!job.passed) { failed(job.feature, "worker failed"); continue; }
    try {
      if (!(await merge(job))) failed(job.feature, "merge failed");
    } catch (error) {
      failed(job.feature, error.message);
    }
  }
  if (active.size) await Promise.all(active.values());
  const parked = [...state].filter(([, value]) => value === "parked").map(([id]) => id);
  const unfinished = [...state].filter(([, value]) => value !== "merged").map(([id]) => id);
  console.log(`worktree: ${integration}`);
  console.log(`branch: ${integrationBranch}`);
  console.log(`events: ${events}`);
  console.log(`harness log: ${runLog}`);
  console.log(`parked: ${parked.join(", ") || "none"}`);
  console.log(`unfinished: ${unfinished.join(", ") || "none"}`);
  process.exitCode = budgetHit ? 4 : parked.length ? 2 : unfinished.length ? 3 : 0;
}

main().catch((error) => { console.error(`ERROR: ${error.message}`); process.exitCode = 1; });
