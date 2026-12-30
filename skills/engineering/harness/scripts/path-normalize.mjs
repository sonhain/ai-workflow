#!/usr/bin/env node
// Shared path comparison for Git Bash, Windows, and POSIX forms.

import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

export function toComparablePath(input) {
  let text = String(input ?? "").trim();
  if (!text) {
    return "";
  }

  text = text.replace(/\\/g, "/");

  const gitBashDrive = text.match(/^\/([A-Za-z])\/(.*)$/);
  if (gitBashDrive) {
    text = `${gitBashDrive[1]}:/${gitBashDrive[2]}`;
  } else if (/^\/([A-Za-z])$/.test(text)) {
    text = `${text[1]}:/`;
  }

  let drivePath = /^[A-Za-z]:(\/|$)/.test(text);
  if (drivePath) {
    text = text[0].toLowerCase() + text.slice(1);
  }

  const canTouchFilesystem = process.platform === "win32" || !drivePath;
  if (canTouchFilesystem) {
    try {
      text = realpathSync.native(text).replace(/\\/g, "/");
    } catch {
      try {
        text = resolve(text).replace(/\\/g, "/");
      } catch {
        // Keep the separator-normalized form when the path cannot be resolved.
      }
    }
  }

  drivePath = /^[A-Za-z]:(\/|$)/.test(text);
  if (text.length > 1 && text.endsWith("/")) {
    text = text.slice(0, -1);
  }

  if (process.platform === "win32" || drivePath) {
    return text.toLowerCase();
  }
  return text;
}

export function samePath(left, right) {
  return toComparablePath(left) === toComparablePath(right);
}

function isCli() {
  if (!process.argv[1]) {
    return false;
  }
  return import.meta.url === pathToFileURL(process.argv[1]).href;
}

if (isCli()) {
  const [mode, left, right] = process.argv.slice(2);
  if (mode === "--same" && left !== undefined && right !== undefined) {
    process.exit(samePath(left, right) ? 0 : 1);
  }
  if (mode === "--print" && left !== undefined) {
    process.stdout.write(`${toComparablePath(left)}\n`);
    process.exit(0);
  }
  console.error("ERROR: usage: path-normalize.mjs --same <a> <b> | --print <path>");
  process.exit(1);
}
