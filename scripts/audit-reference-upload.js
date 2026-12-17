#!/usr/bin/env node
"use strict";

const path = require("node:path");
const { chromium } = require("playwright-core");
const { DEFAULT_CDP_URL, parseArgs, readJson, isFlowProjectUrl } = require("../src/common");
const { attachReferenceMedia } = require("../src/flow-reference-attachments");
const { clickNewConversation } = require("./start-new-agent-session");

async function startNewSession(page) {
  await page.keyboard.press("Escape").catch(() => {});
  if (await clickNewConversation(page)) return;
  const control = page.getByText(/Nova sess[aã]o|New session/i, { exact: true }).last();
  if (!await control.isVisible().catch(() => false)) throw new Error("new_agent_session_control_not_visible");
  await control.click({ force: true });
  await page.waitForTimeout(1200);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.job || !args.out) throw new Error("Usage: flow-forge reference-audit --job agent-job.json --out runtime/reference-audit [--new-session true]");
  const job = readJson(path.resolve(args.job));
  const files = (job.reference_media || []).map((file) => path.resolve(file));
  if (files.length < 2) throw new Error("reference_audit_requires_at_least_two_files");
  const browser = await chromium.connectOverCDP(args.cdp || DEFAULT_CDP_URL);
  try {
    const page = browser.contexts().flatMap((context) => context.pages())
      .find((candidate) => isFlowProjectUrl(candidate.url()));
    if (!page) throw new Error("flow_project_not_open");
    if (job.project_url && new URL(page.url()).pathname !== new URL(job.project_url).pathname) {
      await page.goto(job.project_url, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(1200);
    }
    if (args["new-session"] === "true") await startNewSession(page);
    const receipt = await attachReferenceMedia({
      page,
      files,
      runId: `${job.run_id || "FLOW"}-AUDIT`,
      proofDir: path.resolve(args.out)
    });
    console.log(JSON.stringify(receipt, null, 2));
    if (!receipt.verified) process.exitCode = 2;
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(`[FAIL] ${error.stack || error.message}`);
  process.exit(1);
});
