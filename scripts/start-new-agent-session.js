#!/usr/bin/env node
"use strict";

const { chromium } = require("playwright-core");
const { DEFAULT_CDP_URL, parseArgs, flowProjectId } = require("../src/common");

// UI unificada (2026-12-17): conversa nova = botão "+" de "Conversas" na barra lateral (aria "Nova conversa",
// texto "add"). O rótulo "Nova conversa" do composer é só o seletor de conversas e abre um menu: não clicar nele.
async function clickNewConversation(page) {
  const plus = page.getByRole("button", { name: /^(Nova conversa|New conversation)$/i }).filter({ hasText: /^\s*add\s*$/ }).first();
  if (!await plus.isVisible().catch(() => false)) return false;
  await plus.click();
  await page.waitForTimeout(1200);
  if (await page.locator(".cdk-overlay-backdrop-showing").count()) await page.keyboard.press("Escape").catch(() => {});
  return true;
}

async function startNewAgentSession(page) {
  const projectId = flowProjectId(page.url());
  if (projectId && /\/edit(?:\/|$)/i.test(new URL(page.url()).pathname)) {
    await page.goto(`${new URL(page.url()).origin}/project/${projectId}`, {
      waitUntil: "domcontentloaded",
      timeout: 30000
    });
  }
  if (/\/tools(?:[?#]|$)/i.test(page.url())) {
    await page.goto(page.url().replace(/\/tools(?:[?#].*)?$/i, ""), {
      waitUntil: "domcontentloaded",
      timeout: 30000
    });
  }
  await page.waitForLoadState("domcontentloaded").catch(() => {});
  await page.waitForTimeout(250);
  if (await clickNewConversation(page)) return { started: true, mode: "nova_conversa", url: page.url() };
  let newSession = page.getByRole("button", { name: /Nova sess.*o|New session/i }).last();
  if (!await newSession.isVisible().catch(() => false)) {
    const agentTab = page.getByRole("button", { name: /^Agente$|^Agent$/i }).last();
    if (await agentTab.isVisible().catch(() => false)) {
      const pressed = await agentTab.getAttribute("aria-pressed");
      if (pressed !== "true") await agentTab.click({ force: true });
      const agentDeadline = Date.now() + 30000;
      while (Date.now() < agentDeadline) {
        const body = await page.locator("body").innerText().catch(() => "");
        if (/Instru[cç][oõ]es (?:para o |do )?agente|Agent Instructions/i.test(body)) break;
        await page.waitForTimeout(750);
      }
      const openAgent = page.locator("button").filter({ hasText: /expand_content\s*(?:Abrir|Open)/i }).last();
      if (await openAgent.isVisible().catch(() => false)) {
        await openAgent.click({ force: true, timeout: 5000 }).catch(() => {});
        await page.waitForTimeout(1000);
      }
      newSession = page.getByRole("button", { name: /Nova sess.*o|New session/i }).last();
    }
  }
  if (!await newSession.isVisible().catch(() => false)) {
    const body = await page.locator("body").innerText().catch(() => "");
    const agentComposerReady = /Instru[cç][oõ]es (?:para o |do )?agente|Agent Instructions/i.test(body)
      && /O que voc[eê] quer criar\?|What do you want to create\?/i.test(body);
    if (agentComposerReady) {
      return { started: true, mode: "current_blank_agent_composer", url: page.url() };
    }
    for (const composer of [
      page.locator('[role="textbox"][contenteditable="true"]').last(),
      page.locator('div[contenteditable="true"]').last(),
      page.locator('textarea:not(.g-recaptcha-response)').last()
    ]) {
      if (!await composer.isVisible().catch(() => false)) continue;
      const value = await composer.inputValue().catch(() => composer.innerText().catch(() => ""));
      const normalized = String(value || "").replace(/\uFEFF/g, "").trim();
      if (!normalized || /^(?:O que você quer criar\?|What do you want to create\?)$/i.test(normalized)) {
        return { started: true, mode: "current_blank_composer", url: page.url() };
      }
    }
    throw new Error("new_agent_session_control_not_visible");
  }
  await newSession.click({ force: true });
  await page.waitForTimeout(1500);
  const clearPrompt = page.getByRole("button", { name: /Apagar comando|Clear prompt/i }).last();
  if (await clearPrompt.isVisible().catch(() => false)) {
    await clearPrompt.click({ force: true });
    await page.waitForTimeout(300);
  }
  return { started: true, url: page.url() };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const browser = await chromium.connectOverCDP(args.cdp || DEFAULT_CDP_URL);
  try {
    const page = browser.contexts().flatMap((context) => context.pages())
      .find((candidate) => /\/project\//i.test(candidate.url()));
    if (!page) throw new Error("flow_project_not_open");
    console.log(JSON.stringify(await startNewAgentSession(page)));
  } finally {
    await browser.close();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`[FAIL] ${error.stack || error.message}`);
    process.exit(1);
  });
}

module.exports = { clickNewConversation, startNewAgentSession };
