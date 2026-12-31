#!/usr/bin/env node
// Deterministic UI helper for the harness evaluator.
// Starts HARNESS_APP_CMD, polls HARNESS_APP_URL, runs Playwright steps or a
// spec from the PROJECT's node_modules, then kills the app process group.
// Never installs Playwright and never edits project files.

import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { killProcessGroup, resolveBash } from "./run-with-timeout.mjs";
import { parseJsonText, readContract } from "./json-file.mjs";

const INSTALL_HINT =
  "Playwright is not installed in this project. Install it with: npm i -D @playwright/test && npx playwright install chromium";

const TARGET_DIR = resolve(process.env.TARGET_DIR ?? process.cwd());
const APP_CMD = process.env.HARNESS_APP_CMD;
const APP_URL = process.env.HARNESS_APP_URL;
const TASK = process.env.TASK;
const FEATURE_ID = process.env.FEATURE_ID;

function printResult(result) {
  console.log(JSON.stringify(result));
}

function fail(reason, screenshot = null) {
  printResult({ verdict: "FAIL", reason, screenshot });
  process.exit(0);
}

function parseArgs(argv) {
  const parsed = { spec: null, steps: null };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--spec") {
      parsed.spec = argv[index + 1];
      index += 1;
    } else if (arg === "--steps") {
      parsed.steps = argv[index + 1];
      index += 1;
    }
  }
  return parsed;
}

async function loadPlaywright(projectDir) {
  const require = createRequire(join(projectDir, "noop.js"));
  for (const name of ["playwright", "@playwright/test"]) {
    try {
      const resolved = require.resolve(name);
      return await import(pathToFileURL(resolved).href);
    } catch {
      // Try the next package name.
    }
  }
  return null;
}

function loadSteps(args) {
  if (args.steps) {
    const raw = existsSync(args.steps) ? readFileSync(args.steps, "utf8") : args.steps;
    return parseJsonText(raw);
  }
  if (!TASK || !FEATURE_ID) {
    return null;
  }
  const featuresPath = join(TARGET_DIR, "docs", "specs", `${TASK}.features.json`);
  if (!existsSync(featuresPath)) {
    return null;
  }
  const { features } = readContract(featuresPath);
  const feature = features.find((item) => item.id === FEATURE_ID);
  return feature?.ui_steps ?? null;
}

async function pollUrl(url, timeoutMs) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(url, { redirect: "manual" });
      if (response.status > 0) {
        return;
      }
    } catch {
      // App is not ready yet.
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, 200));
  }
  throw new Error(`app URL did not respond: ${url}`);
}

function startApp(command) {
  const bashPath = resolveBash();
  return spawn(bashPath, ["-lc", command], {
    cwd: TARGET_DIR,
    env: process.env,
    shell: false,
    detached: process.platform !== "win32",
    windowsHide: true,
    stdio: "ignore",
  });
}

async function runSteps(page, steps, baseUrl) {
  for (const step of steps) {
    if (!step || typeof step !== "object") {
      throw new Error("ui step must be an object");
    }
    const action = step.action;
    if (action === "goto") {
      const target = step.url ?? step.path ?? "/";
      const url = /^https?:\/\//.test(target) ? target : new URL(target, baseUrl).href;
      await page.goto(url);
    } else if (action === "click") {
      if (step.role) {
        await page.getByRole(step.role, step.name ? { name: step.name } : undefined).click();
      } else if (step.text) {
        await page.getByText(step.text).click();
      } else {
        throw new Error("click step needs role or text");
      }
    } else if (action === "fill") {
      if (step.role) {
        await page.getByRole(step.role, step.name ? { name: step.name } : undefined).fill(String(step.value ?? ""));
      } else if (step.label) {
        await page.getByLabel(step.label).fill(String(step.value ?? ""));
      } else if (step.selector) {
        await page.locator(step.selector).fill(String(step.value ?? ""));
      } else {
        throw new Error("fill step needs role, label, or selector");
      }
    } else if (action === "expectText") {
      const text = step.text ?? step.value;
      if (!text) {
        throw new Error("expectText step needs text");
      }
      await page.getByText(text).first().waitFor({ state: "visible" });
    } else {
      throw new Error(`unknown ui step action: ${action}`);
    }
  }
}

const args = parseArgs(process.argv.slice(2));
const playwright = await loadPlaywright(TARGET_DIR);
if (!playwright) {
  fail(INSTALL_HINT);
}

if (!APP_CMD) {
  fail("HARNESS_APP_CMD is required");
}
if (!APP_URL) {
  fail("HARNESS_APP_URL is required");
}

let steps = null;
try {
  steps = args.spec ? null : loadSteps(args);
} catch (error) {
  fail(`invalid ui steps: ${error.message}`);
}

if (!args.spec && (!Array.isArray(steps) || steps.length === 0)) {
  fail("no ui_steps or --spec provided");
}

const screenshotDir = mkdtempSync(join(tmpdir(), "harness-ui-"));
const screenshot = join(screenshotDir, "ui-check.png");
const app = startApp(APP_CMD);
let browser;

try {
  await pollUrl(APP_URL, 30000);
  const chromium = playwright.chromium ?? playwright.default?.chromium;
  if (!chromium) {
    throw new Error("resolved Playwright package has no chromium export");
  }
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  if (args.spec) {
    const specPath = resolve(TARGET_DIR, args.spec);
    if (!existsSync(specPath)) {
      throw new Error(`spec not found: ${args.spec}`);
    }
    await page.goto(APP_URL);
    const spec = await import(pathToFileURL(specPath).href);
    if (typeof spec.default === "function") {
      await spec.default(page);
    } else if (typeof spec.run === "function") {
      await spec.run(page);
    } else {
      throw new Error("spec file must export default or run(page)");
    }
  } else {
    await page.goto(APP_URL);
    await runSteps(page, steps, APP_URL);
  }
  await page.screenshot({ path: screenshot, fullPage: true });
  printResult({ verdict: "PASS", reason: "ui steps succeeded", screenshot });
} catch (error) {
  try {
    if (browser) {
      const pages = browser.contexts()[0]?.pages?.() ?? [];
      if (pages[0]) {
        await pages[0].screenshot({ path: screenshot, fullPage: true });
      }
    }
  } catch {
    writeFileSync(join(screenshotDir, "screenshot-error.txt"), String(error));
  }
  printResult({
    verdict: "FAIL",
    reason: error.message || String(error),
    screenshot: existsSync(screenshot) ? screenshot : null,
  });
} finally {
  if (browser) {
    await browser.close().catch(() => {});
  }
  killProcessGroup(app.pid);
}
