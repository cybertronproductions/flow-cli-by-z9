#!/usr/bin/env node
"use strict";

const path = require("node:path");
const { chromium } = require("playwright-core");
const { DEFAULT_CDP_URL, parseArgs, readJson, isFlowProjectHomeUrl, isFlowProjectUrl, isFlowUrl } = require("../src/common");
const { attachReferenceMedia, promptBox, visible } = require("../src/flow-reference-attachments");

async function flowPage(browser) {
  const pages = browser.contexts().flatMap((context) => context.pages());
  const page = pages.find((candidate) => isFlowProjectHomeUrl(candidate.url()))
    || pages.find((candidate) => isFlowProjectUrl(candidate.url()))
    || pages.find((candidate) => isFlowUrl(candidate.url()));
  if (page) return page;
  throw new Error("flow_project_not_open: open a Flow project in the dedicated Chrome window");
}

async function ensureAgent(page) {
  for (let i = 0; i < 4 && await page.locator(".cdk-overlay-backdrop-showing").count(); i++) {
    await page.keyboard.press("Escape").catch(() => {});
    await page.waitForTimeout(300);
  }
  const currentBody = await page.locator("body").innerText().catch(() => "");
  if (/O que voc.*quer (?:fazer|criar)\?|What do you want to create\?/i.test(currentBody)) return;
  // UI unificada (2026-12-17): o composer já é o Agente ("Nova conversa"). Comando direto (/image, /video,
  // /animate) aparece como chip: tira o chip e o texto vai para o Agente.
  const chip = page.locator("flow-direct-command-chip").first();
  if (await visible(chip)) {
    const remove = chip.getByRole("button", { name: /Remover comando|Remove command/i }).first();
    if (await visible(remove)) await remove.click(); else await chip.locator("button").first().click();
    await chip.waitFor({ state: "hidden", timeout: 5000 }).catch(() => {});
  }
  if (await visible(page.locator('button.agent-settings-button, button[aria-label*="Agent settings"]').first())) return;
  const button = page.getByRole("button", { name: /Instruções para o agente|Agent instructions|^(Agente|Agent)$/i }).last();
  if (!await visible(button)) throw new Error("agent_toggle_not_found");
  const pressed = await button.getAttribute("aria-pressed");
  const state = await button.getAttribute("data-state");
  if (pressed === "true" || state === "on" || state === "checked") return;
  const background = await button.evaluate((element) => getComputedStyle(element).backgroundColor).catch(() => "");
  const rgb = background.match(/\d+/g)?.slice(0, 3).map(Number) || [];
  if (rgb.length === 3 && rgb.reduce((sum, value) => sum + value, 0) / 3 > 180) return;
  await button.click({ timeout: 10000 });
  await page.waitForTimeout(1000);
}

async function sendText(page, text) {
  const box = await promptBox(page);
  await box.click();
  await box.fill(text);
  const send = page.getByRole("button", { name: /Iniciar geração|Start generation|Enviar|Send|Submit/i }).last();
  if (await visible(send)) await send.click({ timeout: 10000 });
  else await page.keyboard.press("Enter");
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.ping && !args.job) {
    console.log("Usage: flow-forge agent-send --ping | --job agent-job.json --execute --approve-agent-actions");
    process.exit(1);
  }
  const ping = args.ping === "true";
  const job = args.job ? readJson(path.resolve(args.job)) : null;
  if (!ping && job.ready_to_send === false) {
    throw new Error(`job_not_ready_to_send:${job.send_blocked_reason || "preflight_failed"}`);
  }
  if (!ping && args.execute !== "true") {
    console.log(`[DRY] run_id=${job.run_id} scenes=${job.scenes.length} prompt_chars=${job.prompt_chars}`);
    console.log("[SAFE] Add --execute --approve-agent-actions only after reviewing the job and visible Flow credit confirmation settings.");
    return;
  }
  if (!ping && args["approve-agent-actions"] !== "true") throw new Error("agent_action_gate: missing --approve-agent-actions");

  const browser = await chromium.connectOverCDP(args.cdp || DEFAULT_CDP_URL);
  const page = await flowPage(browser);
  if (!ping && job.project_url && new URL(page.url()).pathname !== new URL(job.project_url).pathname) {
    await page.goto(job.project_url, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1200);
  }
  await page.bringToFront();
  await ensureAgent(page);
  if (ping) {
    await sendText(page, "Reply with exactly FLOW_AGENT_READY. Do not generate, edit, rename, archive, upload, or create any media. Do not use any Flow credits.");
    console.log("[OK] Safe Agent ping sent. No media action was requested.");
    return;
  }
  const receipt = await attachReferenceMedia({
    page,
    files: args["skip-references"] === "true" ? [] : (job.reference_media || []),
    runId: job.run_id,
    proofDir: args["reference-proof-dir"]
  });
  if (!receipt.verified) throw new Error("reference_upload_not_verified");
  if (receipt.references.length) console.log(`[REFERENCES] verified=${receipt.references.length} proof=${receipt.screenshot}`);
  await sendText(page, job.agent_prompt);
  console.log(`[SENT] run_id=${job.run_id} scenes=${job.scenes.length} expected_assets=${job.expected_assets.length}`);
  console.log("[GATE] If Flow asks to spend credits, the run remains pending until the operator approves in the UI.");
}

main().catch((error) => { console.error(`[FAIL] ${error.stack || error.message}`); process.exit(1); });
