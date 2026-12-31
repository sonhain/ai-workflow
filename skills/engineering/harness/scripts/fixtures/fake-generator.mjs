import { spawnSync } from "node:child_process";
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

function fail(reason) {
  console.error(reason);
  process.exit(1);
}

function git(args) {
  const result = spawnSync("git", args, { encoding: "utf8" });
  if (result.status !== 0) {
    fail(result.stderr || result.stdout || `git ${args.join(" ")} failed`);
  }
  return result;
}

const task = process.env.TASK;
if (!task) {
  fail("TASK is required");
}

const featuresPath = join("docs", "specs", `${task}.features.json`);
const statePath = join("docs", "specs", `${task}.state.md`);

const checkDir = mkdtempSync(join(tmpdir(), "todo-gen-"));
const checkFile = join(checkDir, "todos.json");

function runTodo(args) {
  return spawnSync(process.execPath, ["src/todo.mjs", ...args], {
    encoding: "utf8",
    env: { ...process.env, TODO_FILE: checkFile },
  });
}

function todoSource({ rejectEmpty, richList, withDone }) {
  const emptyCheck = rejectEmpty
    ? `  if (title.trim() === "") {
    console.error("ERROR: title must be non-empty");
    process.exit(1);
  }
`
    : "";
  const listLine = richList
    ? '    console.log(`${todo.id} [${todo.done ? "x" : " "}] ${todo.title}`);'
    : "    console.log(todo.title);";
  const doneBlock = withDone
    ? `if (command === "done") {
  const id = Number(args[0]);
  const todos = load();
  const todo = todos.find((item) => item.id === id);
  if (!todo) {
    console.error("ERROR: todo not found");
    process.exit(1);
  }
  todo.done = true;
  save(todos);
  process.exit(0);
}

`
    : "";

  return `import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dataFile = process.env.TODO_FILE ?? join(process.cwd(), "todos.json");

function load() {
  if (!existsSync(dataFile)) {
    return [];
  }
  return JSON.parse(readFileSync(dataFile, "utf8"));
}

function save(todos) {
  writeFileSync(dataFile, \`\${JSON.stringify(todos, null, 2)}\\n\`);
}

const [command, ...args] = process.argv.slice(2);

if (command === "add") {
  const title = args.join(" ");
${emptyCheck}  const todos = load();
  const id = todos.reduce((max, todo) => Math.max(max, todo.id), 0) + 1;
  todos.push({ id, title, done: false });
  save(todos);
  process.exit(0);
}

if (command === "list") {
  for (const todo of load()) {
${listLine}
  }
  process.exit(0);
}

${doneBlock}console.error("ERROR: unknown command");
process.exit(1);
`;
}

const rawContract = JSON.parse(readFileSync(featuresPath, "utf8"));
const features = Array.isArray(rawContract) ? rawContract : (rawContract.features || []);
const progress = readFileSync(statePath, "utf8");
const failing = features.find((feature) => feature.passes === false);
if (!failing) {
  process.exit(0);
}

const round = process.env.LOOP_ROUND ?? "1";
mkdirSync("src", { recursive: true });

if (failing.id === "F1") {
  const sawFail = progress.includes("EVAL FAIL F1:");
  writeFileSync("src/todo.mjs", todoSource({
    rejectEmpty: sawFail,
    richList: false,
    withDone: false,
  }));
  const added = runTodo(["add", "Buy milk"]);
  if (added.status !== 0) {
    fail("F1 add step failed");
  }
  const listed = runTodo(["list"]);
  if (listed.status !== 0 || !listed.stdout.includes("Buy milk")) {
    fail("F1 list step failed");
  }
  if (sawFail) {
    const empty = runTodo(["add", ""]);
    const blank = runTodo(["add", "   "]);
    if (empty.status !== 1 || blank.status !== 1) {
      fail("F1 empty-title check failed");
    }
  }
  git(["add", "src/todo.mjs"]);
  git(["commit", "-m", sawFail
    ? "F1: reject empty todo titles"
    : "F1: add a todo without empty-title check"]);
} else if (failing.id === "F2") {
  writeFileSync("src/todo.mjs", todoSource({
    rejectEmpty: true,
    richList: true,
    withDone: false,
  }));
  runTodo(["add", "Buy milk"]);
  const listed = runTodo(["list"]);
  if (listed.status !== 0 || !/\d+\s+\[[ x]\]\s+Buy milk/.test(listed.stdout)) {
    fail("F2 list step failed");
  }
  git(["add", "src/todo.mjs"]);
  git(["commit", "-m", "F2: list todos with id, title, and done status"]);
} else if (failing.id === "F3") {
  writeFileSync("src/todo.mjs", todoSource({
    rejectEmpty: true,
    richList: true,
    withDone: true,
  }));
  runTodo(["add", "Buy milk"]);
  const done = runTodo(["done", "1"]);
  const listed = runTodo(["list"]);
  if (done.status !== 0 || listed.status !== 0 || !listed.stdout.includes("[x] Buy milk")) {
    fail("F3 done step failed");
  }
  git(["add", "src/todo.mjs"]);
  git(["commit", "-m", "F3: mark a todo done"]);
} else {
  fail(`unsupported feature ${failing.id}`);
}

appendFileSync(
  statePath,
  `Round ${round}: implemented ${failing.id}${failing.id === "F1" && !progress.includes("EVAL FAIL F1:") ? " (empty titles still accepted)" : ""}.\n`,
);
git(["add", statePath]);
git(["commit", "-m", `handoff: ${failing.id} ready for evaluation`]);
rmSync(checkDir, { recursive: true, force: true });
