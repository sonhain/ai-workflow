import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

const WINDOWS_BASH_CANDIDATES = [
  "C:\\Program Files\\Git\\bin\\bash.exe",
  "C:\\Program Files\\Git\\usr\\bin\\bash.exe",
  "C:\\Program Files (x86)\\Git\\bin\\bash.exe",
];

export function parsePositiveInt(name, raw, fallback) {
  if (raw === undefined || raw === null || String(raw).trim() === "") {
    return fallback;
  }
  const text = String(raw).trim();
  if (!/^[1-9][0-9]*$/.test(text)) {
    const error = new Error(`${name} must be a positive integer`);
    error.code = "INVALID_INT";
    throw error;
  }
  return Number(text);
}

function bashWorks(candidate) {
  if (!candidate) {
    return false;
  }
  if (candidate !== "bash" && !existsSync(candidate)) {
    return false;
  }
  const result = spawnSync(candidate, ["-c", "exit 0"], {
    encoding: "utf8",
    windowsHide: true,
    timeout: 5000,
  });
  return result.status === 0;
}

export function resolveBash() {
  const candidates = [];
  if (process.env.HARNESS_BASH) {
    candidates.push(process.env.HARNESS_BASH);
  }
  candidates.push("bash");
  if (process.platform === "win32") {
    candidates.push(...WINDOWS_BASH_CANDIDATES);
  }
  for (const candidate of candidates) {
    if (bashWorks(candidate)) {
      return candidate;
    }
  }
  const error = new Error(
    "bash is required to run AGENT_CMD/EVAL_CMD (set HARNESS_BASH, put bash on PATH, or install Git for Windows)",
  );
  error.code = "BASH_MISSING";
  throw error;
}

export function killProcessGroup(pid) {
  if (!pid) {
    return;
  }
  if (process.platform === "win32") {
    const taskkill = existsSync("C:\\Windows\\System32\\taskkill.exe")
      ? "C:\\Windows\\System32\\taskkill.exe"
      : "taskkill";
    spawnSync(taskkill, ["/T", "/F", "/PID", String(pid)], {
      stdio: "ignore",
      windowsHide: true,
    });
    return;
  }
  try {
    process.kill(-pid, "SIGKILL");
  } catch {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      // Process already exited.
    }
  }
}

export function runTimed(command, options = {}) {
  const {
    cwd,
    env,
    timeoutSec,
    capture = true,
  } = options;

  return new Promise((resolve) => {
    const started = Date.now();
    let bashPath;
    try {
      bashPath = resolveBash();
    } catch (error) {
      resolve({
        status: 1,
        signal: null,
        stdout: "",
        stderr: error.message,
        timedOut: false,
        durationMs: Date.now() - started,
        pid: null,
        bashMissing: true,
      });
      return;
    }

    const childEnv = { ...(env ?? process.env) };
    if (childEnv.HARNESS_STRIP_NESTED !== "0") {
      const stripped = [];
      for (const key of Object.keys(childEnv)) {
        if (key.startsWith("ANTIGRAVITY_") && !/(AUTH|TOKEN|KEY|CREDENTIAL|CONFIG|HOME)/i.test(key)) {
          delete childEnv[key];
          stripped.push(key);
        }
      }
      if (childEnv.CLAUDECODE) {
        delete childEnv.CLAUDECODE;
        stripped.push("CLAUDECODE");
      }
      if (stripped.length) {
        console.error(`harness: stripped nested agent env: ${stripped.join(" ")}`);
      }
    }

    const child = spawn(bashPath, ["-lc", command], {
      cwd,
      env: childEnv,
      shell: false,
      detached: process.platform !== "win32",
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let settled = false;

    const finish = (status, signal) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      resolve({
        status,
        signal,
        stdout,
        stderr,
        timedOut,
        durationMs: Date.now() - started,
        pid: child.pid,
        bashMissing: false,
      });
    };

    const timer = setTimeout(() => {
      timedOut = true;
      killProcessGroup(child.pid);
    }, timeoutSec * 1000);

    child.stdout?.on("data", (chunk) => {
      const text = chunk.toString("utf8");
      stdout += text;
      if (!capture) {
        process.stdout.write(text);
      }
    });
    child.stderr?.on("data", (chunk) => {
      const text = chunk.toString("utf8");
      stderr += text;
      if (!capture) {
        process.stderr.write(text);
      }
    });

    child.on("error", () => {
      finish(1, null);
    });
    child.on("close", (code, signal) => {
      finish(code, signal);
    });
  });
}
