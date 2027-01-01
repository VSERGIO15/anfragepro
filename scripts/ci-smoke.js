#!/usr/bin/env node
"use strict";

const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const port = 43127;
const baseUrl = `http://127.0.0.1:${port}`;
const dataFile = path.join(__dirname, "..", "data.json");
const hadDataFile = fs.existsSync(dataFile);
const child = spawn(process.execPath, ["server.js"], {
  cwd: path.join(__dirname, ".."),
  env: {
    ...process.env,
    NODE_ENV: "test",
    PORT: String(port),
    SESSION_SECRET: "ci-smoke-test-secret-not-for-production",
    DATABASE_URL: ""
  },
  stdio: ["ignore", "pipe", "pipe"]
});

let output = "";
child.stdout.on("data", chunk => { output += chunk.toString(); });
child.stderr.on("data", chunk => { output += chunk.toString(); });

async function waitForHealth() {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`Server exited early (code ${child.exitCode}).\\n${output}`);
    }
    try {
      const response = await fetch(`${baseUrl}/health`);
      if (response.ok) {
        const body = await response.json();
        if (body.ok !== true || body.service !== "AnfragePro") {
          throw new Error(`Unexpected health response: ${JSON.stringify(body)}`);
        }
        console.log("Smoke test passed: /health reports AnfragePro healthy.");
        return;
      }
    } catch (error) {
      if (error.message.startsWith("Unexpected health response")) throw error;
    }
    await new Promise(resolve => setTimeout(resolve, 300));
  }
  throw new Error(`Server did not become healthy within 20 seconds.\\n${output}`);
}

(async () => {
  try {
    await waitForHealth();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    child.kill("SIGTERM");
    if (!hadDataFile) {
      try { fs.rmSync(dataFile, { force: true }); } catch {}
    }
  }
})();
