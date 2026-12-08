#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { spawnSync } = require("node:child_process");
const { parseArgs, readJson, writeJson, ensureDir } = require("../src/common");

function hashFile(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

function normalize(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function safeId(value, fallback) {
  return String(value || fallback).replace(/[^A-Za-z0-9_-]/g, "_");
}

function absoluteFrom(base, file) {
  return path.isAbsolute(file) ? file : path.resolve(base, file);
}

function splitCopy(copy, targetWords = 30) {
  const sentences = String(copy || "").match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [];
  const chunks = [];
  let current = [];
  for (const sentence of sentences.map(normalize).filter(Boolean)) {
    const words = sentence.split(/\s+/);
    if (current.length && current.length + words.length > targetWords + 5) {
      chunks.push(current.join(" "));
      current = [];
    }
    current.push(...words);
    if (current.length >= targetWords - 4) {
      chunks.push(current.join(" "));
      current = [];
    }
  }
  if (current.length) chunks.push(current.join(" "));
  return chunks;
}

function reconcileCopy(master, scenes) {
  const fromScenes = normalize(scenes.map((scene) => scene.dialogue || "").join(" "));
  if (normalize(master) !== fromScenes) {
    throw new Error("copy_lock_mismatch: a soma dos dialogues nao reproduz a copy completa");
  }
}

function runNode(script, args, cwd) {
  const result = spawnSync(process.execPath, [path.join(__dirname, script), ...args], {
    cwd,
    encoding: "utf8",
    windowsHide: true
  });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.status !== 0) throw new Error(`${script}_failed`);
}

function storyboardPrompt(runId, label, scenes, references) {
  const frames = scenes.map((scene) => [
    `FRAME ${scene.id}`,
    `Literal copy: ${JSON.stringify(scene.dialogue)}`,
    `DR function: ${scene.editorial_function || "advance the ad"}`,
    `Environment: ${scene.scene || "believable creator environment"}`,
    `Action: ${scene.action || scene.image_prompt || "natural action supporting the copy"}`,
    `Product/B-roll: ${scene.broll_direction || "only when supported by an official product reference"}`
  ].join("\n")).join("\n\n");

  return [
    `Create STORYBOARD-${label} for production ${runId}.`,
    "Vertical 9:16 editorial storyboard sheet. It is a planning image, never a first frame.",
    `Use attached reference 1 as the primary facial identity. Use attached reference 2 only as the identity map. They must depict the same person. Reference count: ${references.length}.`,
    "The character sheet was prepared outside Flow. Never create, regenerate, correct, expand or replace it inside Flow.",
    "Create one clean numbered grid covering every listed frame in order. Preserve the same face, age, skin, hair, body proportions and characteristic asymmetry.",
    "Show the actual environments, framing, actions, emotional intention and official product placement that the final videos will use.",
    "No TikTok UI, subtitles, watermark, fake product, invented logo or unrelated media from the project.",
    "",
    frames
  ].join("\n");
}

function identityReviewHtml(refs, hashes) {
  const cards = refs.slice(0, 2).map((file, index) => `
    <article>
      <h2>${index === 0 ? "1. Selfie mestre" : "2. Character sheet"}</h2>
      <img src="${new URL(`file:///${file.replace(/\\/g, "/")}`).href}" alt="Referencia ${index + 1}">
      <p>${path.basename(file)}</p>
      <code>${hashes[index]}</code>
    </article>`).join("");
  return `<!doctype html><html lang="pt-BR"><meta charset="utf-8">
  <title>Gate de identidade</title>
  <style>body{font:16px system-ui;background:#101114;color:#fff;margin:32px}main{display:grid;grid-template-columns:1fr 1fr;gap:24px}article{background:#191b20;padding:18px;border-radius:18px}img{width:100%;max-height:70vh;object-fit:contain;background:#000;border-radius:12px}code{font-size:11px;color:#9dd}</style>
  <h1>GATE: as duas imagens mostram exatamente a mesma pessoa?</h1>
  <p>Se a resposta nao for um sim imediato, pare antes de gastar creditos.</p><main>${cards}</main></html>`;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.manifest || !args.out) {
    console.log("Usage: flow-forge creative-prepare --manifest criativo.json --out runtime/campanha");
    process.exit(1);
  }

  const manifestPath = path.resolve(args.manifest);
  const base = path.dirname(manifestPath);
  const out = ensureDir(path.resolve(args.out));
  const source = readJson(manifestPath);
  const runId = safeId(source.run_id, `DTC-${Date.now()}`);
  const copy = normalize(source.copy);
  if (!copy) throw new Error("copy_required");

  const identityRefs = (source.reference_media || []).map((file) => absoluteFrom(base, file));
  if (identityRefs.length === 1) {
    throw new Error("character_sheet_missing:generate_in_codex_chatgpt_before_flow_never_inside_flow");
  }
  if (identityRefs.length !== 2) {
    throw new Error("recurring_avatar_requires_exactly_two_local_references:selfie_then_codex_character_sheet");
  }
  identityRefs.forEach((file) => {
    if (!fs.existsSync(file)) throw new Error(`identity_reference_not_found:${file}`);
  });
  const identityHashes = identityRefs.map(hashFile);
  if (identityHashes[0] === identityHashes[1]) throw new Error("identity_references_are_duplicate_files");

  const productRefs = (source.product_reference_media || []).map((file) => absoluteFrom(base, file));
  productRefs.forEach((file) => {
    if (!fs.existsSync(file)) throw new Error(`product_reference_not_found:${file}`);
  });
  if (source.requires_product_reference === true && productRefs.length === 0) {
    throw new Error("official_product_reference_required");
  }

  let scenes = Array.isArray(source.scenes) && source.scenes.length
    ? source.scenes
    : splitCopy(copy, Number(source.words_per_scene || 30)).map((dialogue, index) => ({
        id: `S${String(index + 1).padStart(3, "0")}`,
        dialogue,
        editorial_function: index === 0 ? "hook" : "advance the argument",
        scene: source.default_scene || "believable natural creator environment"
      }));
  scenes = scenes.map((scene, index) => ({
    ...scene,
    id: safeId(scene.id, `S${String(index + 1).padStart(3, "0")}`),
    dialogue: normalize(scene.dialogue),
    duration_seconds: Number(scene.duration_seconds || source.duration_seconds || 10)
  }));
  if (scenes.some((scene) => !scene.dialogue)) throw new Error("every_scene_requires_literal_dialogue");
  reconcileCopy(copy, scenes);

  const midpoint = Math.ceil(scenes.length / 2);
  const secondHalf = scenes.slice(midpoint);
  const halves = [scenes.slice(0, midpoint), secondHalf.length ? secondHalf : scenes.slice(-1)];
  const storyboardScenes = halves.map((items, index) => ({
    id: `STORYBOARD_${index === 0 ? "A" : "B"}`,
    dialogue: items.map((item) => item.dialogue).join(" "),
    editorial_function: `visual map for scenes ${items[0].id} through ${items.at(-1).id}`,
    scene: "one vertical 9:16 numbered storyboard grid",
    image_prompt: storyboardPrompt(runId, index === 0 ? "A" : "B", items, identityRefs),
    duration_seconds: 10
  }));

  const storyboardManifest = {
    run_id: `${runId}-BOARD`,
    project_url: source.project_url || null,
    copy,
    images_only: true,
    speech: false,
    recurring_identity: true,
    character: "the exact creator attached to this message",
    identity_package_origin: "prepared_and_approved_outside_flow",
    identity_gate_file: path.join(out, "creative-manifest.json"),
    reference_media: identityRefs,
    image_model: source.image_model || "Nano Banana 2",
    expected_max_credits: source.storyboard_max_credits || null,
    scenes: storyboardScenes
  };
  const avatarManifest = {
    ...source,
    run_id: `${runId}-MAIN`,
    copy,
    recurring_identity: true,
    reference_media: identityRefs,
    identity_package_origin: "prepared_and_approved_outside_flow",
    identity_gate_file: path.join(out, "creative-manifest.json"),
    product_reference_media: productRefs,
    storyboard_assets: storyboardScenes.map((scene) => `${runId}-BOARD-${scene.id}-IMAGE`),
    project_reference_assets: [],
    images_only: false,
    scenes
  };
  const brollManifest = {
    ...source,
    run_id: `${runId}-MAIN`,
    copy,
    reference_media: [],
    product_reference_media: productRefs,
    scenes
  };

  const phase1 = ensureDir(path.join(out, "01-storyboards"));
  const phase2 = ensureDir(path.join(out, "02-avatar-scenes"));
  const phase3 = ensureDir(path.join(out, "03-product-brolls"));
  writeJson(path.join(phase1, "manifest.json"), storyboardManifest);
  writeJson(path.join(phase2, "manifest.json"), avatarManifest);
  writeJson(path.join(phase3, "manifest.json"), brollManifest);

  runNode("prepare-agent-job.js", ["--manifest", path.join(phase1, "manifest.json"), "--out", phase1], out);
  runNode("prepare-agent-job.js", ["--manifest", path.join(phase2, "manifest.json"), "--out", phase2], out);
  runNode("prepare-broll-agent-job.js", ["--manifest", path.join(phase3, "manifest.json"), "--out", phase3], out);

  fs.writeFileSync(path.join(out, "COPY-LOCK.txt"), `${copy}\n`, "utf8");
  fs.writeFileSync(path.join(out, "IDENTITY-CHECK.html"), identityReviewHtml(identityRefs, identityHashes), "utf8");
  const summary = {
    schema_version: 1,
    run_id: runId,
    copy_sha256: crypto.createHash("sha256").update(copy).digest("hex"),
    identity: identityRefs.map((file, index) => ({ order: index + 1, role: index === 0 ? "master_selfie" : "character_sheet", file, sha256: identityHashes[index] })),
    identity_package_origin: "codex_chatgpt_outside_flow",
    product_references: productRefs.map((file) => ({ file, sha256: hashFile(file) })),
    scenes: scenes.length,
    storyboard_sheets: storyboardScenes.length,
    expected_avatar_assets: scenes.length * 2,
    expected_broll_assets: scenes.reduce((sum, scene) => sum + (scene.brolls?.length || 1), 0),
    gates: {
      copy_locked: true,
      identity_files_distinct: true,
      identity_visual_review: "REQUIRED",
      storyboard_approved: false,
      paid_generation_authorized: false
    }
  };
  writeJson(path.join(out, "creative-manifest.json"), summary);

  const runbook = [
    `# Runbook — ${runId}`,
    "",
    "## 1. Gate de identidade — zero creditos",
    `Abra: ${path.join(out, "IDENTITY-CHECK.html")}`,
    "Confirme que selfie e sheet mostram a mesma pessoa.",
    "",
    "## 2. Conferir anexos no Flow — zero creditos",
    `flow-z9 reference-audit --job "${path.join(phase1, "agent-job.json")}" --out "${path.join(out, "identity-proof")}" --new-session true`,
    "",
    "## 3. Aprovar a identidade com a prova salva",
    `flow-z9 creative-approve --out "${out}" --gate identity --evidence "ARQUIVO_DE_PROVA" --confirm true`,
    "",
    "## 4. Gerar as duas storyboards",
    `flow-z9 creative-run --out "${out}" --stage storyboards --execute true --approve-max-credits LIMITE --stop-at-balance PISO`,
    "",
    "## 5. Aprovar as storyboards com screenshot ou arquivo baixado",
    `flow-z9 creative-approve --out "${out}" --gate storyboard --evidence "ARQUIVO_DE_PROVA" --confirm true`,
    "",
    "## 6. Gerar as stills; a CLI pausa antes dos videos",
    `flow-z9 creative-run --out "${out}" --stage avatar --execute true --approve-max-credits LIMITE --stop-at-balance PISO`,
    "",
    "## 7. Conferir as stills e liberar os videos",
    `flow-z9 creative-run --out "${out}" --stage avatar --execute true --approve-max-credits LIMITE --stop-at-balance PISO --face-gate-evidence "ARQUIVO_DE_PROVA_DAS_STILLS" --confirm-face-gate true`,
    "",
    "## 8. Gerar B-rolls de produto",
    `flow-z9 creative-run --out "${out}" --stage brolls --execute true --approve-max-credits LIMITE --stop-at-balance PISO`,
    "",
    "## 9. Baixar e revisar",
    `flow-z9 media-download --type video --discover-cdp true --project-url "${source.project_url || "URL_DO_PROJETO"}" --out "${path.join(out, "downloads")}"`,
    "",
    "Nunca use --execute true sem conferir o teto, o piso e o custo mostrado pelo Flow."
  ].join("\n");
  fs.writeFileSync(path.join(out, "RUNBOOK.md"), `${runbook}\n`, "utf8");

  console.log(`[READY] creative=${runId} scenes=${scenes.length} storyboards=${storyboardScenes.length}`);
  console.log(`[GATE] Abra ${path.join(out, "IDENTITY-CHECK.html")} antes de qualquer geracao paga.`);
  console.log("[SAFE] Tudo foi apenas preparado. Nenhum prompt foi enviado e nenhum credito foi gasto.");
}

try {
  main();
} catch (error) {
  console.error(`[FAIL] ${error.message}`);
  process.exit(1);
}
