#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { parseArgs, readJson, writeJson } = require("../src/common");

function normalize(value) {
  return String(value || "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function editDistance(a, b) {
  const previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diagonal = previous[0];
    previous[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const old = previous[j];
      previous[j] = Math.min(previous[j] + 1, previous[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
      diagonal = old;
    }
  }
  return previous[b.length];
}

function wordsFromTranscript(transcript) {
  return (transcript.segments || []).flatMap((segment) => (segment.words || []).map((word) => ({
    text: normalize(word.word),
    raw: String(word.word || "").trim(),
    start: Number(word.start),
    end: Number(word.end)
  }))).filter((word) => word.text);
}

function bestWindow(words, query, minIndex) {
  const q = normalize(query).split(" ").filter(Boolean);
  let best = null;
  const minLength = Math.max(2, q.length - 4);
  const maxLength = q.length + 5;
  for (let start = Math.max(0, minIndex); start < words.length; start++) {
    for (let length = minLength; length <= maxLength && start + length <= words.length; length++) {
      const candidate = words.slice(start, start + length).flatMap((word) => word.text.split(" "));
      const distance = editDistance(q, candidate);
      const score = 1 - distance / Math.max(q.length, candidate.length, 1);
      if (!best || score > best.score) best = { start, length, score, query_tokens: q.length };
    }
    if (best?.score >= 0.98 && start > best.start + 20) break;
  }
  return best;
}

function findScenes(raw) {
  if (Array.isArray(raw)) return raw;
  if (Array.isArray(raw.scenes)) return raw.scenes;
  throw new Error("Scenes JSON must contain a scenes array.");
}

function sceneCopy(scene) {
  return scene.copy || scene.dialogue || scene.text || "";
}

function assetCopy(asset, scene) {
  return asset.anchor_text || asset.copy || sceneCopy(scene);
}

function sourceWindow(asset, desiredDuration) {
  const sourceIn = Number.isFinite(Number(asset.source_in)) ? Math.max(0, Number(asset.source_in)) : 0;
  const explicitOut = Number(asset.source_out);
  const fallbackDuration = Number(asset.duration_seconds || 6);
  const maxDuration = Number.isFinite(explicitOut) && explicitOut > sourceIn
    ? explicitOut - sourceIn
    : fallbackDuration;
  const duration = Math.min(maxDuration, desiredDuration);
  return {
    duration,
    source_in: Number(sourceIn.toFixed(3)),
    source_out: Number((sourceIn + duration).toFixed(3))
  };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  for (const required of ["transcript", "scenes", "assets", "out"]) {
    if (!args[required]) throw new Error(`Missing --${required}`);
  }
  const transcript = readJson(path.resolve(args.transcript));
  const scenes = findScenes(readJson(path.resolve(args.scenes)));
  const assetMap = readJson(path.resolve(args.assets));
  const words = wordsFromTranscript(transcript);
  const byScene = new Map(scenes.map((scene) => [String(scene.scene_id || scene.id).padStart(3, "0"), scene]));
  const timeline = [];
  let cursor = 0;

  for (const asset of assetMap.assets || []) {
    const sceneId = String(asset.scene_id).padStart(3, "0");
    const scene = byScene.get(sceneId);
    if (!scene) {
      timeline.push({ scene_id: sceneId, status: "scene_missing", asset: asset.file });
      continue;
    }
    const copy = assetCopy(asset, scene);
    if (Number.isFinite(Number(asset.speech_start)) && Number.isFinite(Number(asset.speech_end))) {
      const speechStart = Number(asset.speech_start);
      const speechEnd = Number(asset.speech_end);
      const desiredStart = Math.max(0, speechStart - 0.08);
      const window = sourceWindow(asset, Math.max(0.6, speechEnd + 0.1 - desiredStart));
      timeline.push({
        scene_id: sceneId,
        status: "aligned",
        copy,
        asset: asset.file,
        timeline_start: Number(desiredStart.toFixed(3)),
        timeline_end: Number((desiredStart + window.duration).toFixed(3)),
        source_in: window.source_in,
        source_out: window.source_out,
        speech_start: Number(speechStart.toFixed(3)),
        speech_end: Number(speechEnd.toFixed(3)),
        confidence: 1,
        alignment_source: "reviewed_whisper_anchor",
        editorial_style: "Alberes + Gustavo / ARMAGEDON: copy-first, hard visual proof, clean cut on semantic beat"
      });
      const after = words.findIndex((word) => word.start >= speechEnd);
      if (after >= 0) cursor = after;
      continue;
    }
    const match = bestWindow(words, copy, cursor);
    if (!match || match.score < Number(args["min-score"] || 0.52)) {
      timeline.push({ scene_id: sceneId, status: "alignment_review", copy, asset: asset.file, score: match?.score || 0 });
      continue;
    }
    const matched = words.slice(match.start, match.start + match.length);
    const speechStart = matched[0].start;
    const speechEnd = matched[matched.length - 1].end;
    const desiredStart = Math.max(0, speechStart - 0.08);
    const desiredEnd = speechEnd + 0.1;
    const window = sourceWindow(asset, Math.max(0.6, desiredEnd - desiredStart));
    timeline.push({
      scene_id: sceneId,
      status: "aligned",
      copy,
      asset: asset.file,
      timeline_start: Number(desiredStart.toFixed(3)),
      timeline_end: Number((desiredStart + window.duration).toFixed(3)),
      source_in: window.source_in,
      source_out: window.source_out,
      speech_start: Number(speechStart.toFixed(3)),
      speech_end: Number(speechEnd.toFixed(3)),
      confidence: Number(match.score.toFixed(3)),
      editorial_style: "Alberes + Gustavo / ARMAGEDON: copy-first, hard visual proof, clean cut on semantic beat"
    });
    cursor = match.start + match.length;
  }

  const selected = new Set((assetMap.assets || []).map((asset) => String(asset.scene_id).padStart(3, "0")));
  const gaps = scenes.filter((scene) => !selected.has(String(scene.scene_id || scene.id).padStart(3, "0"))).map((scene) => ({
    scene_id: String(scene.scene_id || scene.id).padStart(3, "0"),
    copy: sceneCopy(scene),
    status: "leave_for_next_editor"
  }));
  const output = {
    schema_version: 1,
    generated_at: new Date().toISOString(),
    base_video: assetMap.base_video || null,
    policy: { preserve_base_audio: true, overlay_only: true, generate_missing: false },
    summary: {
      assets: (assetMap.assets || []).length,
      aligned: timeline.filter((item) => item.status === "aligned").length,
      review: timeline.filter((item) => item.status !== "aligned").length,
      gaps_for_next_editor: gaps.length
    },
    timeline,
    gaps
  };
  writeJson(path.resolve(args.out), output);
  console.log(JSON.stringify(output.summary));
  if (output.summary.review) process.exitCode = 2;
}

try { main(); } catch (error) { console.error(`[FAIL] ${error.message}`); process.exit(1); }
