import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const uiCheckPath = join(scriptDir, "ui-check.mjs");
const tempRoot = mkdtempSync(join(tmpdir(), "ui-check-"));

function playwrightAvailable(projectDir) {
  const require = createRequire(join(projectDir, "noop.js"));
  for (const name of ["playwright", "@playwright/test"]) {
    try {
      require.resolve(name);
      return true;
    } catch {
      // Continue.
    }
  }
  return false;
}

try {
  {
    const result = spawnSync(process.execPath, [uiCheckPath], {
      encoding: "utf8",
      cwd: tempRoot,
      env: {
        ...process.env,
        TARGET_DIR: tempRoot,
        HARNESS_APP_CMD: "node -e \"require('http').createServer((req,res)=>res.end('ok')).listen(0)\"",
        HARNESS_APP_URL: "http://127.0.0.1:9",
      },
    });
    assert.equal(result.status, 0, result.stderr || result.stdout);
    const line = result.stdout.trim().split("\n").at(-1);
    const parsed = JSON.parse(line);
    assert.equal(parsed.verdict, "FAIL");
    assert.ok(parsed.reason.includes("npm i -D @playwright/test && npx playwright install chromium"), parsed.reason);
  }

  if (playwrightAvailable(tempRoot) || playwrightAvailable(process.cwd())) {
    const serverPath = join(tempRoot, "server.mjs");
    writeFileSync(
      serverPath,
      `import { createServer } from "node:http";
const server = createServer((req, res) => {
  res.writeHead(200, { "content-type": "text/html" });
  res.end("<html><body><h1>Hello UI</h1></body></html>");
});
server.listen(4177, "127.0.0.1");
`,
    );
    const child = spawn(process.execPath, [serverPath], { stdio: "ignore" });
    try {
      const result = spawnSync(process.execPath, [uiCheckPath, "--steps", JSON.stringify([
        { action: "goto", url: "/" },
        { action: "expectText", text: "Hello UI" },
      ])], {
        encoding: "utf8",
        cwd: tempRoot,
        env: {
          ...process.env,
          TARGET_DIR: playwrightAvailable(tempRoot) ? tempRoot : process.cwd(),
          HARNESS_APP_CMD: `node ${JSON.stringify(serverPath)}`,
          HARNESS_APP_URL: "http://127.0.0.1:4177",
        },
      });
      assert.equal(result.status, 0, result.stderr || result.stdout);
      const parsed = JSON.parse(result.stdout.trim().split("\n").at(-1));
      assert.equal(parsed.verdict, "PASS", parsed.reason);
    } finally {
      child.kill("SIGKILL");
    }
  } else {
    console.log("SKIP: Playwright is not installed; ui-check smoke skipped");
  }

  console.log("OK: all ui-check tests passed");
} finally {
  rmSync(tempRoot, { recursive: true, force: true });
}
