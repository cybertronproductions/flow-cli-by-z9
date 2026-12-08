#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { parseArgs, readJson, writeJson, ensureDir } = require("../src/common");

function safeId(value) {
  return String(value || "ANIMATION").replace(/[^A-Za-z0-9_-]/g, "_");
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.manifest || !args.out) {
    console.log("Usage: flow-forge animation-prepare --manifest animation.json --out runtime/animation");
    process.exit(1);
  }

  const manifestPath = path.resolve(args.manifest);
  const base = path.dirname(manifestPath);
  const out = ensureDir(path.resolve(args.out));
  const source = readJson(manifestPath);
  const sourceImage = source.source_image
    ? (path.isAbsolute(source.source_image) ? source.source_image : path.resolve(base, source.source_image))
    : null;
  if (!sourceImage || !fs.existsSync(sourceImage)) {
    throw new Error(`source_image_not_found:${sourceImage || "missing"}`);
  }
  if (source.recurring_identity === true) {
    throw new Error("recurring_identity_requires_avatar_route_and_codex_character_sheet");
  }

  const runId = safeId(source.run_id || `ANIMATE-${Date.now()}`);
  const duration = Number(source.duration_seconds || 10);
  if (!Number.isFinite(duration) || duration <= 0) throw new Error("invalid_duration_seconds");
  const aspectRatio = String(source.aspect_ratio || "9:16");
  const frameFormat = aspectRatio === "9:16" ? "vertical 9:16" : aspectRatio === "16:9" ? "landscape 16:9" : aspectRatio;
  const videoModel = String(source.video_model || "Omni Flash");
  const subjectContext = String(source.subject_context || "The attached image is the approved single source frame for this production. Preserve it exactly and do not infer or claim any real-world event.");
  const dialogue = String(source.dialogue || "").trim();
  const silentSpeech = String(source.silent_speech || "").trim();
  const action = String(source.action || "subtle natural movement that preserves the original moment").trim();
  const negativeConstraints = Array.isArray(source.negative_constraints)
    ? source.negative_constraints.map(String).filter(Boolean)
    : [];
  const timeline = Array.isArray(source.timeline) && source.timeline.length
    ? source.timeline.map((item, index) => `SHOT ${index + 1} ${item.range || ""}: ${item.action || item}`).join("\n")
    : `0.0-${duration.toFixed(1)}s: ${action}`;
  const assetName = `${runId}-VIDEO`;

  const prompt = [
    `Execute single-image animation job ${runId}.`,
    "Use the one image attached to this message as the exact first frame and sole visual source.",
    subjectContext,
    "Do not create a replacement still, character sheet, storyboard, new face or new wardrobe.",
    `Create exactly one ${duration}-second ${frameFormat} video named ${assetName} using ${videoModel} multishot.`,
    "The opening frame must reproduce the approved source image exactly. Preserve its character identities, facial geometry, body proportions, wardrobe, visual style and causal continuity throughout.",
    `Timeline:\n${timeline}`,
    dialogue
      ? `Speak exactly this dialogue with natural lip sync: ${JSON.stringify(dialogue)}.`
      : silentSpeech
        ? `No generated dialogue, narration or singing. Only ${silentSpeech}`
        : "No dialogue, narration, singing, lip sync or mouth movements suggesting speech.",
    negativeConstraints.length ? `Hard exclusions: ${negativeConstraints.join("; ")}.` : "",
    "Dynamic physically plausible camera and character motion from frame zero. No subtitles, text, logos, watermark, extra people, duplicated limbs, camera teleportation or identity drift.",
    "Before spending credits, show the cost and wait for operator approval. Report the final asset as completed, queued or failed."
  ].join("\n");

  const job = {
    kind: "flow-agent-production-job",
    version: 2,
    run_id: runId,
    created_at: new Date().toISOString(),
    project_url: source.project_url || null,
    mode: "animate_existing_image",
    workflow: ["animate_existing_image"],
    reference_media: [sourceImage],
    reference_media_policy: "attach_once_for_stage",
    identity_package_origin: "single_existing_first_frame_no_character_sheet_required",
    speech: Boolean(dialogue),
    aspect_ratio: aspectRatio,
    video_model: videoModel,
    duration_seconds: duration,
    shots_per_video: Array.isArray(source.timeline) && source.timeline.length ? source.timeline.length : 1,
    estimated_video_credits_per_asset: Number(source.estimated_video_credits_per_asset || 15),
    max_agent_recovery_rounds: Number(source.max_agent_recovery_rounds ?? 2),
    scenes: [{ id: "ANIMATION", dialogue, action, duration_seconds: duration }],
    expected_assets: [{ scene_id: "ANIMATION", type: "video", name: assetName }],
    image_prompt: "",
    video_prompt: prompt,
    agent_prompt: prompt,
    prompt_chars: prompt.length,
    status: "prepared"
  };
  writeJson(path.join(out, "agent-job.json"), job);
  fs.writeFileSync(path.join(out, "animation-prompt.txt"), `${prompt}\n`, "utf8");
  fs.writeFileSync(path.join(out, "source-image.sha256"), `${crypto.createHash("sha256").update(fs.readFileSync(sourceImage)).digest("hex")}  ${path.basename(sourceImage)}\n`, "utf8");
  console.log(`[OK] job=${path.join(out, "agent-job.json")}`);
  console.log(`[OK] mode=animate_existing_image videos=1 duration=${duration}s`);
  console.log("[SAFE] Prepared only. No character sheet, storyboard, browser action or credits.");
}

try {
  main();
} catch (error) {
  console.error(`[FAIL] ${error.message}`);
  process.exit(1);
}
