import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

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

function runReadOnlyChecks() {
  if (existsSync("Makefile")) {
    const verify = spawnSync("make", ["verify"], { encoding: "utf8" });
    if (verify.status !== 0) {
      verdict("FAIL", `make verify exited ${verify.status}`);
    }
  }
  if (existsSync("scripts/check-test-integrity.sh")) {
    const integrity = spawnSync("bash", ["scripts/check-test-integrity.sh"], {
      encoding: "utf8",
    });
    if (integrity.status !== 0) {
      verdict("FAIL", `check-test-integrity.sh exited ${integrity.status}`);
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
