import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = mkdtempSync(join(tmpdir(), "setup-reuse-"));
const source = join(dir, "source");
const target = join(dir, "target");
const script = fileURLToPath(new URL("./setup-worktree.mjs", import.meta.url));
try {
  mkdirSync(join(source, "node_modules"), { recursive: true });
  mkdirSync(target);
  writeFileSync(join(source, "pnpm-lock.yaml"), "lockfileVersion: 9\n");
  writeFileSync(join(target, "pnpm-lock.yaml"), "lockfileVersion: 9\n");
  writeFileSync(join(source, "node_modules", "module.txt"), "cached");
  const result = spawnSync(process.execPath, [script], { cwd: target, encoding: "utf8",
    env: { ...process.env, TARGET_DIR: target, HARNESS_REUSE_FROM: source, HARNESS_REUSE_NODE_MODULES: "1" } });
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  assert.match(result.stdout, /reused node_modules/);
  assert.equal(readFileSync(join(target, "node_modules", "module.txt"), "utf8"), "cached");
  assert.equal(existsSync(join(source, "node_modules", "module.txt")), true);
  console.log("setup reuse: OK");
} finally {
  rmSync(dir, { recursive: true, force: true });
}
