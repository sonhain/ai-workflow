import { readFileSync } from "node:fs";

// Windows PowerShell Set-Content -Encoding utf8 writes a UTF-8 BOM.
// JSON.parse rejects that leading U+FEFF, so strip it before parsing.
export function parseJsonText(raw) {
  const text = String(raw ?? "");
  return JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
}

export function readJsonFile(path) {
  return parseJsonText(readFileSync(path, "utf8"));
}

export function isParallelContract(path) {
  const features = readJsonFile(path);
  return Array.isArray(features) &&
    features.every((feature) => Array.isArray(feature.depends_on) && Array.isArray(feature.files));
}
