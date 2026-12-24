import { existsSync, readFileSync } from "node:fs";

const task = process.env.TASK;
const defaultPath = task ? `docs/specs/${task}.features.json` : null;
const filePath = process.argv[2] ?? defaultPath;

function fail(reason) {
  console.log(`ERROR: ${reason}`);
  process.exit(1);
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

if (!filePath) {
  fail("features path is required (pass a file path or set TASK)");
}

if (!existsSync(filePath)) {
  fail(`file not found: ${filePath}`);
}

let raw;
try {
  raw = readFileSync(filePath, "utf8");
} catch (error) {
  fail(`unable to read ${filePath}: ${error.message}`);
}

let data;
try {
  data = JSON.parse(raw);
} catch {
  fail(`invalid JSON in ${filePath}`);
}

if (!Array.isArray(data)) {
  if (
    data !== null &&
    typeof data === "object" &&
    Array.isArray(data.features)
  ) {
    fail(
      "root must be a top-level array of features, not an object wrapper like {\"features\":[...]}. Use [{ \"id\": \"F1\", \"description\": \"...\", \"steps\": [\"...\"], \"passes\": false }]",
    );
  }
  fail("root must be a non-empty array");
}

if (data.length === 0) {
  fail("root must be a non-empty array");
}

const seenIds = new Set();
let passingCount = 0;

for (let index = 0; index < data.length; index += 1) {
  const item = data[index];
  const label = `item ${index}`;

  if (!isPlainObject(item)) {
    fail(`${label} must be a non-null plain object`);
  }

  if (!isNonEmptyString(item.id)) {
    fail(`${label} id must be a non-empty string`);
  }

  if (seenIds.has(item.id)) {
    fail(`duplicate id: ${item.id}`);
  }
  seenIds.add(item.id);

  if (!isNonEmptyString(item.description)) {
    fail(`${label} description must be a non-empty string`);
  }

  if (!Array.isArray(item.steps) || item.steps.length === 0) {
    fail(`${label} steps must be a non-empty array of non-empty strings`);
  }

  for (let stepIndex = 0; stepIndex < item.steps.length; stepIndex += 1) {
    if (!isNonEmptyString(item.steps[stepIndex])) {
      fail(`${label} steps[${stepIndex}] must be a non-empty string`);
    }
  }

  if (item.ui_steps !== undefined) {
    if (!Array.isArray(item.ui_steps)) {
      fail(`${label} ui_steps must be an array when present`);
    }
    for (let uiIndex = 0; uiIndex < item.ui_steps.length; uiIndex += 1) {
      const uiStep = item.ui_steps[uiIndex];
      if (!isPlainObject(uiStep) || !isNonEmptyString(uiStep.action)) {
        fail(`${label} ui_steps[${uiIndex}] must be an object with a non-empty action`);
      }
    }
  }

  if (typeof item.passes !== "boolean") {
    fail(`${label} passes must be a boolean`);
  }

  if (item.passes) {
    passingCount += 1;
  }
}

console.log(`OK: ${passingCount}/${data.length} features passing`);
process.exit(0);
