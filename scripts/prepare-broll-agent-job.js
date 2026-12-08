#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { parseArgs, readJson, writeJson, ensureDir } = require("../src/common");

function abs(base, file) { return path.isAbsolute(file) ? file : path.resolve(base, file); }
function safeId(value, index) { return String(value || `SCENE_${String(index + 1).padStart(2, "0")}`).replace(/[^A-Za-z0-9_-]/g, "_"); }

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.manifest || !args.out) {
    console.log("Usage: flow-forge broll-agent-prepare --manifest avatar-job.json --out runtime/broll [--duration 6]");
    process.exit(1);
  }
  const inputPath = path.resolve(args.manifest);
  const base = path.dirname(inputPath);
  const source = readJson(inputPath);
  const out = ensureDir(path.resolve(args.out));
  const duration = Number(args.duration || 6);
  const runId = `${source.run_id || "FLOW"}-BROLL`;
  const refs = (source.product_reference_media || source.broll_reference_media || []).map((file) => abs(base, file));
  for (const file of refs) if (!fs.existsSync(file)) throw new Error(`broll_reference_not_found:${file}`);
  const requiresProductReference = source.requires_product_reference === true;

  const assets = [];
  for (const [sceneIndex, scene] of (source.scenes || []).entries()) {
    const sceneId = safeId(scene.id || scene.scene_id, sceneIndex);
    const requested = Array.isArray(scene.brolls) && scene.brolls.length ? scene.brolls : [{
      anchor_text: scene.dialogue || scene.copy || scene.text,
      direction: scene.broll_direction || scene.direction || scene.action,
      duration_seconds: duration
    }];
    requested.forEach((broll, brollIndex) => assets.push({
      scene_id: sceneId,
      broll_id: `${sceneId}-B${String(brollIndex + 1).padStart(2, "0")}`,
      output_name: broll.output_name || broll.asset_id || scene.output_name || null,
      anchor_text: broll.anchor_text || scene.dialogue || scene.copy || "",
      direction: broll.direction || "literal visual proof of the spoken claim",
      editorial_function: broll.editorial_function || scene.editorial_function || "literal B-roll that advances the copy",
      camera: broll.camera || scene.camera || null,
      secondary_physics: broll.secondary_physics || scene.secondary_physics || null,
      negative_constraints: broll.negative_constraints || scene.negative_constraints || null,
      shots: (broll.five_microshots || broll.shots || scene.five_microshots || scene.shots || []).map((shot) => ({
        ...shot,
        range: shot.range || shot.window
      })),
      duration_seconds: Number(broll.duration_seconds || duration),
      name: `${runId}-${sceneId}-B${String(brollIndex + 1).padStart(2, "0")}`
    }));
  }
  if (!assets.length) throw new Error("broll_job_requires_scenes");

  const blocks = assets.map((asset) => [
    `B-ROLL ${asset.broll_id} — ASSET NAME: ${asset.name}`,
    `COPY ANCHOR: ${JSON.stringify(asset.anchor_text)}`,
    `VISUAL PROOF: ${asset.direction}`,
    `Create exactly one ${asset.duration_seconds}-second vertical 9:16 B-roll video for this semantic beat. No dialogue, narration, lip sync, captions, text, logos or music. The first 1.5 seconds must communicate the copy anchor immediately. Use natural handheld UGC/documentary realism, physically believable materials, clean composition and one clear action. Do not show the recurring avatar unless this asset explicitly requests her hands or product interaction.`
  ].join("\n")).join("\n\n");

  const prompt = [
    `Execute complete Flow Ultra B-ROLL job ${runId} as one production request.`,
    "Use Gemini Omni inside Google Flow only. Never use Gemini API, Veo or any external provider.",
    "The spoken copy anchors below are the source of truth. Every B-roll must literally support what is being said at that exact moment; reject generic filler, random lifestyle imagery and visuals that contradict the claim.",
    "Generate each asset as a separate vertical 9:16 clip. Keep motion immediate and editable. These clips will overlay an existing avatar performance, so they must contain no speech and no mouth movements suggesting speech.",
    "Every attached reference in this B-roll job is a PRODUCT reference, never a facial-identity reference. Preserve the official product exactly. Never invent packaging, labels, seams, colors, logos, cuts or colours. For sensitive-body claims, use tasteful indirect visual metaphors, fabric close-ups, heat/moisture demonstrations and everyday actions; no explicit anatomy.",
    "Generate serially in listed order. Never regenerate a completed asset. Retry only failed names. At the end report every requested asset as completed, queued or failed.",
    "",
    blocks
  ].join("\n");

  const job = {
    kind: "flow-agent-production-job",
    version: 2,
    run_id: runId,
    project_url: source.project_url || null,
    reference_media: refs,
    reference_media_policy: refs.length ? "attach_once_for_stage" : "project_library_only",
    reference_roles: refs.map((file, index) => ({ order: index + 1, role: "official_product", file })),
    reference_requirements: { official_product_minimum: requiresProductReference ? 1 : 0 },
    ready_to_send: !requiresProductReference || refs.length > 0,
    send_blocked_reason: requiresProductReference && refs.length === 0 ? "official_product_reference_required" : null,
    mode: "broll_omni_video_only",
    scenes: assets.map((asset) => ({
      id: asset.scene_id,
      dialogue: asset.anchor_text,
      broll_id: asset.broll_id,
      output_name: asset.output_name || asset.name,
      duration_seconds: asset.duration_seconds,
      action: asset.direction,
      editorial_function: asset.editorial_function,
      camera: asset.camera,
      secondary_physics: asset.secondary_physics,
      negative_constraints: asset.negative_constraints,
      shots: asset.shots
    })),
    expected_assets: assets.map((asset) => ({ scene_id: asset.scene_id, broll_id: asset.broll_id, type: "video", name: asset.output_name || asset.name })),
    workflow: ["generate_videos"],
    duration_seconds: duration,
    multishot: true,
    shots_per_video: 5,
    speech: false,
    estimated_video_credits_per_asset: Number(source.estimated_video_credits_per_asset || 15),
    image_prompt: "",
    video_prompt: prompt,
    assets,
    prompt_chars: prompt.length,
    delivery: "single_message",
    agent_prompt: prompt
  };
  writeJson(path.join(out, "broll-agent-job.json"), job);
  fs.writeFileSync(path.join(out, "BROLL-AGENT-PROMPT.txt"), `${prompt}\n`, "utf8");
  console.log(JSON.stringify({ ok: true, run_id: runId, brolls: assets.length, prompt_chars: prompt.length, ready_to_send: job.ready_to_send, out }));
}

try { main(); } catch (error) { console.error(`[FAIL] ${error.message}`); process.exit(1); }
