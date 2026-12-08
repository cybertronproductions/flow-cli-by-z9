#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { DEFAULT_CDP_PORT, DEFAULT_CDP_URL, DEFAULT_FLOW_URL, dataDir, parseArgs, ensureDir, findBrowser, isFlowUrl } = require("../src/common");

async function cdpIsOpen() {
  try {
    const response = await fetch(`${DEFAULT_CDP_URL}/json/version`, { signal: AbortSignal.timeout(1500) });
    return response.ok;
  } catch { return false; }
}

async function flowIsOpen() {
  try {
    const response = await fetch(`${DEFAULT_CDP_URL}/json/list`, { signal: AbortSignal.timeout(1500) });
    return response.ok && (await response.json()).some((target) => isFlowUrl(target.url));
  } catch { return false; }
}

async function waitForFlow(timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await flowIsOpen()) return true;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return false;
}

function savedProfileDir() {
  try {
    const raw = fs.readFileSync(path.join(os.homedir(), ".flow-cli-by-z9.json"), "utf8").replace(/^\uFEFF/, "");
    const config = JSON.parse(raw);
    return config.profile_dir || null;
  } catch {
    return null;
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (await cdpIsOpen() && await flowIsOpen()) {
    console.log(`[OK] Flow browser already available at ${DEFAULT_CDP_URL}`);
    return;
  }
  const browser = findBrowser(args.browser || process.env.FLOW_BROWSER || "chrome");
  if (!browser) throw new Error("No supported browser found. Install Chrome or Edge, or set FLOW_CHROME_PATH.");
  const profileDir = ensureDir(path.resolve(args.profile || process.env.FLOW_PROFILE_DIR || savedProfileDir() || dataDir(`${browser.name}-profile`)));
  const url = args.url || DEFAULT_FLOW_URL;
  const headless = args.headless === "true";
  const browserArgs = [
    `--user-data-dir=${profileDir}`,
    `--remote-debugging-port=${DEFAULT_CDP_PORT}`,
    `--remote-allow-origins=${DEFAULT_CDP_URL}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--lang=pt-BR",
    // Janela do Flow coberta por outros apps continua renderizando (senão o clique da CLI trava).
    "--disable-backgrounding-occluded-windows",
    "--disable-renderer-backgrounding",
    "--disable-background-timer-throttling",
    "--disable-features=CalculateNativeWinOcclusion",
    url
  ];
  // Headless abre 800x600 por padrão e o layout do Flow esconde os controles do composer.
  if (headless) browserArgs.unshift("--headless=new", "--disable-gpu", "--window-size=1920,1080");
  const child = spawn(browser.path, browserArgs, {
    detached: true,
    stdio: "ignore",
    windowsHide: headless
  });
  child.unref();
  if (args["wait-for-flow"] === "true" && !await waitForFlow()) {
    throw new Error(`Flow did not become ready at ${DEFAULT_CDP_URL}`);
  }
  console.log(`[OPEN] browser=${browser.name} mode=${headless ? "headless" : "visible"}`);
  console.log(`[OPEN] profile=${profileDir}`);
  console.log(`[OPEN] cdp=${DEFAULT_CDP_URL}`);
  console.log("[ACTION] Sign in to Google Flow in this dedicated window once, then keep it open.");
}

main().catch((error) => { console.error(`[FAIL] ${error.message}`); process.exit(1); });
