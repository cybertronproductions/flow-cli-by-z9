#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const { spawnSync } = require("node:child_process");
const {
  ROOT,
  DEFAULT_CDP_URL,
  DEFAULT_DOWNLOAD_DIR,
  DEFAULT_REPORT_DIR,
  ensureDir,
  findBrowser
} = require("../src/common");

function ok(label, detail = "") {
  console.log(`[OK] ${label}${detail ? ` - ${detail}` : ""}`);
}

function warn(label, detail = "") {
  console.log(`[WARN] ${label}${detail ? ` - ${detail}` : ""}`);
}

function fail(label, detail = "") {
  console.log(`[FAIL] ${label}${detail ? ` - ${detail}` : ""}`);
  process.exitCode = 1;
}

function checkNode() {
  const major = Number.parseInt(process.versions.node.split(".")[0], 10);
  if (major >= 22) ok("Node.js", process.version);
  else fail("Node.js", `requires >=22, found ${process.version}`);
}

function checkBrowser() {
  const browser = findBrowser();
  if (browser) ok(`Browser (${browser.name})`, browser.path);
  else fail("Chromium browser", "Chrome or Edge not found (or set FLOW_CHROME_PATH)");
}

function checkFfmpeg() {
  for (const tool of ["ffmpeg", "ffprobe"]) {
    const result = spawnSync(tool, ["-version"], { windowsHide: true });
    if (result.status === 0) ok(tool);
    else warn(tool, "not in PATH; video QA needs it. Install: winget install Gyan.FFmpeg");
  }
}

function checkPlaywright() {
  try {
    require.resolve("playwright-core", { paths: [ROOT] });
    ok("Playwright package");
  } catch {
    fail("Playwright package", "run npm install");
  }
}

function checkFolders() {
  ok("Download folder", ensureDir(DEFAULT_DOWNLOAD_DIR));
  ok("Report folder", ensureDir(DEFAULT_REPORT_DIR));
}

function checkGitignore() {
  const file = `${ROOT}/.gitignore`;
  if (!fs.existsSync(file)) return; // instalação pelo npm não leva o .gitignore
  const gitignore = fs.readFileSync(file, "utf8");
  const missing = ["reports/", "downloads/", "runtime/", "*.har"].filter((entry) => !gitignore.includes(entry));
  if (missing.length === 0) ok(".gitignore", "runtime artifacts blocked");
  else warn(".gitignore", `missing: ${missing.join(", ")}`);
}

function checkCdp() {
  const result = spawnSync("powershell.exe", [
    "-NoProfile",
    "-Command",
    `try { $r=Invoke-WebRequest -UseBasicParsing -Uri '${DEFAULT_CDP_URL}/json/version' -TimeoutSec 1; Write-Output $r.StatusCode; exit 0 } catch { exit 1 }`
  ], { encoding: "utf8", windowsHide: true });
  if (result.status === 0 && result.stdout.includes("200")) ok("Browser CDP", DEFAULT_CDP_URL);
  else warn("Browser CDP", `not open. Run: flow-z9 login`);
}

console.log("FLOW CLI BY Z9 doctor");
console.log(`Repo: ${ROOT}`);
console.log("");
checkNode();
checkBrowser();
checkPlaywright();
checkFfmpeg();
checkFolders();
checkGitignore();
checkCdp();
