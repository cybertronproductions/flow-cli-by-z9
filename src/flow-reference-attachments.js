"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { ensureDir, writeJson, dataDir } = require("./common");

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function hashFile(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

async function visible(locator) {
  return locator.isVisible().catch(() => false);
}

async function promptBox(page) {
  for (const locator of [
    page.locator('[role="textbox"][contenteditable="true"]').last(),
    page.locator('div[contenteditable="true"]').last(),
    page.locator('textarea:not(.g-recaptcha-response)').last()
  ]) if (await visible(locator)) return locator;
  throw new Error("agent_prompt_box_not_found");
}

function stageReference(file, runId, index) {
  const sourceHash = hashFile(file);
  const extension = path.extname(file) || ".png";
  const safeRunId = String(runId || "FLOW").replace(/[^A-Za-z0-9_-]/g, "_");
  const stageDir = ensureDir(dataDir("reference-staging", safeRunId));
  const staged = path.join(stageDir, `${safeRunId}-REF-${String(index + 1).padStart(2, "0")}-${sourceHash.slice(0, 10)}${extension}`);
  fs.copyFileSync(file, staged);
  return { staged, sourceHash };
}

async function composerRoot(page) {
  const box = await promptBox(page);
  const current = box.locator("xpath=ancestor::*[contains(concat(' ', normalize-space(@class), ' '), ' base-prompt-box ')][1]");
  return await current.count() ? current : box.locator("xpath=../..");
}

async function attachmentCount(page) {
  const composer = await composerRoot(page);
  const cancelChips = await composer.getByText("cancel", { exact: true }).count().catch(() => 0);
  const previews = await composer.locator("img").count().catch(() => 0);
  return Math.max(cancelChips, previews);
}

async function openAssetPicker(page) {
  const include = page.getByRole("button", { name: /Incluir no comando|Include in prompt/i }).last();
  if (await visible(include)) return include;
  const legacyAdd = page.getByRole("button", { name: /^add_2\s*(?:Criar|Create)$/i }).last();
  const currentAdd = page.getByRole("button", { name: /Adicionar elementos à caixa de comando|Add elements to prompt/i }).last();
  const add = await visible(currentAdd) ? currentAdd : legacyAdd;
  const deadline = Date.now() + 30000;
  while (!await visible(add) && Date.now() < deadline) {
    await page.keyboard.press("Escape").catch(() => {});
    await sleep(750);
  }
  if (!await visible(add)) throw new Error("composer_add_button_not_visible");
  await add.click({ force: true, timeout: 10000 });

  await include.waitFor({ state: "visible", timeout: 10000 });
  return include;
}

async function includePickerOption(page, option, include, previousCount, errorName) {
  const optionDeadline = Date.now() + 90000;
  while (!await visible(option) && Date.now() < optionDeadline) await sleep(1500);
  if (!await visible(option)) throw new Error(`flow_asset_not_found:${errorName}`);
  if (await option.getAttribute("aria-selected") !== "true") {
    await option.click({ force: true, timeout: 10000 })
      .catch(() => option.evaluate((element) => element.click()));
  }
  const autoAttachDeadline = Date.now() + 5000;
  while (Date.now() < autoAttachDeadline) {
    const current = await attachmentCount(page);
    if (current > previousCount) return current;
    await sleep(400);
  }
  for (let attempt = 1; attempt <= 3; attempt++) {
    await include.click({ force: attempt > 1, timeout: 10000 }).catch(() => {});
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) {
      const current = await attachmentCount(page);
      if (current > previousCount) return current;
      await sleep(400);
    }
  }
  throw new Error(`flow_asset_attach_failed:${errorName}`);
}

async function includeUploadedAsset(page, staged, previousCount) {
  const include = await openAssetPicker(page);
  const fileName = path.basename(staged);
  const picker = page.locator("body");
  const legacyOption = picker.locator(`img[alt="${fileName.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"]`)
    .first()
    .locator('xpath=ancestor::*[@role="option"][1]');
  const currentOption = page.getByRole("option").filter({ hasText: fileName }).first();
  const option = await currentOption.count() ? currentOption : legacyOption;
  return includePickerOption(page, option, include, previousCount, fileName);
}

async function acceptUploadRightsNotice(page) {
  const agree = page.getByRole("button", { name: /^(?:Concordo|I agree)$/i }).last();
  await agree.waitFor({ state: "visible", timeout: 5000 }).catch(() => {});
  if (await visible(agree)) {
    await agree.click({ timeout: 10000 });
    await agree.waitFor({ state: "hidden", timeout: 10000 }).catch(() => {});
  }
}

async function uploadReference(page, staged) {
  const pending = page.locator('input[type="file"][name="Filedata"]').last();
  if (await pending.count()) {
    await pending.setInputFiles([staged]);
    return;
  }

  let send = page.locator('flow-menu-item[xapfileselectortrigger] > button[role="menuitem"]:visible').last();
  if (!await visible(send)) {
    const composerAdd = page.getByRole("button", { name: /Adicionar elementos à caixa de comando|Add elements to prompt/i }).last();
    const globalAdd = page.getByRole("button", { name: /Menu para adicionar arquivos|Add files menu/i }).last();
    const add = await visible(composerAdd) ? composerAdd : globalAdd;
    if (!await visible(add)) throw new Error("composer_upload_button_not_visible");
    await add.click({ timeout: 10000 });
    send = page.locator('flow-menu-item[xapfileselectortrigger] > button[role="menuitem"]:visible').last();
  }
  if (!await visible(send)) {
    send = page.getByRole('button', {name:/Enviar mídia|Fazer upload de mídia|Upload media/i}).filter({visible:true}).last();
    await send.waitFor({ state: "visible", timeout: 10000 });
  }

  try {
    const [chooser] = await Promise.all([
      page.waitForEvent("filechooser", { timeout: 30000 }),
      send.click({ timeout: 10000 })
    ]);
    await chooser.setFiles([staged]);
  } catch (error) {
    const stale = page.locator('input[type="file"][name="Filedata"]').last();
    if (await stale.count()) await stale.setInputFiles([]).catch(() => {});
    await page.keyboard.press("Escape").catch(() => {});
    throw new Error(`flow_filechooser_failed:${error.message}`);
  }
}

async function attachReferenceMedia({ page, files, runId, proofDir }) {
  if (!files.length) return { verified: true, references: [], screenshot: null };
  for (const file of files) if (!fs.existsSync(file)) throw new Error(`reference_media_not_found:${file}`);
  const initialCount = await attachmentCount(page);
  const records = [];
  let count = initialCount;

  for (const [index, file] of files.entries()) {
    const staged = stageReference(file, runId, index);
    await uploadReference(page, staged.staged);
    await acceptUploadRightsNotice(page);
    await sleep(2500);
    count = await includeUploadedAsset(page, staged.staged, count);
    records.push({
      order: index + 1,
      requested_file: path.resolve(file),
      requested_sha256: staged.sourceHash,
      staged_file: staged.staged,
      staged_name: path.basename(staged.staged),
      composer_attachment_count: count,
      verified: true
    });
  }

  if (count !== initialCount + files.length) {
    throw new Error(`reference_attachment_count_mismatch:before=${initialCount}:after=${count}:expected=${files.length}`);
  }

  const out = ensureDir(path.resolve(proofDir || dataDir("reference-proofs", String(runId || "FLOW"))));
  const composer = await composerRoot(page);
  const screenshot = path.join(out, "reference-upload-proof.png");
  await composer.screenshot({ path: screenshot });
  const receipt = {
    schema_version: 1,
    checked_at: new Date().toISOString(),
    run_id: runId,
    initial_attachment_count: initialCount,
    final_attachment_count: count,
    screenshot,
    references: records,
    verified: records.every((record) => record.verified) && count === initialCount + files.length
  };
  writeJson(path.join(out, "reference-upload-receipt.json"), receipt);
  return receipt;
}

async function attachSavedFlowCharacter({ page, name, runId, proofDir }) {
  if (!String(name || "").trim()) throw new Error("flow_character_name_missing");
  const initialCount = await attachmentCount(page);
  const include = await openAssetPicker(page);
  const charactersTab = page.getByRole("tab", { name: /Personagens|Characters/i }).last();
  if (await visible(charactersTab)) await charactersTab.click({ force: true, timeout: 10000 });
  const option = page.getByRole("option")
    .filter({ hasText: String(name).trim() })
    .last();
  const finalCount = await includePickerOption(page, option, include, initialCount, `character:${name}`);
  const out = ensureDir(path.resolve(proofDir || dataDir("reference-proofs", String(runId || "FLOW-CHARACTER"))));
  const screenshot = path.join(out, "flow-character-attachment-proof.png");
  await (await composerRoot(page)).screenshot({ path: screenshot });
  const receipt = {
    schema_version: 1,
    checked_at: new Date().toISOString(),
    run_id: runId,
    character_name: name,
    initial_attachment_count: initialCount,
    final_attachment_count: finalCount,
    screenshot,
    verified: finalCount === initialCount + 1
  };
  writeJson(path.join(out, "flow-character-attachment-receipt.json"), receipt);
  return receipt;
}

module.exports = { attachReferenceMedia, attachSavedFlowCharacter, promptBox, composerRoot, attachmentCount, visible, uploadReference };
