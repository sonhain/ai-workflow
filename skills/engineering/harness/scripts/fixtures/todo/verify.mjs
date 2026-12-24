import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

if (!existsSync("src/todo.mjs")) {
  console.log("todo fixture: no implementation yet");
  process.exit(0);
}

const check = spawnSync(process.execPath, ["--check", "src/todo.mjs"], {
  encoding: "utf8",
  stdio: "inherit",
});

if (check.error || check.status === null) {
  console.error("command not found: node");
  process.exit(1);
}

process.exit(check.status);
