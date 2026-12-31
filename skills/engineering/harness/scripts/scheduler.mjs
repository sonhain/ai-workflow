#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  openSync,
  closeSync,
  readFileSync,
  rmSync,
  writeFileSync,
  writeSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runTimed } from "./run-with-timeout.mjs";
import { readContract, readJsonFile, writeContract } from "./json-file.mjs";
import { assertHarnessClean } from "./harness-git-gate.mjs";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const root = resolve(process.env.TARGET_DIR || process.cwd());
const task = process.env.TASK;
const slug = /^[a-z0-9]+([._-][a-z0-9]+)*$/;
const STATUS_REL = join(".harness", "status.json");

function positive(name, fallback, ceiling = Infinity) {
  const value = process.env[name] === undefined || process.env[name] === "" ? fallback : Number(process.env[name]);
  if (!Number.isInteger(value) || value < 1 || value > ceiling) {
    throw new Error(`${name} must be an integer from 1 to ${ceiling}`);
  }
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
    ? (index > 0 ? [features[index - 1].id] : [])
    : feature.depends_on;
}

function prefix(pattern) {
  return pattern.split(/[*?[{]/, 1)[0];
}

function overlaps(a, b) {
  if (!a.files || !b.files) return true;
  return a.files.some((left) => b.files.some((right) => {
    const l = prefix(left);
    const r = prefix(right);
    return l.startsWith(r) || r.startsWith(l);
  }));
}

function clockLabel(date = new Date()) {
  return date.toISOString().slice(11, 16);
}

function formatElapsed(ms) {
  const sec = Math.max(0, Math.floor(ms / 1000));
  const min = Math.floor(sec / 60);
  const rem = sec % 60;
  return min > 0 ? `${min}m${String(rem).padStart(2, "0")}s` : `${rem}s`;
}

function loadAwaitingFromState(integrationPath) {
  const path = join(integrationPath, "docs", "specs", `${task}.state.md`);
  const ids = new Set();
  if (!existsSync(path)) return ids;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const match = line.match(/^EVAL AWAITING_HUMAN ([^:\s]+)/);
    if (match) ids.add(match[1]);
  }
  return ids;
}

function worktreePathForBranch(cwd, branch) {
  const listed = spawnSync("git", ["worktree", "list", "--porcelain"], { cwd, encoding: "utf8" });
  if (listed.status !== 0) return null;
  let current = null;
  let match = null;
  for (const line of listed.stdout.split(/\r?\n/)) {
    if (line.startsWith("worktree ")) current = line.slice("worktree ".length);
    else if (line.startsWith("branch ") && current) {
      const ref = line.slice("branch ".length);
      if (ref === `refs/heads/${branch}` || ref === branch) match = current;
    } else if (line === "") current = null;
  }
  return match;
}

function attachIntegrationWorktree(cwd, path, branch) {
  const existing = worktreePathForBranch(cwd, branch);
  if (existing) {
    if (existsSync(existing)) return existing;
    spawnSync("git", ["worktree", "prune"], { cwd, encoding: "utf8" });
  }
  git(cwd, "worktree", "add", path, branch);
  return path;
}

function processAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
}

function isMergeLockStale(lockPath) {
  if (!existsSync(lockPath)) return false;
  try {
    const raw = readFileSync(lockPath, "utf8").trim();
    if (!raw) return true;
    const data = JSON.parse(raw);
    return !processAlive(Number(data.pid));
  } catch {
    return true;
  }
}

function clearStaleMergeLock(lockPath) {
  if (isMergeLockStale(lockPath)) rmSync(lockPath, { force: true });
}

function acquireMergeLock(lockPath) {
  clearStaleMergeLock(lockPath);
  const fd = openSync(lockPath, "wx");
  writeSync(fd, `${JSON.stringify({ pid: process.pid, ts: Date.now() })}\n`);
  return fd;
}

function readStatusFile(integrationPath) {
  const path = join(integrationPath, STATUS_REL);
  if (!existsSync(path)) return null;
  try {
    return readJsonFile(path);
  } catch {
    return null;
  }
}

function collectManualSteps(features, ids) {
  const lines = ["# Acceptance checklist", "", `Task: ${task}`, ""];
  for (const feature of features) {
    if (!ids.has(feature.id)) continue;
    lines.push(`## ${feature.id}`, "", feature.description || "", "");
    const lists = [
      ...(feature.steps || []),
      ...(feature.contract_steps || []),
      ...(feature.acceptance_steps || []),
    ];
    for (const step of lists) {
      if (typeof step === "string" && step.trim().startsWith("MANUAL:")) {
        lines.push(`- [ ] ${step.trim().replace(/^MANUAL:\s*/, "")}`);
      }
    }
    lines.push("");
  }
  lines.push("After manual checks, run:");
  lines.push("```bash");
  lines.push(`bash <l-harness>/scripts/run-l-harness.sh --accept ${[...ids].join(",")}`);
  lines.push("```");
  lines.push("");
  return lines.join("\n");
}

async function main() {
  if (!task || !slug.test(task)) throw new Error("TASK must be a lowercase slug");
  const workers = positive("HARNESS_WORKERS", 2, 4);
  const maxFails = positive("HARNESS_FEATURE_MAX_FAILS", 2);
  const heartbeatSec = process.env.HARNESS_HEARTBEAT_SEC === undefined || process.env.HARNESS_HEARTBEAT_SEC === ""
    ? 300
    : positive("HARNESS_HEARTBEAT_SEC", 300);
  const featuresPath = join(root, "docs", "specs", `${task}.features.json`);
  const contract = spawnSync(process.execPath, [join(scriptDir, "verify-contract.mjs"), featuresPath], {
    cwd: root,
    encoding: "utf8",
  });
  if (contract.status !== 0) throw new Error(contract.stdout.trim() || "invalid contract");
  assertHarnessClean(root);
  const rootContract = readContract(featuresPath);
  const features = rootContract.features;
  const invariants = rootContract.invariants;
  const maxLoops = positive("MAX_LOOPS", 2 * features.length);
  const pendingCount = features.filter((feature) => feature.passes !== true).length;
  if (process.env.MAX_LOOPS && maxLoops < pendingCount) {
    console.log(
      `WARNING: MAX_LOOPS=${maxLoops} is below ${pendingCount} pending features; ` +
        "in parallel mode MAX_LOOPS caps total agent rounds across workers, so the run may stop early with exit 3",
    );
  }
  console.log(
    `scheduler: task=${task} workers=${workers} pending=${pendingCount} MAX_LOOPS=${maxLoops}` +
      (process.env.MAX_LOOPS ? " (from env)" : ` (default 2×features)`),
  );
  const started = Date.now();
  const budgetMs = process.env.MAX_TOTAL_SEC
    ? positive("MAX_TOTAL_SEC", 1) * 1000
    : process.env.MAX_TOTAL_MIN
      ? positive("MAX_TOTAL_MIN", 1) * 60000
      : Infinity;
  const resumeFrom = (process.env.HARNESS_RESUME_FROM || "").trim();
  const runId = resumeFrom
    ? `h-${task}-resume-${Date.now()}`
    : `h-${task}-${new Date().toISOString().replace(/[-:.]/g, "").toLowerCase()}`;
  const runDir = join(root, ".harness", "runs", task, runId);
  mkdirSync(runDir, { recursive: true });
  const events = join(runDir, "events.jsonl");
  const runLog = join(runDir, "harness-log.jsonl");
  const lockPath = join(root, ".harness", "merge.lock");
  mkdirSync(dirname(lockPath), { recursive: true });
  clearStaleMergeLock(lockPath);
  const event = (type, feature, extra = {}) => {
    appendFileSync(events, `${JSON.stringify({ ts: new Date().toISOString(), type, feature, ...extra })}\n`);
    // State transitions print immediately; periodic heartbeats stay on the interval.
    if (type === "feature_state" || type === "merge_start" || type === "merge_end" || type === "parked" || type === "worker_start" || type === "worker_end") {
      const label = feature || "-";
      const detail = extra.state || (type === "merge_end" ? (extra.ok ? "ok" : extra.reason || "failed") : "");
      console.log(`[${clockLabel()}] ${label} · ${type}${detail ? ` · ${detail}` : ""}`);
    }
  };
  let integration = join(root, ".worktrees", runId, "integration");
  mkdirSync(dirname(integration), { recursive: true });

  let integrationBranch;
  if (resumeFrom) {
    const exists = spawnSync("git", ["rev-parse", "--verify", resumeFrom], { cwd: root, encoding: "utf8" });
    if (exists.status !== 0) throw new Error(`HARNESS_RESUME_FROM branch not found: ${resumeFrom}`);
    integrationBranch = resumeFrom;
    integration = attachIntegrationWorktree(root, integration, resumeFrom);
  } else {
    integrationBranch = `harness/${task}-${runId.slice(-15)}`;
    git(root, "worktree", "add", "-b", integrationBranch, integration, "HEAD");
  }
  event("integration_start", null, { branch: integrationBranch, resume: Boolean(resumeFrom) });

  const state = new Map();
  const failures = new Map();
  const priorStatus = readStatusFile(integration);
  const awaitingFromState = loadAwaitingFromState(integration);
  const integrationFeaturesPath = join(integration, "docs", "specs", `${task}.features.json`);
  const integrationById = new Map(
    (existsSync(integrationFeaturesPath) ? readContract(integrationFeaturesPath).features : [])
      .map((feature) => [feature.id, feature]),
  );
  const passedInvariants = new Map(
    Object.entries(priorStatus?.invariants || {})
      .filter(([, value]) => value?.passed === true)
      .map(([id, value]) => [id, value]),
  );
  for (const feature of features) {
    const saved = priorStatus?.features?.[feature.id];
    const local = integrationById.get(feature.id);
    let initial = "pending";
    let unparked = false;
    if (local?.passes === true) initial = "merged";
    else if (saved?.state === "awaiting_human" || awaitingFromState.has(feature.id)) initial = "awaiting_human";
    else if (saved?.state === "parked") {
      initial = "pending";
      unparked = true;
    }
    state.set(feature.id, initial);
    failures.set(feature.id, unparked ? 0 : (Number(saved?.failures) || 0));
    if (initial !== "pending" || unparked) {
      event("feature_state", feature.id, {
        state: initial,
        resumed: true,
        ...(unparked ? { unparked: true } : {}),
      });
    }
  }

  const active = new Map();
  const activeMeta = new Map();
  let roundsUsed = 0;
  let reservedRounds = 0;
  let reuseSource = integration;
  let budgetHit = false;
  let heartbeatTimer;

  function onIntegration(id) {
    const value = state.get(id);
    return value === "merged" || value === "awaiting_human";
  }

  function statusPayload() {
    return {
      task,
      branch: integrationBranch,
      updatedAt: new Date().toISOString(),
      features: Object.fromEntries(features.map((feature) => [feature.id, {
        state: state.get(feature.id),
        failures: failures.get(feature.id) || 0,
      }])),
      invariants: Object.fromEntries([...passedInvariants.entries()]),
    };
  }

  function persistStatus(message = `harness: status ${task}`) {
    const statusPath = join(integration, STATUS_REL);
    mkdirSync(dirname(statusPath), { recursive: true });
    writeFileSync(statusPath, `${JSON.stringify(statusPayload(), null, 2)}\n`);
    spawnSync("git", ["add", "-f", "--", STATUS_REL], { cwd: integration, encoding: "utf8" });
    const cached = spawnSync("git", ["diff", "--cached", "--quiet"], { cwd: integration });
    if (cached.status !== 0) {
      git(integration, "commit", "-m", message);
    }
  }

  persistStatus(resumeFrom ? `harness: resume ${task}` : `harness: start ${task}`);

  function ready() {
    return features.map((feature, index) => ({ feature, index }))
      .filter(({ feature, index }) => state.get(feature.id) === "pending" &&
        dependencies(features, feature, index).every((id) => state.get(id) === "merged") &&
        [...active.keys()].every((id) => !overlaps(feature, features.find((item) => item.id === id))))
      .sort((a, b) => (a.feature.priority ?? Infinity) - (b.feature.priority ?? Infinity) || a.index - b.index);
  }

  function emitHeartbeat() {
    const now = Date.now();
    let workerIndex = 0;
    for (const [id, meta] of activeMeta) {
      workerIndex += 1;
      const phase = meta.phase || "running";
      const elapsed = formatElapsed(now - meta.since);
      const line = `[${clockLabel()}] ${id} · ${phase} · ${elapsed} · worker ${workerIndex}`;
      console.log(line);
      event("heartbeat", id, {
        phase,
        elapsedMs: now - meta.since,
        worker: meta.worker,
        workerIndex,
      });
    }
  }

  async function worker(feature, loopLimit) {
    const attempt = failures.get(feature.id) + 1;
    const name = `f${features.indexOf(feature) + 1}-${Date.now()}-${attempt}`;
    const path = join(root, ".worktrees", runId, name);
    const branch = `swarm/${runId}/${name}`;
    git(root, "worktree", "add", "-b", branch, path, integrationBranch);
    const env = {
      ...process.env,
      TARGET_DIR: path,
      TASK: task,
      FEATURE_ID: feature.id,
      MAX_LOOPS: String(loopLimit),
      HARNESS_REUSE_FROM: reuseSource,
      HARNESS_IN_WORKER: "1",
      HARNESS_EVALUATE_FIRST: process.env.HARNESS_EVALUATE_FIRST === "0" ? "0" : "1",
    };
    if (Number.isFinite(budgetMs)) {
      env.MAX_TOTAL_SEC = String(Math.max(1, Math.ceil((budgetMs - (Date.now() - started)) / 1000)));
    }
    state.set(feature.id, "running");
    event("worker_start", feature.id, { worker: name, branch });
    event("feature_state", feature.id, { state: "running", worker: name });
    const since = Date.now();
    activeMeta.set(feature.id, { since, worker: name, phase: "setup" });
    const log = join(path, "docs", "specs", `${task}.harness-log.jsonl`);
    const readRows = () => existsSync(log)
      ? readFileSync(log, "utf8").split(/\r?\n/).filter(Boolean)
        .flatMap((line) => { try { return [JSON.parse(line)]; } catch { return []; } })
      : [];
    const priorRows = readRows();
    const setup = await runProcess(process.execPath, [join(scriptDir, "setup-worktree.mjs")], path, env);
    if (setup.status === 0) reuseSource = path;
    activeMeta.set(feature.id, { since, worker: name, phase: "agent" });
    const result = setup.status === 0
      ? await runProcess(process.execPath, [join(scriptDir, "ralph-loop.mjs")], path, env)
      : setup;
    const newRows = readRows().slice(priorRows.length);
    roundsUsed += newRows.filter((row) => row.phase === "agent").length;
    for (const row of newRows) {
      appendFileSync(runLog, `${JSON.stringify({ ...row, worker: name, feature: feature.id })}\n`);
    }
    reservedRounds -= loopLimit;
    const workerFeatures = readContract(join(path, "docs", "specs", `${task}.features.json`)).features;
    const passed = result.status === 0 && workerFeatures.find((item) => item.id === feature.id)?.passes === true;
    const statePath = join(path, "docs", "specs", `${task}.state.md`);
    const awaitingInState = existsSync(statePath) &&
      readFileSync(statePath, "utf8")
        .split(/\r?\n/).some((line) => line.startsWith(`EVAL AWAITING_HUMAN ${feature.id}:`));
    const awaitingCommit = spawnSync("git", ["log", "--pretty=%s", "-20"], { cwd: path, encoding: "utf8" })
      .stdout.split(/\r?\n/)
      .some((line) => line === `harness: mark ${feature.id} awaiting_human`);
    const awaitingHuman = awaitingInState || awaitingCommit;
    if (awaitingHuman && !awaitingInState) {
      mkdirSync(dirname(statePath), { recursive: true });
      appendFileSync(statePath, `EVAL AWAITING_HUMAN ${feature.id}: needs_human\n`);
      spawnSync("git", ["add", "--", `docs/specs/${task}.state.md`], { cwd: path, encoding: "utf8" });
      spawnSync("git", ["commit", "-m", `harness: mark ${feature.id} awaiting_human`], {
        cwd: path,
        encoding: "utf8",
      });
    }
    event("worker_end", feature.id, {
      worker: name,
      passed,
      awaitingHuman,
      exitCode: result.status,
      durationMs: Date.now() - since,
    });
    activeMeta.delete(feature.id);
    return { feature, path, branch, passed, awaitingHuman };
  }

  async function merge(job, { awaitingHuman = false } = {}) {
    const id = job.feature.id;
    state.set(id, "merging");
    event("merge_start", id, { branch: job.branch, awaitingHuman });
    event("feature_state", id, { state: "merging" });
    let fd;
    for (let tries = 0; tries < 600 && fd === undefined; tries += 1) {
      try { fd = acquireMergeLock(lockPath); }
      catch (error) {
        if (error.code !== "EEXIST") throw error;
        clearStaleMergeLock(lockPath);
        await new Promise((done) => setTimeout(done, 100));
      }
    }
    if (fd === undefined) throw new Error("merge lock was not released within 60 seconds");
    let previousHead;
    try {
      previousHead = git(integration, "rev-parse", "HEAD");
      const result = spawnSync("git", ["merge", "--no-ff", "--no-commit", job.branch], {
        cwd: integration,
        encoding: "utf8",
      });
      if (result.status !== 0) {
        const conflicts = git(integration, "diff", "--name-only", "--diff-filter=U").split(/\r?\n/).filter(Boolean);
        const owned = new Set([
          `docs/specs/${task}.features.json`,
          `docs/specs/${task}.state.md`,
          `docs/specs/${task}.harness-log.jsonl`,
          STATUS_REL.replace(/\\/g, "/"),
        ]);
        if (!conflicts.length || conflicts.some((path) => !owned.has(path.replace(/\\/g, "/")))) {
          git(integration, "merge", "--abort");
          event("merge_end", id, { ok: false, reason: "conflict" });
          return false;
        }
        for (const path of conflicts) git(integration, "checkout", "--ours", "--", path);
      }

      const mergedFeaturesPath = join(integration, "docs", "specs", `${task}.features.json`);
      const mergedContract = readContract(mergedFeaturesPath);
      const mergedFeatures = mergedContract.features;
      const target = mergedFeatures.find((feature) => feature.id === id);
      if (awaitingHuman) {
        target.passes = false;
        const statePath = join(integration, "docs", "specs", `${task}.state.md`);
        mkdirSync(dirname(statePath), { recursive: true });
        const prior = existsSync(statePath) ? readFileSync(statePath, "utf8") : "";
        if (!prior.split(/\r?\n/).some((line) => line.startsWith(`EVAL AWAITING_HUMAN ${id}:`))) {
          appendFileSync(statePath, `EVAL AWAITING_HUMAN ${id}: needs_human\n`);
        }
        git(integration, "add", "--", `docs/specs/${task}.state.md`);
      } else {
        target.passes = true;
      }
      writeContract(mergedFeaturesPath, { ...mergedContract, features: mergedFeatures });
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
      const verified = await runTimed(check, {
        cwd: integration,
        env: process.env,
        timeoutSec: positive("EVAL_TIMEOUT_SEC", 600),
        capture: false,
      });
      const unstaged = spawnSync("git", ["diff", "--quiet"], { cwd: integration }).status !== 0;
      const untracked = git(integration, "ls-files", "--others", "--exclude-standard")
        .split(/\r?\n/)
        .filter((path) => path && path !== STATUS_REL.replace(/\\/g, "/"))
        .join("\n") !== "";
      const verifyFailed = verified.status !== 0 || verified.timedOut || unstaged || untracked;
      // awaiting_human features must pass the same automated merge verify as any other
      // feature. MANUAL:/needs_human checks stay out of HARNESS_MERGE_VERIFY_CMD.
      if (verifyFailed) {
        git(integration, "reset", "--hard", previousHead);
        event("merge_end", id, {
          ok: false,
          reason: awaitingHuman
            ? "awaiting_human merge verification failed or modified integration tree"
            : "verification failed or modified integration tree",
        });
        return false;
      }

      // Tentatively mark on-integration so invariant readiness can see this feature.
      state.set(id, awaitingHuman ? "awaiting_human" : "merged");
      const readyInvariants = invariants.filter((item) =>
        item.features.includes(id) &&
        item.features.every((featureId) => onIntegration(featureId)) &&
        !passedInvariants.has(item.id),
      );
      for (const item of readyInvariants) {
        console.log(`[${clockLabel()}] ${id} · invariant · ${item.id}`);
        event("invariant_start", id, { invariant: item.id, features: item.features });
        const invResult = await runTimed(item.test, {
          cwd: integration,
          env: { ...process.env, INVARIANT_ID: item.id },
          timeoutSec: positive("EVAL_TIMEOUT_SEC", 600),
          capture: true,
        });
        const invDirty = spawnSync("git", ["diff", "--quiet"], { cwd: integration }).status !== 0;
        if (invResult.status !== 0 || invResult.timedOut || invDirty) {
          git(integration, "reset", "--hard", previousHead);
          state.set(id, "pending");
          const reason = `invariant ${item.id} failed` +
            (invResult.timedOut ? " (timed out)" : "") +
            (invDirty ? " (modified integration tree)" : "");
          event("invariant_end", id, { invariant: item.id, ok: false, reason });
          event("merge_end", id, { ok: false, reason, invariant: item.id });
          console.log(`[${clockLabel()}] ${id} · invariant_failed · ${item.id}`);
          return false;
        }
        passedInvariants.set(item.id, {
          passed: true,
          at: new Date().toISOString(),
          afterFeature: id,
        });
        event("invariant_end", id, { invariant: item.id, ok: true });
      }

      const statusPath = join(integration, STATUS_REL);
      mkdirSync(dirname(statusPath), { recursive: true });
      writeFileSync(statusPath, `${JSON.stringify(statusPayload(), null, 2)}\n`);
      spawnSync("git", ["add", "-f", "--", STATUS_REL], { cwd: integration, encoding: "utf8" });
      git(integration, "commit", "-m", awaitingHuman ? `harness: await ${id}` : `harness: merge ${id}`);
      event("merge_end", id, {
        ok: true,
        branch: integrationBranch,
        awaitingHuman,
        invariants: readyInvariants.map((item) => item.id),
      });
      event("feature_state", id, { state: state.get(id) });
      return true;
    } catch (error) {
      if (previousHead) {
        spawnSync("git", ["reset", "--hard", previousHead], { cwd: integration, encoding: "utf8" });
      }
      if (state.get(id) === "merged" || state.get(id) === "awaiting_human" || state.get(id) === "merging") {
        state.set(id, "pending");
      }
      throw error;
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
    event(parked ? "parked" : "feature_state", feature.id, {
      state: state.get(feature.id),
      failures: count,
      reason,
    });
    persistStatus(parked ? `harness: park ${feature.id}` : `harness: fail ${feature.id}`);
  }

  heartbeatTimer = setInterval(emitHeartbeat, heartbeatSec * 1000);
  if (typeof heartbeatTimer.unref === "function") heartbeatTimer.unref();

  try {
    while (true) {
      if (Date.now() - started >= budgetMs) { budgetHit = true; break; }
      if (roundsUsed >= maxLoops) break;
      while (active.size < workers && roundsUsed + reservedRounds < maxLoops) {
        const next = ready()[0];
        if (!next) break;
        const feature = next.feature;
        state.set(feature.id, "running");
        const loopLimit = Math.min(
          positive("HARNESS_FEATURE_MAX_LOOPS", 3),
          maxLoops - roundsUsed - reservedRounds,
        );
        reservedRounds += loopLimit;
        const promise = worker(feature, loopLimit).then(
          (job) => ({ id: feature.id, job }),
          (error) => {
            reservedRounds -= loopLimit;
            return { id: feature.id, error };
          },
        );
        active.set(feature.id, promise);
      }
      if (active.size === 0) break;
      const outcome = await Promise.race(active.values());
      active.delete(outcome.id);
      activeMeta.delete(outcome.id);
      if (outcome.error) {
        failed(features.find((item) => item.id === outcome.id), outcome.error.message);
        continue;
      }
      const job = outcome.job;
      if (job.awaitingHuman) {
        // Merge verify + invariants are hard. On failure, use the normal failed()
        // path (retry/park) — do not keep a half-merged awaiting_human state.
        try {
          if (!(await merge(job, { awaitingHuman: true }))) {
            failed(job.feature, "awaiting_human merge verification or invariant failed");
          }
        } catch (error) {
          failed(job.feature, error.message);
        }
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
  } finally {
    clearInterval(heartbeatTimer);
  }

  const parked = [...state].filter(([, value]) => value === "parked").map(([id]) => id);
  const awaitingHuman = [...state].filter(([, value]) => value === "awaiting_human").map(([id]) => id);
  const unfinished = [...state]
    .filter(([, value]) => value !== "merged" && value !== "awaiting_human")
    .map(([id]) => id);

  if (awaitingHuman.length) {
    const acceptanceRel = join("docs", "specs", `${task}.acceptance.md`);
    writeFileSync(join(integration, acceptanceRel), collectManualSteps(features, new Set(awaitingHuman)));
    git(integration, "add", "--", acceptanceRel);
  }
  persistStatus(awaitingHuman.length ? `harness: acceptance ${task}` : `harness: finish ${task}`);

  console.log(`worktree: ${integration}`);
  console.log(`branch: ${integrationBranch}`);
  console.log(`events: ${events}`);
  console.log(`harness log: ${runLog}`);
  console.log(`parked: ${parked.join(", ") || "none"}`);
  console.log(`awaiting_human: ${awaitingHuman.join(", ") || "none"}`);
  console.log(`unfinished: ${unfinished.join(", ") || "none"}`);
  if (awaitingHuman.length) {
    console.log(`acceptance: ${join(integration, "docs", "specs", `${task}.acceptance.md`)}`);
  }
  // awaiting_human is a successful automated stop; parked/unfinished keep prior codes
  process.exitCode = budgetHit ? 4 : parked.length ? 2 : unfinished.length ? 3 : 0;
}

main().catch((error) => {
  console.error(`ERROR: ${error.message}`);
  process.exitCode = 1;
});
