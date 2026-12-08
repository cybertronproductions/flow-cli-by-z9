#!/usr/bin/env node
"use strict";

// Sobe uma imagem local pro projeto pela UI ("Enviar mídia") e devolve o media_id (via RPC, sem casar por título).
//   flow-forge upload --file master.png --project-id UUID [--cdp http://127.0.0.1:9232]
// Usa aba própria (não atropela lote rodando). Upload não gasta crédito.

const fs = require("node:fs");
const path = require("node:path");
const { parseArgs, DEFAULT_CDP_URL } = require("../src/common");
const { withFlow, listMedia } = require("../src/flow-http-contract");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const file = args.file && path.resolve(args.file);
  if (!file || !fs.existsSync(file) || !args["project-id"]) throw new Error("Uso: flow-forge upload --file <imagem> --project-id UUID");
  const projectId = args["project-id"];
  if (!/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(projectId)) throw new Error(`--project-id inválido (${projectId}): esperado UUID do projeto`);
  const result = await withFlow(async ({ page }) => {
    await page.locator(".ProseMirror").last().waitFor({ state: "visible", timeout: 30000 });
    const wantType = /\.(mp4|m4v|mov|3gp|avi)$/i.test(file) ? "video" : "image";
    const before = new Set((await listMedia({ page, projectId })).map((m) => m.media_id));
    const overlay = page.locator(".cdk-overlay-container");
    const addBtn = page.getByRole("button", { name: "Adicionar elementos à caixa de comando" }).last();
    if (!(await addBtn.isVisible().catch(() => false))) { // modo Frames não tem o botão: troca pra Elementos
      await page.getByRole("button", { name: "Gatilho de configurações" }).click();
      await overlay.getByRole("radio").filter({ hasText: /Elementos$/ }).first().click();
      await page.keyboard.press("Escape");
    }
    await addBtn.click();
    const send = overlay.getByText(/Enviar mídia|Fazer upload de mídia|Upload media/i).last();
    await send.waitFor({ state: "visible", timeout: 10000 });
    const [chooser] = await Promise.all([page.waitForEvent("filechooser", { timeout: 20000 }), send.click()]);
    await chooser.setFiles([file]);
    const agree = page.getByRole("button", { name: /^(?:Concordo|I agree)$/i }).last();
    if (await agree.waitFor({ state: "visible", timeout: 4000 }).then(() => true, () => false)) await agree.click();
    for (let i = 0; i < 60; i++) {
      const fresh = (await listMedia({ page, projectId })).filter((m) => !before.has(m.media_id) && m.type === wantType);
      if (fresh.length === 1) return { file, media_id: fresh[0].media_id, title: fresh[0].title, project_id: projectId };
      if (fresh.length > 1) throw new Error(`upload ambíguo: ${fresh.length} mídias novas no projeto ao mesmo tempo (outra rodada subindo?)`);
      await sleep(2000);
    }
    throw new Error("upload não apareceu no projeto em 120 s");
  }, { cdpUrl: args.cdp || DEFAULT_CDP_URL, projectId, ownPage: true });
  console.log(JSON.stringify(result));
}

main().catch((e) => { console.error(JSON.stringify({ ok: false, error: e.message.split("\n")[0] })); process.exit(1); });
