import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";

const featureId = process.env.FEATURE_ID;
const todoFile = join(mkdtempSync(join(tmpdir(), "todo-eval-")), "todos.json");

function verdict(kind, reason) {
  console.log(JSON.stringify({ verdict: kind, reason }));
  rmSync(join(todoFile, ".."), { recursive: true, force: true });
  process.exit(0);
}

function runTodo(args) {
  return spawnSync(process.execPath, ["src/todo.mjs", ...args], {
    encoding: "utf8",
    env: { ...process.env, TODO_FILE: todoFile },
  });
}

function commandOnPath(name) {
  const pathValue = process.env.PATH ?? "";
  const extensions = process.platform === "win32" ? ["", ".exe", ".cmd", ".bat"] : [""];
  for (const dir of pathValue.split(delimiter)) {
    if (!dir) {
      continue;
    }
    for (const ext of extensions) {
      if (existsSync(join(dir, `${name}${ext}`))) {
        return true;
      }
    }
  }
  return false;
}

function makefileHasVerify() {
  const makefile = existsSync("Makefile")
    ? "Makefile"
    : existsSync("makefile")
      ? "makefile"
      : null;
  if (!makefile) {
    return false;
  }
  const text = readFileSync(makefile, "utf8");
  return /^verify\s*:/m.test(text);
}

function packageHasTestScript() {
  if (!existsSync("package.json")) {
    return false;
  }
  try {
    const pkg = JSON.parse(readFileSync("package.json", "utf8"));
    return typeof pkg?.scripts?.test === "string" && pkg.scripts.test.trim() !== "";
  } catch {
    return false;
  }
}

function describeSpawnFailure(result, commandName) {
  if (result.error?.code === "ENOENT" || result.status === null) {
    return `command not found: ${commandName}`;
  }
  return `${commandName} exited ${result.status}`;
}

function runCheck(command, args, commandName) {
  const result = spawnSync(command, args, { encoding: "utf8" });
  if (result.status !== 0) {
    verdict("FAIL", describeSpawnFailure(result, commandName));
  }
}

function runShellCheck(commandLine, commandName) {
  const result = spawnSync(commandLine, {
    encoding: "utf8",
    shell: true,
  });
  if (result.status !== 0) {
    verdict("FAIL", describeSpawnFailure(result, commandName));
  }
}

function runReadOnlyChecks() {
  const override = process.env.HARNESS_CHECK_CMD?.trim();
  if (override) {
    runShellCheck(override, override);
  } else if (existsSync("verify.mjs")) {
    runCheck(process.execPath, ["verify.mjs"], "node verify.mjs");
  } else if (commandOnPath("make") && makefileHasVerify()) {
    runCheck("make", ["verify"], "make");
  } else if (packageHasTestScript()) {
    runCheck("npm", ["test"], "npm");
  } else {
    console.error(
      "note: no project check command found (set HARNESS_CHECK_CMD, or add verify.mjs / make verify / npm test); skipping",
    );
  }

  if (existsSync("scripts/check-test-integrity.sh")) {
    const integrity = spawnSync("bash", ["scripts/check-test-integrity.sh"], {
      encoding: "utf8",
    });
    if (integrity.status !== 0) {
      verdict("FAIL", describeSpawnFailure(integrity, "bash"));
    }
  }
}

if (!featureId) {
  verdict("FAIL", "FEATURE_ID is missing");
}

runReadOnlyChecks();

if (featureId === "F1") {
  const added = runTodo(["add", "Buy milk"]);
  if (added.status !== 0) {
    verdict("FAIL", `add exited ${added.status}`);
  }
  const listed = runTodo(["list"]);
  if (listed.status !== 0 || !listed.stdout.includes("Buy milk")) {
    verdict("FAIL", "list did not show the new todo title");
  }
  const empty = runTodo(["add", ""]);
  const blank = runTodo(["add", "   "]);
  if (empty.status !== 1 || blank.status !== 1) {
    verdict("FAIL", "empty or whitespace title was accepted");
  }
  verdict("PASS", "add stores a title and rejects empty input");
}

if (featureId === "F2") {
  const added = runTodo(["add", "Buy milk"]);
  if (added.status !== 0) {
    verdict("FAIL", `add exited ${added.status}`);
  }
  const listed = runTodo(["list"]);
  if (listed.status !== 0 || !/\d+\s+\[[ x]\]\s+Buy milk/.test(listed.stdout)) {
    verdict("FAIL", "list did not print id, title, and done status");
  }
  verdict("PASS", "list prints id, title, and done status");
}

if (featureId === "F3") {
  const added = runTodo(["add", "Buy milk"]);
  if (added.status !== 0) {
    verdict("FAIL", `add exited ${added.status}`);
  }
  const done = runTodo(["done", "1"]);
  if (done.status !== 0) {
    verdict("FAIL", `done exited ${done.status}`);
  }
  const listed = runTodo(["list"]);
  if (listed.status !== 0 || !listed.stdout.includes("[x] Buy milk")) {
    verdict("FAIL", "list did not show the todo as done");
  }
  verdict("PASS", "done marks the todo complete");
}

verdict("FAIL", `unknown FEATURE_ID ${featureId}`);
