import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import {
  buildFlowMarkdown,
  escapeMermaidLabel,
  writeFlowDiagram,
} from "./diagram.mjs";
import { contract } from "./test-contract-helpers.mjs";

const script = fileURLToPath(new URL("./diagram.mjs", import.meta.url));
const root = mkdtempSync(join(tmpdir(), "harness-diagram-"));

function feature(id, extra = {}) {
  return {
    id,
    description: extra.description ?? `Feature ${id}`,
    steps: extra.steps ?? [`Verify ${id}`],
    passes: false,
    ...extra,
  };
}

try {
  // --- escape ---
  assert.equal(escapeMermaidLabel('Say "hi"\nand #1 <x>'), "Say 'hi' and ＃1 <x>");
  assert.ok(escapeMermaidLabel("a".repeat(100)).endsWith("…"));

  // --- contract only (parallel + invariant + needs_human) ---
  const featuresOnly = [
    feature("auth", {
      description: "Add login",
      depends_on: [],
      files: ["src/auth/**"],
      needs_human: true,
      steps: ["MANUAL: check SSO"],
    }),
    feature("api", {
      description: "REST handlers",
      depends_on: ["auth"],
      files: ["src/api/**"],
    }),
    feature("ui", {
      description: "Dashboard",
      depends_on: [],
      files: ["src/ui/**"],
    }),
  ];
  const invariants = [
    {
      id: "auth-api-contract",
      description: "api uses auth tokens",
      features: ["auth", "api"],
      test: "node invariants/auth-api.mjs",
    },
  ];
  const md1 = buildFlowMarkdown({
    task: "demo",
    features: featuresOnly,
    invariants,
    status: null,
  });
  assert.match(md1, /```mermaid/);
  assert.match(md1, /f_auth\["auth<br\/>Add login"\]/);
  assert.match(md1, /f_api\["api<br\/>REST handlers"\]/);
  assert.match(md1, /f_ui\["ui<br\/>Dashboard"\]/);
  assert.match(md1, /f_auth --> f_api/);
  assert.match(md1, /f_auth -.->\|"auth-api-contract: api uses auth tokens"\| f_api/);
  assert.match(md1, /class f_auth needsHuman/);
  assert.match(md1, /class gate1 currentStage/);
  assert.match(md1, /gate1\["Gate 1"\]/);
  assert.match(md1, /parallel\["parallel run"\]/);
  assert.match(md1, /merge_queue\["merge queue \+ verify \+ invariants"\]/);
  assert.match(md1, /cleanup\["--cleanup"\]/);
  assert.doesNotMatch(md1, /subgraph legend/);

  // --- with status.json colours ---
  const status = {
    task: "demo",
    features: {
      auth: { state: "merged", failures: 0 },
      api: { state: "running", failures: 0 },
      ui: { state: "pending", failures: 0 },
    },
  };
  const md2 = buildFlowMarkdown({
    task: "demo",
    features: featuresOnly,
    invariants,
    status,
  });
  assert.match(md2, /class f_auth merged/);
  assert.match(md2, /class f_api running/);
  assert.match(md2, /class f_ui pending/);
  assert.match(md2, /class parallel currentStage/);
  assert.match(md2, /subgraph legend \[Legend\]/);
  assert.match(md2, /leg_awaiting\["awaiting_human"\]/);

  // --- special characters in descriptions ---
  const weird = [
    feature("f1", {
      description: 'Timeout <5000ms>; "retry" #1 {x}',
      depends_on: [],
      files: ["a/**"],
    }),
    feature("f2", {
      description: "Wait 2s & retry",
      depends_on: ["f1"],
      files: ["b/**"],
    }),
  ];
  const md3 = buildFlowMarkdown({
    task: "weird",
    features: weird,
    invariants: [
      {
        id: "total-time",
        description: 'total <= timeout; no "hang"',
        features: ["f1", "f2"],
        test: "node t.mjs",
      },
    ],
  });
  // Escaped content: comparisons kept; " and ASCII # in user text replaced.
  assert.match(md3, /Timeout <5000ms>, 'retry' ＃1 \{x\}/);
  assert.match(md3, /-\.->\|"total-time: total <= timeout, no 'hang'"\|/);
  assert.doesNotMatch(md3, /"retry"/);
  assert.match(md3, /＃1/);

  // --- serial (legacy-style deps by order when depends_on/files omitted) ---
  const serialMd = buildFlowMarkdown({
    task: "serial",
    features: [feature("A"), feature("B"), feature("C")],
    invariants: [],
  });
  assert.match(serialMd, /f_A --> f_B/);
  assert.match(serialMd, /f_B --> f_C/);

  // --- legacy single-feature array via writeFlowDiagram ---
  mkdirSync(join(root, "docs", "specs"), { recursive: true });
  writeFileSync(
    join(root, "docs", "specs", "solo.features.json"),
    `${JSON.stringify([feature("only", { description: "One shot" })], null, 2)}\n`,
  );
  const written = writeFlowDiagram({ root, task: "solo" });
  const soloMd = readFileSync(written.out, "utf8");
  assert.match(soloMd, /f_only\["only<br\/>One shot"\]/);
  assert.match(soloMd, /class gate1 currentStage/);
  assert.equal(written.featureCount, 1);

  // --- CLI writes path to stdout ---
  writeFileSync(
    join(root, "docs", "specs", "demo.features.json"),
    `${JSON.stringify(contract(featuresOnly, invariants), null, 2)}\n`,
  );
  mkdirSync(join(root, ".harness"), { recursive: true });
  writeFileSync(join(root, ".harness", "status.json"), `${JSON.stringify(status, null, 2)}\n`);
  const cli = spawnSync(process.execPath, [script, "demo", "--root", root], { encoding: "utf8" });
  assert.equal(cli.status, 0, cli.stderr || cli.stdout);
  const outPath = cli.stdout.trim();
  assert.equal(outPath, join(root, "docs", "specs", "demo.flow.md"));
  const cliMd = readFileSync(outPath, "utf8");
  assert.match(cliMd, /class f_api running/);
  assert.match(cliMd, /f_auth --> f_api/);

  console.log("diagram: OK");
} finally {
  rmSync(root, { recursive: true, force: true });
}
