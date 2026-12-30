import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

export function logRel(task) {
  return join("docs", "specs", `${task}.harness-log.jsonl`);
}

export function logPath(targetDir, task) {
  return join(targetDir, logRel(task));
}

export function appendLog(targetDir, task, record) {
  const path = logPath(targetDir, task);
  mkdirSync(dirname(path), { recursive: true });
  appendFileSync(path, `${JSON.stringify(record)}\n`);
  return path;
}

function asNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function usageFromObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }

  let input = null;
  let output = null;
  let cost = null;

  if (value.tokens && typeof value.tokens === "object") {
    input = asNumber(value.tokens.input);
    output = asNumber(value.tokens.output);
  }
  if (value.usage && typeof value.usage === "object") {
    input = input ?? asNumber(value.usage.input_tokens ?? value.usage.inputTokens ?? value.usage.input);
    output = output ?? asNumber(value.usage.output_tokens ?? value.usage.outputTokens ?? value.usage.output);
  }
  input = input ?? asNumber(value.input_tokens ?? value.inputTokens);
  output = output ?? asNumber(value.output_tokens ?? value.outputTokens);
  cost = asNumber(value.costUsd ?? value.total_cost_usd ?? value.cost_usd ?? value.totalCostUsd);

  if (input === null && output === null && cost === null) {
    return null;
  }

  const parsed = {};
  if (input !== null || output !== null) {
    parsed.tokens = { input: input ?? 0, output: output ?? 0 };
  }
  if (cost !== null) {
    parsed.costUsd = cost;
  }
  return parsed;
}

function usageFromRegex(line, regex) {
  const match = regex.exec(line);
  if (!match) {
    return null;
  }
  if (match.groups) {
    return usageFromObject({
      tokens: {
        input: match.groups.input,
        output: match.groups.output,
      },
      costUsd: match.groups.cost ?? match.groups.costUsd,
    });
  }
  try {
    return usageFromObject(JSON.parse(match[0]));
  } catch {
    try {
      return usageFromObject(JSON.parse(line));
    } catch {
      return null;
    }
  }
}

export function parseUsage(stdout, regexSource = process.env.HARNESS_USAGE_REGEX) {
  if (!stdout) {
    return null;
  }

  let regex = null;
  if (regexSource && String(regexSource).trim() !== "") {
    try {
      regex = new RegExp(regexSource);
    } catch {
      regex = null;
    }
  }

  const lines = String(stdout).split(/\r?\n/);
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const line = lines[index].trim();
    if (!line) {
      continue;
    }
    if (regex) {
      const fromRegex = usageFromRegex(line, regex);
      if (fromRegex) {
        return fromRegex;
      }
    }
    if (line.startsWith("{") || line.startsWith("[")) {
      try {
        const parsed = usageFromObject(JSON.parse(line));
        if (parsed) {
          return parsed;
        }
      } catch {
        // Ignore non-JSON lines.
      }
    }
  }
  return null;
}

export function readLog(path) {
  if (!existsSync(path)) {
    return [];
  }
  return readFileSync(path, "utf8")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

export function summarize(records, durationMs) {
  const summary = {
    rounds: 0,
    evals: 0,
    pass: 0,
    fail: 0,
    timeouts: 0,
    durationMs: durationMs ?? 0,
    tokensInput: 0,
    tokensOutput: 0,
    tokensKnown: false,
    costUsd: 0,
    costKnown: false,
  };

  for (const record of records) {
    if (record.phase === "agent") {
      summary.rounds += 1;
    }
    if (record.phase === "eval") {
      summary.evals += 1;
      if (record.verdict === "PASS") {
        summary.pass += 1;
      } else if (record.verdict === "FAIL") {
        summary.fail += 1;
      }
    }
    if (record.timedOut) {
      summary.timeouts += 1;
    }
    if (record.tokens) {
      summary.tokensKnown = true;
      summary.tokensInput += Number(record.tokens.input) || 0;
      summary.tokensOutput += Number(record.tokens.output) || 0;
    }
    if (record.costUsd !== undefined && record.costUsd !== null) {
      summary.costKnown = true;
      summary.costUsd += Number(record.costUsd) || 0;
    }
  }
  return summary;
}

export function printSummary(summary, path) {
  console.log("=== harness summary ===");
  if (process.env.HARNESS_AGENT) {
    const source = process.env.HARNESS_AGENT_SOURCE
      ? ` (source: ${process.env.HARNESS_AGENT_SOURCE})`
      : "";
    console.log(`agent: ${process.env.HARNESS_AGENT}${source}`);
  }
  console.log(`rounds: ${summary.rounds}`);
  console.log(`evals: ${summary.evals}`);
  console.log(`PASS: ${summary.pass}`);
  console.log(`FAIL: ${summary.fail}`);
  console.log(`timeouts: ${summary.timeouts}`);
  console.log(`durationMs: ${summary.durationMs}`);
  if (summary.tokensKnown) {
    console.log(`tokens: input=${summary.tokensInput} output=${summary.tokensOutput}`);
  } else {
    console.log("tokens: unknown");
  }
  if (summary.costKnown) {
    console.log(`costUsd: ${summary.costUsd}`);
  } else {
    console.log("costUsd: unknown");
  }
  console.log(`log: ${path}`);
}
