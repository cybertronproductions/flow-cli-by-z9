#!/usr/bin/env node
"use strict";

// QA de continuidade de um lote de vídeos em modo Frames (Início/Fim).
// Mede o POUSO de cada cena: SSIM do último frame x keyframe do Fim (e do primeiro x keyframe do Início).
// Abaixo do --threshold a cena não pousou (o corte vai pular). Com --redo, refaz só essas pelo image-direct
// (mesmo prompt, frames e modelo; x2; --max-credits é o teto somado de todas as --rounds), escolhe a melhor e monta best/.
// Sem --redo só mede: 0 crédito.

const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { parseArgs, ensureDir, readJson, writeJson, timestamp, ROOT } = require("../src/common");
const { withFlow, getMediaUrl, downloadSignedMedia } = require("../src/flow-http-contract");

const USAGE = "Usage: flow-forge continuity-qa --manifest lote/manifest.json [--extra refacao/manifest.json,...] [--threshold 0.6] [--redo --max-credits N [--rounds 1]] [--out pasta]";

function ffmpeg(args) {
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", ...args], { encoding: "utf8", windowsHide: true });
  if (r.status !== 0) throw new Error(`ffmpeg: ${(r.stderr || "").slice(0, 200)}`);
}

function lastFrameIndex(video) {
  const r = spawnSync("ffprobe", ["-v", "error", "-count_frames", "-select_streams", "v", "-show_entries", "stream=nb_read_frames", "-of", "csv=p=0", video], { encoding: "utf8", windowsHide: true });
  const frames = Number(String(r.stdout).trim());
  // Falha de medição nunca vira nota ruim: com --redo isso gastaria crédito à toa.
  if (r.status !== 0 || !Number.isInteger(frames) || frames < 1) throw new Error(`ffprobe não contou os frames de ${video}: ${r.error?.message || String(r.stderr).slice(0, 200)}`);
  return frames - 1;
}

function ssim(a, b) {
  const r = spawnSync("ffmpeg", ["-v", "info", "-i", a, "-i", b, "-lavfi", "[0]scale=1280:720[x];[1]scale=1280:720[y];[x][y]ssim", "-f", "null", "-"], { encoding: "utf8", windowsHide: true });
  const m = String(r.stderr).match(/All:([\d.]+)/);
  if (!m) throw new Error(`ssim não mediu ${a} x ${b}: ${r.error?.message || String(r.stderr).slice(-200)}`);
  return Number(Number(m[1]).toFixed(4));
}

// Nota de uma versão: pouso no Fim (o que decide o corte) e saída do Início.
function score(video, keyframes, shot, dir) {
  const tag = path.basename(video, path.extname(video));
  const first = path.join(dir, `${tag}.first.png`);
  const last = path.join(dir, `${tag}.last.png`);
  ffmpeg(["-i", video, "-vf", "select=eq(n\\,0)", "-frames:v", "1", first]);
  ffmpeg(["-i", video, "-vf", `select=eq(n\\,${lastFrameIndex(video)})`, "-frames:v", "1", last]);
  return {
    file: video,
    start: shot.start_media_id ? ssim(first, keyframes[shot.start_media_id]) : null,
    end: shot.end_media_id ? ssim(last, keyframes[shot.end_media_id]) : null
  };
}

const passes = (s, threshold) => (s.start == null || s.start >= threshold) && (s.end == null || s.end >= threshold);
const best = (candidates) => [...candidates].sort((a, b) => (b.end ?? 1) + 0.25 * (b.start ?? 1) - ((a.end ?? 1) + 0.25 * (a.start ?? 1)))[0];

function candidatesFrom(manifest) {
  const out = new Map();
  for (const r of manifest.results || []) {
    for (const m of r.media || []) if (m.file && fs.existsSync(m.file)) out.set(r.name, [...(out.get(r.name) || []), m.file]);
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.manifest) throw new Error(USAGE);
  const manifest = readJson(path.resolve(args.manifest));
  const threshold = Number(args.threshold || 0.6);
  // Limiar inválido (NaN, 60 em vez de 0.6) reprovaria todas as cenas e o --redo pagaria a refação de todas.
  if (!(threshold > 0 && threshold <= 1)) throw new Error(`--threshold inválido (${args.threshold}): use um número entre 0 e 1`);
  const rounds = Number(args.rounds || 1);
  // Teto único para todas as rodadas: cada rodada desconta o que gastou (o image-direct recusa teto inválido).
  let left = Number(args["max-credits"] || 0);
  const qaDir = ensureDir(path.resolve(args.out || path.join(path.dirname(path.resolve(args.manifest)), "continuity-qa")));
  const frameDir = ensureDir(path.join(qaDir, "_frames"));
  const shots = (manifest.results || []).filter((r) => r.start_media_id || r.end_media_id);
  if (!shots.length) throw new Error("Manifesto sem cenas em modo Frames (start_media_id/end_media_id).");

  // Candidatos: o lote + refações anteriores (--extra), por nome de cena.
  const candidates = candidatesFrom(manifest);
  for (const extra of (args.extra || "").split(",").filter(Boolean)) {
    for (const [name, files] of candidatesFrom(readJson(path.resolve(extra)))) candidates.set(name, [...(candidates.get(name) || []), ...files]);
  }

  // Keyframes originais, pelo media_id (URL assinada via RPC).
  const keyframes = {};
  const ids = [...new Set(shots.flatMap((s) => [s.start_media_id, s.end_media_id]).filter(Boolean))];
  const kfDir = ensureDir(path.join(qaDir, "_keyframes"));
  await withFlow(async ({ page }) => {
    for (const id of ids) {
      const file = path.join(kfDir, `${id}.jpg`);
      if (!fs.existsSync(file)) await downloadSignedMedia((await getMediaUrl({ page, mediaId: id })).url, file);
      keyframes[id] = file;
    }
  });

  const scored = new Map();
  const scoreAll = () => {
    for (const shot of shots) {
      const done = new Set((scored.get(shot.name) || []).map((s) => s.file));
      for (const file of candidates.get(shot.name) || []) {
        if (!done.has(file)) scored.set(shot.name, [...(scored.get(shot.name) || []), score(file, keyframes, shot, frameDir)]);
      }
    }
    return shots.filter((s) => !(scored.get(s.name) || []).some((c) => passes(c, threshold)));
  };

  let failing = scoreAll();
  console.log(`[QA] ${shots.length - failing.length}/${shots.length} cenas pousaram (limiar ${threshold})${failing.length ? ` | refazer: ${failing.map((s) => s.name).join(", ")}` : ""}`);
  const redoRuns = [];
  for (let round = 1; args.redo === "true" && failing.length && round <= rounds; round++) {
    const s = manifest.settings || {};
    const model = args.model || s.model;
    const duration = args.duration || s.duration;
    const resolution = args.resolution || s.resolution;
    if (!model || !duration) throw new Error("Manifesto sem modelo/duração (lote antigo): passe --model e --duration.");
    const cap = left;
    // Piores primeiro: se o orçamento não cobre todas, refaz as que mais pulam.
    const worstScore = (s) => Math.min(...(scored.get(s.name) || [{ end: 0 }]).map((c) => c.end ?? 1));
    let todo = [...failing].sort((a, b) => worstScore(a) - worstScore(b));
    let variants = Number(args.variants || 2);
    const attempt = (items, n) => {
      const redoDir = ensureDir(path.join(qaDir, `redo-${round}-${timestamp()}`));
      const prompts = path.join(redoDir, "prompts.json");
      writeJson(prompts, items.map(({ name, prompt, start_media_id, end_media_id }) => ({ name, prompt, start_media_id, end_media_id })));
      const cliArgs = [path.join(ROOT, "scripts", "image-direct.js"), "--prompts", prompts, "--project-id", manifest.project_id, "--kind", "video",
        "--model", model, "--duration", duration, "--aspect", manifest.aspect, "--count", String(n),
        "--max-credits", String(cap), "--submit-all", "--out", redoDir];
      if (resolution) cliArgs.push("--resolution", resolution);
      console.log(`[REDO ${round}] ${items.length} cena(s) x${n}, teto ${cap} créditos`);
      const r = spawnSync(process.execPath, cliArgs, { encoding: "utf8", windowsHide: true });
      process.stdout.write(r.stdout || "");
      process.stderr.write(r.stderr || "");
      return { redoDir, out: `${r.stdout || ""}${r.stderr || ""}`, status: r.status };
    };
    let run = attempt(todo, variants);
    // Teto não cobre: cai pra x1 e, se ainda não couber, refaz só as piores que cabem (custo lido da própria recusa).
    const capHit = run.out.match(/credit_cap: o lote pede \d+ créditos \((\d+) x \d+\)/);
    if (capHit) {
      const perItem = Number(capHit[1]) / variants;
      const fit = Math.floor(cap / perItem);
      if (fit < 1) { console.error(`[REDO ${round}] teto ${cap} não paga nem 1 cena (${perItem} por cena); parei.`); break; }
      variants = 1;
      todo = todo.slice(0, fit);
      console.log(`[REDO ${round}] orçamento ajustado: ${todo.length} cena(s) x1 (${perItem} créditos cada)`);
      run = attempt(todo, 1);
    }
    const redoDir = run.redoDir;
    const redoManifest = path.join(redoDir, "manifest.json");
    if (!fs.existsSync(redoManifest)) { console.error(`[REDO ${round}] image-direct não gerou manifesto (código ${run.status}); parei.`); break; }
    redoRuns.push(redoManifest);
    const redo = readJson(redoManifest);
    left = Math.max(0, left - Math.max(Number(redo.credits_expected) || 0, Number(redo.credits_spent) || 0));
    for (const [name, files] of candidatesFrom(redo)) candidates.set(name, [...(candidates.get(name) || []), ...files]);
    failing = scoreAll();
    console.log(`[REDO ${round}] depois: ${shots.length - failing.length}/${shots.length} pousaram`);
  }

  // best/: a melhor versão de cada cena, com o nome que a montagem espera (<cena>-1.mp4).
  const bestDir = path.join(qaDir, "best");
  fs.rmSync(bestDir, { recursive: true, force: true });
  ensureDir(bestDir);
  const report = shots.map((shot) => {
    const all = scored.get(shot.name) || [];
    const chosen = all.length ? best(all) : null;
    if (chosen) fs.copyFileSync(chosen.file, path.join(bestDir, `${shot.name}-1.mp4`));
    return { shot: shot.name, ok: Boolean(chosen && passes(chosen, threshold)), chosen, candidates: all };
  });
  const summary = { checked_at: new Date().toISOString(), threshold, shots: shots.length, landed: report.filter((r) => r.ok).length, still_bad: report.filter((r) => !r.ok).map((r) => r.shot), redo_runs: redoRuns, best_dir: bestDir };
  writeJson(path.join(qaDir, "continuity-qa.json"), { ...summary, report });
  const worst = report.filter((r) => r.chosen).sort((a, b) => (a.chosen.end ?? 1) - (b.chosen.end ?? 1)).slice(0, 3);
  console.log(`[DONE] pousaram ${summary.landed}/${summary.shots} | ainda ruins: ${summary.still_bad.join(", ") || "nenhuma"} | piores pousos: ${worst.map((r) => `${r.shot}=${r.chosen.end}`).join(" ")} | best=${bestDir}`);
  process.exit(summary.still_bad.length ? 2 : 0);
}

module.exports = { ssim, lastFrameIndex, passes };

if (require.main === module) main().catch((error) => {
  console.error(`[FAIL] ${error.message}`);
  process.exit(1);
});
