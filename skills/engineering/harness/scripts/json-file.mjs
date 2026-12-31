import { readFileSync, writeFileSync } from "node:fs";

// Windows PowerShell Set-Content -Encoding utf8 writes a UTF-8 BOM.
// JSON.parse rejects that leading U+FEFF, so strip it before parsing.
export function parseJsonText(raw) {
  const text = String(raw ?? "");
  return JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
}

export function readJsonFile(path) {
  return parseJsonText(readFileSync(path, "utf8"));
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * Normalize a features.json contract.
 * - Legacy single-feature (or test) files may still be a top-level array.
 * - Multi-feature contracts use { features, invariants }.
 */
export function readContract(path) {
  const data = readJsonFile(path);
  if (Array.isArray(data)) {
    return { features: data, invariants: [], rootWasArray: true };
  }
  if (isPlainObject(data) && Array.isArray(data.features)) {
    return {
      features: data.features,
      invariants: Array.isArray(data.invariants) ? data.invariants : [],
      rootWasArray: false,
    };
  }
  const error = new Error(
    "features.json root must be a feature array or {\"features\":[...],\"invariants\":[...]}",
  );
  error.code = "CONTRACT_SHAPE";
  throw error;
}

export function writeContract(path, { features, invariants = [], rootWasArray = false }) {
  if (rootWasArray && (!invariants || invariants.length === 0)) {
    writeFileSync(path, `${JSON.stringify(features, null, 2)}\n`);
    return;
  }
  writeFileSync(
    path,
    `${JSON.stringify({ features, invariants: invariants ?? [] }, null, 2)}\n`,
  );
}

export function isParallelContract(path) {
  const { features } = readContract(path);
  return Array.isArray(features) &&
    features.every((feature) => Array.isArray(feature.depends_on) && Array.isArray(feature.files));
}
