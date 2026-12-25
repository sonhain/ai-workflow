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

  const VALID_KINDS = new Set(["unit", "integration", "ui"]);
  const kind = item.kind ?? "unit";
  if (item.kind !== undefined && (!isNonEmptyString(item.kind) || !VALID_KINDS.has(item.kind))) {
    fail(`${label} kind must be one of: unit, integration, ui`);
  }

  if (item.profile !== undefined && !isNonEmptyString(item.profile)) {
    fail(`${label} profile must be a non-empty string when present`);
  }

  if (item.requires !== undefined) {
    if (!isPlainObject(item.requires)) {
      fail(`${label} requires must be a plain object when present`);
    }
    if (item.requires.os !== undefined && !isNonEmptyString(item.requires.os)) {
      fail(`${label} requires.os must be a non-empty string when present`);
    }
    if (item.requires.binaries !== undefined) {
      if (!Array.isArray(item.requires.binaries)) {
        fail(`${label} requires.binaries must be an array of non-empty strings`);
      }
      for (let binIndex = 0; binIndex < item.requires.binaries.length; binIndex += 1) {
        if (!isNonEmptyString(item.requires.binaries[binIndex])) {
          fail(`${label} requires.binaries[${binIndex}] must be a non-empty string`);
        }
      }
    }
  }

  for (const field of ["contract_steps", "acceptance_steps"]) {
    if (item[field] !== undefined) {
      if (!Array.isArray(item[field])) {
        fail(`${label} ${field} must be an array of non-empty strings when present`);
      }
      for (let sIndex = 0; sIndex < item[field].length; sIndex += 1) {
        if (!isNonEmptyString(item[field][sIndex])) {
          fail(`${label} ${field}[${sIndex}] must be a non-empty string`);
        }
      }
    }
  }

  if (item.needs_human !== undefined && typeof item.needs_human !== "boolean") {
    fail(`${label} needs_human must be a boolean when present`);
  }
  const needsHuman = item.needs_human ?? false;

  if ((kind === "integration" || kind === "ui") && (!Array.isArray(item.acceptance_steps) || item.acceptance_steps.length === 0)) {
    fail(`${label} (${kind}) must define a non-empty acceptance_steps array`);
  }

  const allStepLists = [
    item.steps,
    ...(Array.isArray(item.contract_steps) ? [item.contract_steps] : []),
    ...(Array.isArray(item.acceptance_steps) ? [item.acceptance_steps] : []),
  ];
  const hasManualStep = allStepLists.some((list) =>
    list.some((step) => step.trim().startsWith("MANUAL:")),
  );
  if (hasManualStep && needsHuman !== true) {
    fail(`${label} has a MANUAL: step and must set needs_human: true`);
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
