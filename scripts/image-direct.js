#!/usr/bin/env node
"use strict";

// Geração direta no Flow (Agente desligado). Imagem = modelo que estiver na tela (padrão 2.1) ou --model nano3;
// vídeo só com --max-credits. Gera SEMPRE pela UI do Chrome dedicado (o reCAPTCHA
// Enterprise é da própria página); inventário, saldo e download são por RPC.
// --submit-all envia tudo de uma vez e recolhe cada mídia pelo prompt exato.

const os = require("node:os");
const fs = require("node:fs");
const path = require("node:path");
const { parseArgs, ensureDir, writeJson, timestamp, dataDir, DEFAULT_CDP_URL } = require("../src/common");
const { FLOW_ORIGIN, RPC, generationMedia, withFlow, listMedia, getMediaUrl, downloadSignedMedia, getCredits } = require("../src/flow-http-contract");

const USAGE = 'Usage: flow-forge image-direct (--prompt "..." | --prompt-file f.txt | --prompts lista.json) [--project-id UUID | --new-project] [--aspect 16:9] [--count 1-4] [--kind image|video] [--model "Nano Banana 3"|nano3|pro|lite|"Omni 1.1 Flash"] [--raciocinio Baixo|Médio|Alto|"Muito detalhado"] [--duration 4s] [--resolution 720p] [--max-credits N] [--submit-all [--pace-ms 1000] [--inflight 40] [--pipeline]] [--collect-only] [--out pasta] [--timeout-sec 300] [--dry-run]\n  lista.json: [{"name","prompt","start_media_id"?,"end_media_id"?}] (frames só em vídeo)';
// Atalhos de modelo (2026-12-09): --model nano3 = "Nano Banana 3"; (2026-12-11): --model omni = "Omni 1.2 Flash".
const MODEL_ALIASES = { nano3: "Nano Banana 3", "nano-3": "Nano Banana 3", nanopro: "Nano Banana Pro", pro: "Nano Banana Pro", nano21: "Nano Banana 2.1", "nano-lite": "Nano Banana 2 Lite", lite: "Nano Banana 2 Lite", omni: "Omni 1.2 Flash", omni12: "Omni 1.2 Flash", "omni-flash": "Omni 1.2 Flash", "omni-1.2-flash": "Omni 1.2 Flash" };
const ASPECTS = { image: ["16:9", "4:3", "1:1", "3:4", "9:16"], video: ["16:9", "9:16"] };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const norm = (value) => String(value || "").replace(/\s+/g, " ").trim();
const escapeRe = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const overlay = (page) => page.locator(".cdk-overlay-container");

function loadPrompts(args) {
  const label = (i) => `p${String(i + 1).padStart(2, "0")}`;
  if (args.prompts) {
    const raw = JSON.parse(fs.readFileSync(path.resolve(args.prompts), "utf8").replace(/^﻿/, ""));
    return (Array.isArray(raw) ? raw : raw.prompts).map((item, i) => (typeof item === "string"
      ? { name: label(i), prompt: item }
      : { name: item.name || label(i), prompt: item.prompt, start_media_id: item.start_media_id, end_media_id: item.end_media_id, ref_media_ids: item.ref_media_ids }));
  }
  const prompt = args["prompt-file"] ? fs.readFileSync(path.resolve(args["prompt-file"]), "utf8").replace(/^﻿/, "").trim() : args.prompt;
  if (!prompt || prompt === "true") throw new Error(USAGE);
  return [{ name: args.name || label(0), prompt }];
}

// ponytail: rótulos da UI em pt-BR ; deixe o Flow em pt-BR.
const settingsTrigger = (page) => page.getByRole("button", { name: /Gatilho de configura[çc][õo]es|Settings trigger/i }).first();
const directChip = (page) => page.locator("flow-direct-command-chip").first();
const agentSettingsBtn = (page) => page.locator('button.agent-settings-button, button[aria-label*="Agent settings"]').first();

function directSlashFor({ kind = "image", frames = false } = {}) {
  if (kind === "video" && frames) return { cmd: "/animate", chipRe: /Animar|Animate/i };
  if (kind === "video") return { cmd: "/video", chipRe: /V[ií]deo/i };
  return { cmd: "/image", chipRe: /Imagem|Image/i };
}

async function ensureDirectMode(page, opts = {}) {
  const lang = String(await page.evaluate(() => document.documentElement.lang || "")).toLowerCase();
  if (lang && !lang.startsWith("pt")) throw new Error("ui_language: deixe o Flow em pt-BR (a CLI lê rótulos em português)");
  // Modal esquecido (seletor de frame, popover) bloqueia todo clique: fecha antes de começar.
  const backdrop = page.locator(".cdk-overlay-backdrop-showing").first();
  for (let i = 0; i < 4 && await backdrop.isVisible().catch(() => false); i++) {
    await page.keyboard.press("Escape");
    await backdrop.waitFor({ state: "hidden", timeout: 1500 }).catch(() => {});
  }
  if (await page.getByRole("button", { name: "Iniciar nova sessão" }).isVisible().catch(() => false)) {
    await page.getByRole("button", { name: "Fechar", exact: true }).first().click();
  }
  // UI legada (antes de 2026-12-17): botão toggle "Agente" no composer.
  const agentOn = page.locator('button[aria-pressed="true"]', { hasText: /^\s*Agente\s*$/i });
  if (await agentOn.count()) await agentOn.first().click();

  // Aguarda um dos marcadores do composer (gatilho direto legado, chip de comando direto ou botão do novo Agente).
  const trigger = settingsTrigger(page);
  const chip = directChip(page);
  const agentBtn = agentSettingsBtn(page);
  await Promise.race([
    trigger.waitFor({ state: "visible", timeout: 8000 }).catch(() => {}),
    chip.waitFor({ state: "visible", timeout: 8000 }).catch(() => {}),
    agentBtn.waitFor({ state: "visible", timeout: 8000 }).catch(() => {})
  ]);

  // UI unificada (2026-12-17, "Usar o novo agente do Flow"): geração direta entra por comando /image, /video ou /animate.
  const { cmd, chipRe } = directSlashFor(opts);
  if (await chip.isVisible().catch(() => false)) {
    const chipTxt = norm(await chip.innerText().catch(() => ""));
    if (!chipRe.test(chipTxt)) {
      const rm = chip.getByRole("button", { name: /Remover comando|Remove command/i }).first();
      if (await rm.isVisible().catch(() => false)) await rm.click();
      else await chip.locator("button").first().click();
      await chip.waitFor({ state: "hidden", timeout: 5000 }).catch(() => {});
      await sleep(250);
    }
  }

  if (!(await trigger.isVisible().catch(() => false))) {
    const pm = page.locator(".ProseMirror").last();
    // hasText roda em textContent (sem espaço entre spans: "image/imageGenerate..."), então casa sem \s|$.
    const optRe = new RegExp(escapeRe(cmd), "i");
    for (let attempt = 0; attempt < 3 && !(await trigger.isVisible().catch(() => false)); attempt++) {
      await pm.click();
      await sleep(150);
      const cur = norm(await pm.innerText().catch(() => ""));
      if (cur) {
        await page.keyboard.press("Control+A");
        await page.keyboard.press("Backspace");
        await sleep(150);
      }
      await page.keyboard.type("/", { delay: 40 });
      const opt = overlay(page).locator('[role="option"], [role="menuitem"]').filter({ hasText: optRe }).first();
      const shown = await opt.waitFor({ state: "visible", timeout: 4000 }).then(() => true, () => false);
      if (shown) {
        await opt.click();
        const ready = await trigger.waitFor({ state: "visible", timeout: 6000 }).then(() => true, () => false);
        if (ready) break;
      }
      await page.keyboard.press("Escape").catch(() => {});
      await sleep(250);
    }
  }

  await trigger.waitFor({ state: "visible", timeout: 15000 });
}

// Popover de ajustes é toggle: abre/fecha conferindo o estado, nunca às cegas.
async function setSettingsOpen(page, open) {
  const trigger = settingsTrigger(page);
  const radio = overlay(page).getByRole("radio").first();
  for (let attempt = 0; attempt < 3; attempt++) {
    if ((await radio.isVisible().catch(() => false)) === open) return;
    if (open) await trigger.click(); else await page.keyboard.press("Escape");
    await radio.waitFor({ state: open ? "visible" : "hidden", timeout: 3000 }).catch(() => {});
  }
  if ((await radio.isVisible().catch(() => false)) !== open) throw new Error(`settings_popover_stuck_${open ? "closed" : "open"}`);
}

async function configure(page, { kind, aspect, count, model, duration, resolution, frames, elementos, raciocinio }) {
  const trigger = settingsTrigger(page);
  // Se estiver na UI de comandos diretos (/image, /video, /animate), garante que o chip corresponde a kind+frames.
  if (await directChip(page).isVisible().catch(() => false)) {
    const { chipRe } = directSlashFor({ kind, frames });
    const chipTxt = norm(await directChip(page).innerText().catch(() => ""));
    if (!chipRe.test(chipTxt)) await ensureDirectMode(page, { kind, frames });
  }
  await setSettingsOpen(page, true);
  // O texto do radio gruda o ícone no valor ("crop_16_916:9"), então casa pelo fim.
  const radios = overlay(page).getByRole("radio");
  const pick = (re) => radios.filter({ hasText: re }).first().click({ timeout: 5000 }).catch(async (e) => { const t = await page.locator(".cdk-overlay-container [role=radio], .cdk-overlay-container button, .cdk-overlay-container [role=menuitem]").evaluateAll(es => es.map(x => (x.getAttribute("aria-label")||"") + "|" + x.innerText.replace(/\s+/g," ").slice(0,40))).catch(() => []); throw new Error(`opcao_nao_achada ${re} opcoes=${JSON.stringify(t)}`); });
  // UI legada tem radios Imagem/Vídeo e Frames/Elementos no popover; na UI unificada (2026-12-17) o modo já veio do /image|/video|/animate.
  if ((await radios.filter({ hasText: /(V[ií]deo|Imagem|Video|Image)$/i }).count()) > 0) {
    await pick(kind === "video" ? /V[ií]deo$/i : /Imagem$/i);
    if (kind === "video") {
      if (frames) await pick(/Frames$/i);
      else if (elementos) await pick(/Elementos$/i); // refs em vídeo (inclusive vídeo de referência) só no modo Elementos
    }
  }
  // 2026-12-09: modelo vale pra imagem também (Nano Banana 3 / Pro / 2 Lite / 2.1). O item do menu
  // de imagem começa com emoji ("🍌 Nano Banana 3"), então ignora o que vem antes da primeira letra.
  if (model) {
    const modelBtn = overlay(page).getByRole("button", { name: /Selecionar fam[ií]lia de modelos|Select model family/i }).first();
    const atualModel = norm(await modelBtn.innerText().catch(() => ""));
    if (!new RegExp(`${escapeRe(model)}(\\s|$)`, "i").test(atualModel)) {
      await modelBtn.click();
      await overlay(page).locator('[role="menuitem"], [role="option"]').filter({ hasText: new RegExp(`^[^\\p{L}\\d]*${escapeRe(model)}(\\s|$)`, "iu") }).first().click({ timeout: 5000 }).catch(async (e) => { const t = await page.locator('.cdk-overlay-container [role=menuitem], .cdk-overlay-container [role=option], .cdk-overlay-container button').evaluateAll(es => es.map(x => x.innerText.replace(/\s+/g,' ').slice(0,60))).catch(() => []); throw new Error(`modelo_nao_achado ${model} opcoes=${JSON.stringify(t)}`); });
      await sleep(300);
    }
    const escolhido = norm(await modelBtn.innerText().catch(() => ""));
    if (!new RegExp(`${escapeRe(model)}(\\s|$)`, "i").test(escolhido)) throw new Error(`modelo_nao_aplicado: "${escolhido}" (queria ${model})`);
  }
  if (kind === "image" && resolution) await pick(new RegExp(`^${escapeRe(resolution)}(\\s|$)`, "i")).catch(() => {});
  if (kind === "image" && raciocinio) await overlay(page).locator("[role=radio], button").filter({ hasText: new RegExp(`^\\s*${escapeRe(raciocinio)}\\s*$`, "i") }).first().click({ timeout: 5000 }); // Baixo | Médio | Alto | Muito detalhado
  if (kind === "video") {
    if (resolution) await pick(new RegExp(`^${escapeRe(resolution)}(\\s|$)`, "i")).catch(() => {}); // só o Omni tem 360p/720p ("360p info" na UI)
    if (duration) {
      const slider = overlay(page).locator('input[aria-label="Duração"], input[aria-label="Duration"]').first();
      if (await slider.isVisible().catch(() => false)) {
        // 2026-12-11 (Omni 1.2 Flash): duração virou mat-slider (min=0 -> 3s ... max=12 -> 15s).
        const target = String(duration).trim();
        const curText = async () => {
          const direct = await overlay(page).locator(".duration-slider-value").first().innerText().then((s) => s.trim()).catch(() => "");
          if (direct) return direct;
          const all = await overlay(page).innerText().catch(() => "");
          return all.match(/(?:Dura[çc][ãa]o|Duration)\s+(\d+s)/i)?.[1] || "";
        };
        const min = Number(await slider.getAttribute("min") || 0);
        const max = Number(await slider.getAttribute("max") || 12);
        const setVal = async (v) => {
          await slider.evaluate((el, val) => {
            el.value = String(val);
            el.dispatchEvent(new Event("input", { bubbles: true }));
            el.dispatchEvent(new Event("change", { bubbles: true }));
          }, v);
          await sleep(250);
        };
        const targetSec = Number(target.replace(/s$/i, ""));
        if (Number.isFinite(targetSec)) {
          // Calcula o passo linear a partir do valor atual; se não casar, varre min..max.
          const curVal = Number(await slider.inputValue().catch(() => 0));
          const curSec = Number((await curText()).replace(/s$/i, ""));
          const guess = Number.isFinite(curSec) ? Math.max(min, Math.min(max, curVal + (targetSec - curSec))) : max;
          await setVal(guess);
        }
        if ((await curText()) !== target) {
          for (let v = min; v <= max; v++) {
            await setVal(v);
            if ((await curText()) === target) break;
          }
        }
        if ((await curText()) !== target) throw new Error(`duracao_nao_aplicada: queria ${target}, ficou ${await curText()}`);
      } else {
        await pick(new RegExp(`^${escapeRe(duration)}$`, "i"));
      }
    }
  }
  // 2026-12-04: a proporção virou dropdown "Proporção: 9:16" em imagem (antes era radio). Suporta os dois.
  const aspBtn = overlay(page).getByRole("button", { name: /^Propor[çc][ãa]o:|^Aspect ratio:/i }).first();
  if (await aspBtn.isVisible().catch(() => false)) {
    const atual = (await aspBtn.getAttribute("aria-label")) || "";
    if (!atual.endsWith(aspect)) {
      await aspBtn.click();
      await page.locator(".cdk-overlay-container").locator('[role="menuitem"], [role="option"], [role="radio"]').filter({ hasText: new RegExp(`${escapeRe(aspect)}$`) }).first().click({ timeout: 5000 })
        .catch(() => page.locator(".cdk-overlay-container").getByText(new RegExp(`^\\s*(crop\\S*\\s*)?${escapeRe(aspect)}\\s*$`)).last().click({ timeout: 5000 }));
      await sleep(300);
      const depois = (await aspBtn.getAttribute("aria-label").catch(() => "")) || "";
      if (!depois.endsWith(aspect)) throw new Error(`aspect_nao_aplicado: "${depois}" (queria ${aspect})`);
    }
  } else await pick(new RegExp(`${escapeRe(aspect)}$`));
  await pick(new RegExp(`^x${count}$`, "i"));
  await sleep(400);
  const panel = await overlay(page).innerText();
  const costMatch = panel.match(/usar\s+([\d.]+)\s+cr[eé]dito/i) || panel.match(/use\s+([\d,]+)\s+credit/i);
  const cost = Number(costMatch?.[1]?.replace(/[.,]/g, "") ?? NaN);
  await setSettingsOpen(page, false);
  const chip = norm(await trigger.innerText());
  if (!chip.includes(`x${count}`) || (duration && !chip.includes(duration))) throw new Error(`settings_not_applied: chip="${chip}"`);
  return { cost, chip };
}

// Espaços Início/Fim ficam ao redor do botão de troca. Tudo é checado na hora (count, sem
// timeout) e confirmado pelo media_id que a miniatura do espaço passa a mostrar.
const frameSlots = (page) => {
  const swap = page.getByRole("button", { name: "Trocar o primeiro e o último frame" });
  return { swap, start: swap.locator("xpath=preceding-sibling::*[1]"), end: swap.locator("xpath=following-sibling::*[1]") };
};
// Leitura atômica e sem espera: a troca recria a <img> no meio da animação.
const srcOf = (slot) => slot.evaluateAll((els) => els[0]?.querySelector("img")?.getAttribute("src") || "").catch(() => "");

async function waitFor(check, timeoutMs, what) {
  const deadline = Date.now() + timeoutMs;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error(`timeout: ${what}`);
    await sleep(50);
  }
}

async function clearSlot(slot) {
  await slot.hover();
  await slot.getByText("cancel", { exact: true }).first().click({ timeout: 5000 });
  await waitFor(async () => !(await srcOf(slot)), 3000, "frame_not_cleared");
}

// Lista do seletor é VIRTUAL (~15 opções no DOM, troca ao rolar). Sem título pra buscar (o Flow às vezes não gera
// o título, visto em 2026-10-10) ou título repetido: desce uma tela por vez até achar ou bater no fim.
async function scrollPickerUntil(page, option) {
  const first = overlay(page).locator('[role="option"]').first();
  for (let i = 0, stuck = 0; i < 300 && stuck < 3 && !(await option.count()); i++) {
    const moved = await first.evaluate((el) => {
      let box = el.parentElement;
      while (box && box.scrollHeight <= box.clientHeight + 1) box = box.parentElement;
      if (!box) return false;
      const before = box.scrollTop;
      box.scrollTop = before + box.clientHeight * 0.8;
      return box.scrollTop !== before;
    }).catch(() => false);
    stuck = moved ? 0 : stuck + 1;
    await sleep(moved ? 250 : 800); // no fim, dá tempo da lista carregar mais
  }
}

async function setFrame(page, which, media) {
  const slots = frameSlots(page);
  const slot = slots[which];
  const other = slots[which === "start" ? "end" : "start"];
  // 2026-12-05: o slot passou a mostrar a miniatura (thumb_token) no lugar do media_id.
  const inSlot = (src) => src.includes(media.media_id) || Boolean(media.thumb_token && src.includes(media.thumb_token));
  if (inSlot(await srcOf(slot))) return;
  // O Flow não aceita a mesma imagem nos dois espaços: libera o oposto se ela estiver lá.
  if ((await srcOf(other)).includes(media.media_id)) await clearSlot(other);
  if (await srcOf(slot)) await clearSlot(slot);
  await slot.click();
  const picker = overlay(page).getByText("Selecione uma imagem de frame");
  await picker.waitFor({ state: "visible", timeout: 10000 });
  // A miniatura vem como flow-content.google/image/<media_id> ou como /asb/<token>, depende do projeto.
  const option = overlay(page).locator(`[role="option"]:has(img[src*="${media.media_id}"]), [role="option"]:has(img[src*="${media.thumb_token}"])`).first();
  // Busca pelo título do Flow (vem do RPC): acha em ~0,1 s, sem rolar, em projeto de qualquer tamanho.
  if (media.title) {
    await overlay(page).getByPlaceholder("Pesquisar recursos").fill(media.title.replace(/…$/, ""));
    await waitFor(async () => (await option.count()) > 0, 3000, "search").catch(() => {});
  }
  await scrollPickerUntil(page, option);
  if (!(await option.count())) throw new Error(`frame_not_in_picker: ${media.media_id}`);
  // Opção já selecionada (ex.: único resultado da busca): o clique aplica e fecha o seletor.
  // Não selecionada: o clique só seleciona e falta o "Incluir no comando".
  const incl = overlay(page).getByRole("button", { name: "Incluir no comando" });
  const preselected = (await option.getAttribute("aria-selected")) === "true";
  await option.click();
  if (!preselected) await incl.click({ timeout: 5000 });
  else await picker.waitFor({ state: "hidden", timeout: 1500 }).catch(async () => { if (await incl.isVisible()) await incl.click(); });
  await picker.waitFor({ state: "hidden", timeout: 10000 });
  await waitFor(async () => inSlot(await srcOf(slot)), 8000, `frame_not_applied: ${which} ${media.media_id}`);
}

// Cadeia (Fim da cena i = Início da i+1): 1 clique na troca reaproveita o frame e só o Fim é escolhido.
async function setFrames(page, start, end) {
  if (!start && !end) return;
  const { swap, start: s, end: e } = frameSlots(page);
  if (start && !(await srcOf(s)).includes(start.media_id) && (await srcOf(e)).includes(start.media_id)) {
    await swap.click();
    await waitFor(async () => (await srcOf(s)).includes(start.media_id), 3000, "swap");
  }
  if (start) await setFrame(page, "start", start);
  else if (await srcOf(s)) await clearSlot(s);
  if (end) await setFrame(page, "end", end);
  else if (await srcOf(e)) await clearSlot(e);
}

// Referências (ingredientes) da caixa de comando: imagens do projeto anexadas antes do prompt (ex.: master +
// character sheet pra travar identidade). Conferidas pela miniatura (media_id ou token asb) na caixa.
// Mesmas refs já anexadas = pula. Sem refs no item = limpa a caixa (anexo não vaza pro próximo prompt).
const composerBox = (page) => page.locator(".base-prompt-box").last();
const attachedSrcs = (page) => composerBox(page).evaluate((box) => {
  const out = [];
  for (const el of box.querySelectorAll("*")) {
    if (el.children.length || el.textContent.trim() !== "cancel") continue;
    let chip = el.closest("flow-ingredient-chip"); // UI 2026-10: 1 elemento por anexo (subir ate achar <img> pegava a miniatura do vizinho enquanto esta carrega)
    if (!chip) { chip = el.parentElement; while (chip && chip !== box && !chip.querySelector("img") && !/videocam/.test(chip.textContent)) chip = chip.parentElement; }
    const img = chip && chip !== box ? chip.querySelector("img") : null;
    out.push(img ? img.getAttribute("src") || "" : chip && chip.querySelector(".chip-placeholder") ? "__loading__" : "__video__");
  }
  return out;
}).catch(() => []);
const showsMedia = (src, m) => (src === "__video__" && m.type === "video") || src.includes(m.media_id) || Boolean(m.thumb_token && src.includes(m.thumb_token));

async function setRefs(page, refs) {
  const current = await attachedSrcs(page);
  if (current.length === refs.length && refs.every((m) => current.some((s) => showsMedia(s, m)))) return;
  for (let i = 0; i < 12 && (await attachedSrcs(page)).length; i++) {
    const x = composerBox(page).getByText("cancel", { exact: true }).first();
    await x.hover({ timeout: 2000 }).catch(() => {});
    await x.click({ timeout: 3000, force: true }).catch(() => {});
    await sleep(200);
  }
  if ((await attachedSrcs(page)).length) throw new Error("refs_not_cleared: a caixa ficou com anexo de outro prompt");
  for (const m of refs) {
    if ((await attachedSrcs(page)).some((s) => showsMedia(s, m))) continue; // já anexada (upload auto-anexa)
    const before = (await attachedSrcs(page)).length;
    await page.getByRole("button", { name: "Adicionar elementos à caixa de comando" }).last().click();
    const search = overlay(page).getByPlaceholder("Pesquisar recursos");
    await search.waitFor({ state: "visible", timeout: 10000 });
    if (m.type !== "video") { await overlay(page).getByText(/^\s*Tudo\s*$/).first().click().catch(() => {}); await sleep(500); }
    if (m.title && m.type !== "video") await search.fill(m.title.replace(/…$/, ""));
    if (m.type === "video") { await overlay(page).getByText(/^\s*Envios\s*$/).first().click().catch(() => {}); await sleep(2000); await search.fill(m.title || ""); await sleep(2500); }
    let option = overlay(page).locator(`[role="option"]:has(img[src*="${m.media_id}"]), [role="option"]:has(img[src*="${m.thumb_token}"])`).first();
    await waitFor(async () => (await option.count()) > 0, 3000, "search").catch(() => {});
    // vídeo (upload) não traz thumb_token: casa pelo título exato
    if (!(await option.count()) && m.title && m.type === "video") option = overlay(page).locator('[role="option"]').filter({ has: page.locator(".asset-title", { hasText: new RegExp("^\\s*" + escapeRe(m.title) + "\\s*$") }) }).first();
    await scrollPickerUntil(page, option);
    if (!(await option.count())) throw new Error(`ref_not_in_picker: ${m.media_id}`);
    await option.click();
    await sleep(400);
    if ((await attachedSrcs(page)).length <= before) await overlay(page).getByRole("button", { name: "Incluir no comando" }).click({ timeout: 5000 });
    await waitFor(async () => (await attachedSrcs(page)).length > before, 8000, `ref_not_attached: ${m.media_id}`);
    if (await search.isVisible().catch(() => false)) await page.keyboard.press("Escape");
  }
  // chip recem-anexado mostra placeholder ate a miniatura carregar (2026-10-19): esperar antes de conferir
  await waitFor(async () => !(await attachedSrcs(page)).includes("__loading__"), 15000, "ref_thumb_loading").catch(() => {});
  const got = await attachedSrcs(page);
  const missing = refs.filter((m) => !got.some((s) => showsMedia(s, m)));
  if (missing.length || got.length !== refs.length) throw new Error(`refs_not_applied: ${missing.map((m) => m.media_id).join(",") || `${got.length} anexos`} got=${JSON.stringify(got.map((s) => s.slice(0, 120)))}`);
}

async function typePrompt(page, prompt) {
  const box = page.locator(".ProseMirror").last();
  await box.click();
  await page.keyboard.press("Control+A");
  await page.keyboard.press("Backspace");
  await page.keyboard.insertText(prompt);
  await waitFor(async () => norm(await box.innerText()) === norm(prompt), 2000, "prompt_mismatch: o texto na caixa do Flow difere do prompt (copy intocável)");
}

async function newProject(page) {
  await page.goto(`${FLOW_ORIGIN}/`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.getByRole("button", { name: /Novo projeto/i }).first().click();
  await page.waitForURL(/\/project\/[0-9a-f-]{36}/i, { timeout: 60000 });
  return page.url().match(/\/project\/([0-9a-f-]{36})/i)[1];
}

// Filtro do Flow: vídeo aceito (nprQif devolve o id na hora) e removido depois. Sinal: as29s status 5 e o id
// fora do projeto. Não cobra (2026-10-10: 9 aceitos, 6 removidos, 21 créditos = 3 x 7). Mesmo prompt
// cai no filtro de novo (contato físico, 2x seguidas): RECUSADO, nunca reenviar sem mudar o prompt.
async function downloadWhenReady(page, projectId, mediaId, kind, outBase, deadline) {
  for (;;) {
    try {
      const media = await getMediaUrl({ page, mediaId });
      if (media.type !== kind) throw Object.assign(new Error("not ready"), { code: "MEDIA_NOT_READY" });
      const temp = `${outBase}.part`;
      const saved = await downloadSignedMedia(media.url, temp);
      const ext = kind === "video" ? "mp4" : (saved.content_type === "image/png" ? "png" : "jpg");
      const file = `${outBase}.${ext}`;
      fs.renameSync(temp, file);
      return { file, ...saved };
    } catch (error) {
      if (/status \[5\]/.test(error.message) && !(await listMedia({ page, projectId })).some((m) => m.media_id === mediaId)) {
        throw Object.assign(new Error("recusado pelo Flow: mídia removida depois do aceite (filtro de conteúdo, sem cobrança)"), { code: "REFUSED" });
      }
      if (!["MEDIA_NOT_READY", "RPC_ERROR"].includes(error.code) || Date.now() > deadline) throw error;
      await sleep(4000);
    }
  }
}

// Requisição de geração:
//  - UI legada: batchexecute grande (leva o token do reCAPTCHA) que não é leitura (ex.: ogiZ0b / nprQif).
//  - UI unificada (2026-12-17, /image, /video, /animate): WebChannel POST em streamCreationAgentChat/channel
//    com corpo `count=1&ofs=0&req0___data__=<JSON>` levando prompt, refs/frames e token reCAPTCHA.
const READ_RPCS = new Set([...Object.values(RPC), "ngNC2", "WuwhI", "o30O0e", "UpteDb", "bOKtO", "iFxMud", "vrrFtb"]);
const REG_SKIP_RPCS = new Set([RPC.credits, RPC.projects, RPC.projectContents, RPC.media, "ngNC2", "WuwhI", "o30O0e", "UpteDb", "vrrFtb"]);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f-]{27,}$/i;
const decodeBody = (req) => { try { return decodeURIComponent((req.postData() || "").replace(/\+/g, " ")); } catch { return req.postData() || ""; } };
const isBatchGeneration = (req) => req.method() === "POST" && req.url().includes("/data/batchexecute")
  && !READ_RPCS.has(new URL(req.url()).searchParams.get("rpcids")) && (req.postData() || "").length > 3000;
const isWebChannelGeneration = (req) => {
  // URL primeiro: requisição de batchexecute nunca chega no method() (e os testes simulam só url/response).
  if (!req.url().includes("streamCreationAgentChat/channel") || req.method() !== "POST") return false;
  const post = req.postData() || "";
  return post.length > 500 && /req\d+___data__=/.test(post);
};
const isGenerationRequest = (req) => isBatchGeneration(req) || isWebChannelGeneration(req);
// O prompt vai em texto dentro do corpo: amarra cada envio à SUA requisição, mesmo se ela sair atrasada.
// Compara o prompt INTEIRO entre as strings do f.req (batchexecute) ou req<N>___data__ (WebChannel).
function collectStrings(v, out = []) {
  if (typeof v === "string") { out.push(v); if (/^\s*[[{]/.test(v)) { try { collectStrings(JSON.parse(v), out); } catch {} } }
  else if (v && typeof v === "object") Object.values(v).forEach((child) => collectStrings(child, out));
  return out;
}
function bodyStrings(req) {
  const out = [];
  const raw = req.postData() || "";
  try {
    const params = new URLSearchParams(raw);
    const freq = params.get("f.req");
    if (freq) collectStrings(JSON.parse(freq), out);
    for (const [k, v] of params.entries()) {
      if (/^req\d+___data__$/.test(k) && v) {
        try { collectStrings(JSON.parse(v), out); } catch { out.push(v); }
      }
    }
    if (!out.length && /^\s*[[{]/.test(raw)) {
      try { collectStrings(JSON.parse(raw), out); } catch {}
    }
  } catch {}
  return out;
}
const carriesPrompt = (req, prompt) => bodyStrings(req).some((s) => norm(s) === norm(prompt));

// Extrai media_ids de respostas batchexecute de registro pós-WebChannel (bOKtO / iFxMud) casando pelo prompt exato.
function extractBatchEntriesByPrompt(text, kind, promptNorm) {
  const found = [];
  const urlIn = (entry) => {
    const urls = [];
    const walk = (v) => { if (typeof v === "string" && v.startsWith("https://flow-content.google/")) urls.push(v); else if (Array.isArray(v)) v.forEach(walk); };
    walk(entry);
    return urls.find((u) => u.includes(`/${kind}/`)) || null;
  };
  for (const line of String(text || "").split("\n")) {
    if (!line.includes('"wrb.fr"')) continue;
    let rows;
    try { rows = JSON.parse(line); } catch { continue; }
    for (const row of rows) {
      if (row[0] !== "wrb.fr" || !row[2]) continue;
      let parsed;
      try { parsed = JSON.parse(row[2]); } catch { continue; }
      for (const list of [parsed?.[0], parsed?.[3]]) {
        if (!Array.isArray(list)) continue;
        for (const entry of list) {
          const id = entry?.[0];
          if (!UUID_RE.test(id || "")) continue;
          if (collectStrings(entry).some((s) => norm(s) === promptNorm)) {
            found.push({ id, url: urlIn(entry) });
          }
        }
      }
    }
  }
  return found;
}

function createWebChannelWatcher(page) {
  const claimed = new Set();
  const waiters = new Set();
  const onResponse = async (res) => {
    if (!waiters.size) return;
    const url = res.url();
    if (!url.includes("/data/batchexecute")) return;
    let rpc = null;
    try { rpc = new URL(url).searchParams.get("rpcids"); } catch {}
    if (!rpc || REG_SKIP_RPCS.has(rpc)) return;
    const text = await res.text().catch(() => "");
    if (!text || !text.includes('"wrb.fr"')) return;
    for (const w of [...waiters]) {
      const hits = extractBatchEntriesByPrompt(text, w.kind, w.promptNorm).filter((m) => !claimed.has(m.id));
      if (!hits.length) continue;
      hits.forEach((m) => claimed.add(m.id));
      waiters.delete(w);
      clearTimeout(w.timer);
      w.resolve({ ok: true, media: hits });
    }
  };
  page.on("response", onResponse);
  return {
    watch(prompt, kind, timeoutMs) {
      let resolveFn;
      const promise = new Promise((resolve) => { resolveFn = resolve; });
      const w = {
        promptNorm: norm(prompt),
        kind,
        resolve: resolveFn,
        timer: setTimeout(() => {
          waiters.delete(w);
          resolveFn({ ok: false, error: "webchannel_ack_no_media_event" });
        }, timeoutMs)
      };
      waiters.add(w);
      return {
        promise,
        cancel() {
          if (waiters.delete(w)) clearTimeout(w.timer);
        }
      };
    },
    close() {
      page.off("response", onResponse);
      for (const w of [...waiters]) {
        clearTimeout(w.timer);
        waiters.delete(w);
        w.resolve({ ok: false, error: "watcher_closed" });
      }
    }
  };
}


// Sucesso: [[[mediaId, null, workflowId, ..., URL assinada ...]]]. Recusa: payload nulo + status [código, ...].
// Só o código 8 (RESOURCE_EXHAUSTED) é recusa certa (nada gerado) -> pode reenviar. O resto é ambíguo.
async function acceptance(req, kind, wcHandle = null) {
  const res = await req.response().catch(() => null);
  if (!res) { if (wcHandle) wcHandle.cancel(); return { ok: false, error: "no_response" }; }
  if (isWebChannelGeneration(req)) {
    const status = res.status();
    if (status === 429) { if (wcHandle) wcHandle.cancel(); return { ok: false, retryable: true, error: "http_429" }; }
    if (status >= 400) { if (wcHandle) wcHandle.cancel(); return { ok: false, error: `http_${status}` }; }
    return wcHandle ? wcHandle.promise : { ok: false, error: "webchannel_ack_no_watcher" };
  }
  if (wcHandle) wcHandle.cancel();
  const rpc = new URL(req.url()).searchParams.get("rpcids");
  const text = await res.text().catch(() => "");
  for (const line of text.split("\n")) {
    if (!line.includes('"wrb.fr"')) continue;
    let rows;
    try { rows = JSON.parse(line); } catch { continue; }
    const row = rows.find((r) => r[0] === "wrb.fr" && r[1] === rpc);
    if (!row) continue;
    if (row[2] == null) {
      const code = Array.isArray(row[5]) ? row[5][0] : null;
      return { ok: false, retryable: code === 8, error: `status_${code}` };
    }
    const media = generationMedia(JSON.parse(row[2]), kind);
    return media.length ? { ok: true, media } : { ok: false, error: "no_media_ids" };
  }
  return { ok: false, error: `http_${res.status()}_sem_payload` };
}

const withTimeout = (promise, ms, value) => Promise.race([promise, sleep(ms).then(() => value)]);

async function submit(page, result, { frameMedia, dryRun, kind, elementos, acceptMs, pipeline, wcWatcher }) {
  const t0 = Date.now();
  await setFrames(page, result.start_media_id && frameMedia(result.start_media_id), result.end_media_id && frameMedia(result.end_media_id));
  if (kind === "image" || elementos || (result.ref_media_ids || []).length) await setRefs(page, (result.ref_media_ids || []).map(frameMedia));
  const t1 = Date.now();
  await typePrompt(page, result.prompt);
  const t2 = Date.now();
  result.timing_ms = { frames: t1 - t0, type: t2 - t1 };
  if (dryRun) { result.status = "dry_run"; return; }
  const generation = page.waitForRequest((req) => isGenerationRequest(req) && carriesPrompt(req, result.prompt), { timeout: 30000 }).catch(() => null);
  const wcHandle = wcWatcher ? wcWatcher.watch(result.prompt, kind, Math.min(acceptMs, 45000)) : null;
  await page.getByRole("button", { name: "Iniciar geração", exact: true }).click();
  result.status = "submitted";
  result.submitted_at = Date.now();
  const handle = (req) => {
    result.timing_ms.send = Date.now() - t2;
    // Trava de continuidade: os frames que de fato saíram na requisição são os desta cena?
    if (req && (result.start_media_id || result.end_media_id)) {
      const body = decodeBody(req);
      result.frames_match = [result.start_media_id, result.end_media_id].filter(Boolean).every((id) => body.includes(id));
      if (!result.frames_match) console.warn(`[${result.name}] ATENÇÃO: frames da requisição não batem com Início/Fim da cena`);
    }
    if (req && (result.ref_media_ids || []).length) {
      const body = decodeBody(req);
      result.refs_match = result.ref_media_ids.every((id) => body.includes(id));
      if (!result.refs_match) console.warn(`[${result.name}] ATENÇÃO: referências da requisição não batem com ref_media_ids`);
    }
    if (!req && wcHandle) wcHandle.cancel();
    return (req ? withTimeout(acceptance(req, kind, wcHandle), acceptMs, { ok: false, error: "accept_timeout" }) : Promise.resolve({ ok: false, error: "no_generation_request" }))
      .then((a) => (result.accept = { ...a, seconds: Number(((Date.now() - result.submitted_at) / 1000).toFixed(1)) }));
  };
  if (pipeline) {
    // Esteira: não espera o Flow montar o pedido (~5 s no vídeo). Só espera a caixa esvaziar (a página
    // pegou o clique) e libera o próximo; frames_match e aceite rodam por baixo, amarrados pelo prompt.
    const box = page.locator(".ProseMirror").last();
    await waitFor(async () => norm(await box.innerText()) !== norm(result.prompt), 5000, "send").catch(() => {});
    result.acceptance = generation.then(handle);
  } else {
    const req = await generation;
    // Em WebChannel a caixa limpa logo após o POST: aguarda brevemente limpar antes de soltar o próximo prompt.
    if (req && isWebChannelGeneration(req)) {
      const box = page.locator(".ProseMirror").last();
      await waitFor(async () => norm(await box.innerText()) !== norm(result.prompt), 2000, "clear").catch(() => {});
    }
    result.acceptance = handle(req);
  }
}

// Despachante: 1 envio a cada paceMs, com um teto ADAPTATIVO de pedidos em voo (a resposta só volta com a
// mídia pronta). O Flow trabalha com uma fila por conta (~24 em 2026-10-09): recusa certa (status 8) baixa o
// teto pro nível observado (em voo - 1) e volta o item pra fila; cada sucesso sobe o teto devagar (+1 a cada 4).
// Assim o envio fica colado no limite sem bater nele. Caso ambíguo NUNCA é reenviado: a coleta reconcilia.
async function dispatch(page, items, opts) {
  page.setDefaultTimeout(10000);
  const wcWatcher = opts.dryRun ? null : createWebChannelWatcher(page);
  const runOpts = { ...opts, wcWatcher };
  const queue = [...items];
  const pending = new Set();
  const tries = new Map();
  let cap = opts.inflight;
  let pauseUntil = 0;
  let lastSubmit = 0;
  try {
    while (queue.length || pending.size) {
      if (!queue.length || pending.size >= Math.floor(cap)) { await Promise.race(pending); continue; }
      // O ritmo conta do início do envio anterior: o preparo (frames/texto) corre dentro dele.
      const wait = opts.dryRun ? 0 : Math.max(pauseUntil, lastSubmit + opts.paceMs) - Date.now();
      if (wait > 0) await sleep(wait);
      lastSubmit = Date.now();
      const result = queue.shift();
      // Falha antes do clique de envio não gasta nada: limpa a tela e tenta de novo uma vez.
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          await submit(page, result, runOpts);
          const t = result.timing_ms;
          console.log(`[${result.name}] ${opts.dryRun ? "pronto (dry-run)" : "enviado"} frames=${t.frames}ms texto=${t.type}ms${t.send != null ? ` envio=${t.send}ms` : ""}${attempt > 1 ? " (2a tentativa)" : ""}`);
          break;
        } catch (error) {
          await page.keyboard.press("Escape").catch(() => {});
          await setSettingsOpen(page, false).catch(() => {});
          if (result.status === "submitted") { result.error = error.message.split("\n")[0]; break; }
          if (attempt < 2) continue;
          result.status = "failed";
          result.error = error.message.split("\n")[0];
          console.error(`[${result.name}] FALHOU antes de enviar: ${result.error}`);
        }
      }
      if (opts.dryRun || !result.acceptance) continue;
      const tracked = result.acceptance.then((a) => {
        pending.delete(tracked);
        if (a.ok) {
          cap = Math.min(opts.inflight, cap + 0.25);
          return console.log(`[${result.name}] pronto em ${result.accept.seconds}s (${a.media.length} mídia, teto ${Math.floor(cap)})`);
        }
        if (a.retryable) {
          cap = Math.max(2, Math.min(cap, pending.size));
          pauseUntil = Date.now() + 2000;
          const n = (tries.get(result) || 0) + 1;
          tries.set(result, n);
          if (n <= 8) { result.status = "pending"; queue.unshift(result); } else { result.status = "failed"; result.error = `limite do Flow: ${a.error} (8 tentativas)`; }
          return console.warn(`[${result.name}] limite do Flow (${a.error}) -> ${n <= 8 ? `volta pra fila, teto ${Math.floor(cap)} em voo` : "desisti"}`);
        }
        result.ambiguous = a.error;
        console.warn(`[${result.name}] resposta ambígua (${a.error}); não reenvio, reconcilio no fim`);
      });
      pending.add(tracked);
    }
    return tries;
  } finally {
    if (wcWatcher) wcWatcher.close();
  }
}

// Baixa pela URL assinada que veio na resposta (ou pelo media_id), 6 por vez; ambíguos são reconciliados
// pelo prompt exato entre as mídias novas do projeto.
async function collect(page, projectId, items, before, { kind, count, outDir, deadline }) {
  const download = async (r, id, url, i) => {
    const base = path.join(outDir, `${r.name}-${i + 1}`);
    let saved;
    try {
      if (!url) throw new Error("sem url");
      const tmp = `${base}.part`;
      saved = await downloadSignedMedia(url, tmp);
      if (!saved.content_type.startsWith(kind)) throw new Error(`tipo ${saved.content_type}`);
      saved.file = `${base}.${kind === "video" ? "mp4" : (saved.content_type === "image/png" ? "png" : "jpg")}`;
      fs.renameSync(tmp, saved.file);
    } catch {
      saved = await downloadWhenReady(page, projectId, id, kind, base, deadline);
    }
    r.media.push({ media_id: id, file: saved.file, bytes: saved.bytes, sha256: saved.sha256 });
    r.ready_seconds = Math.round((Date.now() - r.submitted_at) / 1000);
  };
  const pool = async (jobs) => {
    let next = 0;
    const worker = async () => {
      while (next < jobs.length) {
        const { r, id, url, i } = jobs[next++];
        try { await download(r, id, url, i); } catch (error) {
          r.download_error = error.message.split("\n")[0];
          // Recusado sai da reconciliação na hora (senão ela vigia o prompt até o prazo, 15 min no vídeo).
          if (error.code === "REFUSED" && !r.media.length) Object.assign(r, { status: "recusado", error: r.download_error });
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(6, jobs.length) }, worker));
  };
  await pool(items.filter((r) => r.accept?.ok).flatMap((r) => r.accept.media.map((m, i) => ({ r, id: m.id, url: m.url, i }))));

  // Reconciliação: item sem mídia (ambíguo, ou --collect-only) pega mídia não reclamada de prompt idêntico,
  // a mais nova primeiro. Repete a cada 10 s até o prazo: vídeo aparece no projeto antes de ficar pronto.
  let library = await listMedia({ page, projectId });
  const orphans = () => items.filter((r) => r.status === "submitted" && r.media.length < count);
  while (orphans().length && Date.now() < deadline) {
    const claimed = new Set(items.flatMap((r) => r.media.map((m) => m.media_id)));
    const fresh = library.filter((m) => !before.has(m.media_id) && !claimed.has(m.media_id))
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    const jobs = [];
    for (const r of orphans()) {
      for (const m of fresh.filter((x) => !claimed.has(x.media_id) && norm(x.prompt) === norm(r.prompt))) {
        if (r.media.length + jobs.filter((j) => j.r === r).length >= count) break;
        claimed.add(m.media_id);
        jobs.push({ r, id: m.media_id, url: null, i: r.media.length + jobs.filter((j) => j.r === r).length });
        r.reconciled = true;
      }
    }
    await pool(jobs);
    if (orphans().length) { await sleep(10000); library = await listMedia({ page, projectId }); }
  }
  library = await listMedia({ page, projectId });
  const byId = new Map(library.map((m) => [m.media_id, m]));
  for (const r of items) for (const m of r.media) m.prompt_match = norm(byId.get(m.media_id)?.prompt) === norm(r.prompt);
  for (const r of items.filter((x) => x.status === "submitted")) {
    const expected = r.accept?.media?.length || 1;
    r.status = r.media.length >= expected ? "ok" : (r.media.length ? "partial" : "failed");
    if (!r.media.length) r.error = r.download_error || r.error || `sem mídia (${r.ambiguous || r.accept?.error || "não aceito"})`;
  }
  const claimed = new Set(items.flatMap((r) => r.media.map((m) => m.media_id)));
  return library.filter((m) => !before.has(m.media_id) && m.type === kind && !claimed.has(m.media_id))
    .map((m) => ({ media_id: m.media_id, prompt: m.prompt.slice(0, 120) }));
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const prompts = loadPrompts(args);
  const kind = args.kind === "video" ? "video" : "image";
  const aspect = args.aspect || (kind === "video" ? "9:16" : "16:9");
  const count = Number(args.count || 2);
  const maxCredits = Number(args["max-credits"] || 0);
  const dryRun = args["dry-run"] === "true";
  const submitAll = args["submit-all"] === "true";
  const frames = prompts.some((p) => p.start_media_id || p.end_media_id);
  const elementos = kind === "video" && !frames && prompts.some((p) => (p.ref_media_ids || []).length);
  const timeoutMs = Number(args["timeout-sec"] || (kind === "video" ? 900 : 300)) * 1000;
  if (!ASPECTS[kind].includes(aspect)) throw new Error(`--aspect inválido para ${kind}: use ${ASPECTS[kind].join(", ")}`);
  if (![1, 2, 3, 4].includes(count)) throw new Error("--count deve ser 1, 2, 3 ou 4");
  if (frames && kind !== "video") throw new Error("start_media_id/end_media_id só valem com --kind video");
  if (!Number.isFinite(maxCredits) || maxCredits < 0) throw new Error(`--max-credits inválido (${args["max-credits"]}): use um número >= 0`);
  // NaN aqui desligaria o teto de pedidos em voo e o ritmo.
  const inflight = Math.max(1, Number(args.inflight || 40));
  const paceMs = Math.max(200, Number(args["pace-ms"] || 1000));
  if (!Number.isFinite(inflight) || !Number.isFinite(paceMs)) throw new Error(`--inflight/--pace-ms inválido (${args.inflight}/${args["pace-ms"]}): use números`);
  const outDir = ensureDir(path.resolve(args.out || dataDir("downloads", `${kind}-direct-${timestamp()}`)));
  const started = Date.now();
  const clock = {};

  const report = await withFlow(async ({ page }) => {
    // Aba própria (ownPage). Com janela (não headless), traz pra frente pra renderizar.
    if (!(await page.evaluate(() => navigator.userAgent.includes("HeadlessChrome")))) await page.bringToFront();
    let projectId = args["project-id"] || page.url().match(/\/project\/([0-9a-f-]{36})/i)?.[1];
    if (args["new-project"] === "true") projectId = await newProject(page);
    if (!projectId) throw new Error("Sem projeto: passe --project-id UUID, --new-project, ou deixe um projeto aberto no Chrome dedicado.");
    if (!page.url().includes(`/project/${projectId}`)) await page.goto(`${FLOW_ORIGIN}/project/${projectId}`, { waitUntil: "domcontentloaded", timeout: 60000 });

    // --collect-only: não gera nem toca na tela; recupera pelo prompt exato o que já existe no projeto
    // (lote interrompido, Chrome caiu, rodada antiga). Seguro: nunca gasta crédito.
    if (args["collect-only"] === "true") {
      const now = Date.now();
      const results = prompts.map((p) => ({ ...p, status: "submitted", submitted_at: now, media: [] }));
      const unmatched = await collect(page, projectId, results, new Set(), { kind, count, outDir, deadline: now + timeoutMs });
      clock.collect_seconds = Math.round((Date.now() - now) / 1000);
      const credits = (await getCredits(page)).credits;
      return { project_id: projectId, kind, mode: "collect-only", accepted_submits: 0, credits_expected: 0, credits_before: credits, credits_after: credits, credits_spent: 0, results, unmatched: unmatched.slice(0, 50) };
    }

    await page.locator(".ProseMirror").last().waitFor({ state: "visible", timeout: 30000 });
    await ensureDirectMode(page, { kind, frames, elementos });

    const library = await listMedia({ page, projectId });
    const frameMedia = (id) => library.find((m) => m.media_id === id) || (() => { throw new Error(`frame_media_not_in_project: ${id}`); })();
    const creditsBefore = (await getCredits(page)).credits;
    const results = prompts.map((p) => ({ ...p, status: "pending", media: [] }));
    const settings = { kind, aspect, count, model: MODEL_ALIASES[String(args.model || "").toLowerCase()] || args.model, duration: args.duration, resolution: args.resolution, frames, elementos, raciocinio: args.raciocinio };
    const { cost, chip } = await configure(page, settings);
    if (!Number.isFinite(cost)) throw new Error("credit_cost_unreadable: não li o custo na tela; geração bloqueada");
    const totalCost = cost * results.length;
    console.log(`[CONFIG] ${chip} | ${cost} créditos por envio, ${totalCost} no lote | teto ${maxCredits}`);
    if (totalCost > maxCredits) {
      if (dryRun && args["max-credits"] == null) {
        console.log(`[DRY-RUN] aviso: lote custaria ${totalCost} créditos (${cost} x ${results.length}); teto dispensado em --dry-run (0 créditos gastos)`);
      } else {
        throw new Error(`credit_cap: o lote pede ${totalCost} créditos (${cost} x ${results.length}) e o teto é ${maxCredits} (passe --max-credits)`);
      }
    }

    // Esteira DESLIGADA por padrão: reprovada no estresse de 2026-10-10. A página do Flow monta os pedidos um
    // por vez (~5-7 s/vídeo), então despejar mais rápido não acelera (7,6 s vs 7,9 s) e enche a fila interna dela:
    // aceite ilegível (17/30 vídeos) e 5 imagens descartadas. Só com --pipeline (experimental).
    const pipeline = submitAll && args.pipeline === "true";
    const groups = submitAll ? [results] : results.map((r) => [r]);
    let unmatched = [];
    let retries = 0;
    for (const group of groups) {
      const before = new Set((await listMedia({ page, projectId })).map((m) => m.media_id));
      const t0 = Date.now();
      const tries = await dispatch(page, group, { frameMedia, dryRun, inflight, paceMs, kind, elementos, acceptMs: timeoutMs, pipeline });
      retries += [...tries.values()].reduce((sum, n) => sum + n, 0);
      clock.submit_seconds = (clock.submit_seconds || 0) + Math.round((Date.now() - t0) / 1000);
      if (dryRun) continue;
      unmatched = unmatched.concat(await collect(page, projectId, group, before, { kind, count, outDir, deadline: Date.now() + timeoutMs }));
    }
    Object.assign(clock, { inflight, pace_ms: paceMs, pipeline, retries_status8: retries });
    const creditsAfter = (await getCredits(page)).credits;
    // Cobrança esperada = custo da tela x envios aceitos. Diferença = recusa cobrada (ou crédito diário entrando).
    // Gerou = cobrou: aceite lido OU mídia achada pela reconciliação.
    // Recusado pelo filtro não cobra (sai da conta).
    const accepted = results.filter((r) => (r.accept?.ok && r.status !== "recusado") || (r.media || []).length).length;
    return { project_id: projectId, kind, aspect, count, settings: { model: settings.model || null, duration: settings.duration || null, resolution: settings.resolution || null }, settings_chip: chip, ui_cost_per_submit: cost, accepted_submits: accepted, credits_expected: cost * accepted, credits_before: creditsBefore, credits_after: creditsAfter, credits_spent: creditsBefore - creditsAfter, results, unmatched };
  }, { cdpUrl: args.cdp || DEFAULT_CDP_URL, projectId: args["project-id"], ownPage: true });

  clock.total_seconds = Math.round((Date.now() - started) / 1000);
  const timed = report.results.filter((r) => r.timing_ms && r.status !== "failed");
  const avg = (k) => (timed.length ? Math.round(timed.reduce((sum, r) => sum + (r.timing_ms[k] || 0), 0) / timed.length) : null);
  clock.avg_ms = { frames: avg("frames"), type: avg("type"), send: avg("send") };
  clock.seconds_per_submit = timed.length ? Number((clock.submit_seconds / timed.length).toFixed(2)) : null;
  console.log(`[RITMO] ritmo ${clock.pace_ms || "-"}ms, até ${clock.inflight || 1} em voo, ${clock.retries_status8 || 0} reenvios por limite, ${clock.seconds_per_submit}s por envio no relógio | média por envio: frames ${clock.avg_ms.frames}ms, texto ${clock.avg_ms.type}ms, envio ${clock.avg_ms.send ?? "-"}ms`);
  const manifest = { schema_version: 2, created_at: new Date().toISOString(), output_dir: outDir, mode: submitAll ? "submit-all" : "sequential", clock, ...report };
  writeJson(path.join(outDir, "manifest.json"), manifest);
  const ok = report.results.filter((r) => r.status === "ok").length;
  const failed = report.results.filter((r) => r.status === "failed").length;
  const refused = report.results.filter((r) => r.status === "recusado").length;
  console.log(`[DONE] ok=${ok} falhas=${failed} recusados=${refused} frames_errados=${report.results.filter((r) => r.frames_match === false).length} refs_erradas=${report.results.filter((r) => r.refs_match === false).length} sem_dono=${report.unmatched.length} aceitos=${report.accepted_submits} créditos_gastos=${report.credits_spent} (esperado ${report.credits_expected}) envio=${clock.submit_seconds}s total=${clock.total_seconds}s pasta=${outDir}`);
  process.exit(failed || refused ? 2 : 0);
}

module.exports = { acceptance, carriesPrompt, isGenerationRequest, isWebChannelGeneration, extractBatchEntriesByPrompt, ensureDirectMode, configure, setFrame, setRefs };

if (require.main === module) main().catch((error) => {
  console.error(`[FAIL] ${error.message}`);
  process.exit(1);
});
