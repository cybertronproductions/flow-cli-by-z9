#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { parseArgs, readJson, writeJson, ensureDir } = require("../src/common");
const { buildAgentPrompt, buildImagePrompt, buildVideoPrompt } = require("../src/agent-job-prompt");
const { prepareIdentityPackage } = require("../src/identity-package");
const { validateMusicVideoFastLane } = require("../src/music-video-fast-lane");

function makeRunId(prefix = "FLOW") {
  const stamp = new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 14);
  return `${prefix}-${stamp}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
}

function chunkCopy(copy, maxWords) {
  const sentences = String(copy || "").match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [];
  const chunks = [];
  let current = [];
  for (const sentence of sentences.map((value) => value.trim()).filter(Boolean)) {
    const words = sentence.split(/\s+/);
    if (current.length && current.length + words.length > maxWords) {
      chunks.push(current.join(" "));
      current = [];
    }
    while (words.length > maxWords) chunks.push(words.splice(0, maxWords).join(" "));
    current.push(...words);
  }
  if (current.length) chunks.push(current.join(" "));
  return chunks;
}

function normalizeScenes(source) {
  if (Array.isArray(source.scenes) && source.scenes.length) return source.scenes;
  const chunks = chunkCopy(source.copy, Number(source.words_per_chunk || 22));
  return chunks.map((dialogue, index) => ({ id: `S${String(index + 1).padStart(3, "0")}`, dialogue, scene: source.default_scene || "a believable everyday creator environment" }));
}

function prepareFlowCharacter(source, sourceDir) {
  if (!source.flow_character) return null;
  const item = source.flow_character;
  const evidenceFile = item.evidence_file
    ? (path.isAbsolute(item.evidence_file) ? item.evidence_file : path.resolve(sourceDir, item.evidence_file))
    : null;
  if (evidenceFile && !fs.existsSync(evidenceFile)) throw new Error(`flow_character_evidence_not_found:${evidenceFile}`);
  return {
    name: String(item.name || "").trim(),
    native_voice: item.native_voice === true,
    evidence_file: evidenceFile,
    evidence_sha256: evidenceFile
      ? crypto.createHash("sha256").update(fs.readFileSync(evidenceFile)).digest("hex")
      : null
  };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.manifest || !args.out) {
    console.log("Usage: flow-forge agent-prepare --manifest job.json --out runtime/job");
    process.exit(1);
  }
  const sourcePath = path.resolve(args.manifest);
  const sourceDir = path.dirname(sourcePath);
  const outDir = ensureDir(path.resolve(args.out));
  const source = readJson(sourcePath);
  const runId = source.run_id || makeRunId(source.run_prefix || "FLOWUGC");
  const references = (source.reference_media || []).map((file) => path.isAbsolute(file) ? file : path.resolve(sourceDir, file));
  for (const file of references) if (!fs.existsSync(file)) throw new Error(`reference_media_not_found:${file}`);
  const scenes = normalizeScenes(source).map((scene, index) => ({
    ...scene,
    id: scene.id || `S${String(index + 1).padStart(3, "0")}`,
    duration_seconds: Number(scene.duration_seconds || source.duration_seconds || 6)
  }));
  if (!scenes.length) throw new Error("job_requires_scenes_or_copy");
  const recurringIdentity = source.recurring_identity === true ||
    (source.recurring_identity !== false && references.length > 0);
  const identityPackage = recurringIdentity
    ? prepareIdentityPackage({
        references,
        origin: source.identity_package_origin,
        approval: source.identity_approval,
        gateFile: source.identity_gate_file,
        baseDir: sourceDir
      })
    : null;
  const flowCharacter = prepareFlowCharacter(source, sourceDir);
  const videosOnly = source.videos_only === true;
  const musicVideoContract = validateMusicVideoFastLane({ source, scenes, references, identityPackage });
  const job = {
    kind: "flow-agent-production-job",
    version: 2,
    run_id: runId,
    created_at: new Date().toISOString(),
    project_url: source.project_url || null,
    production_mode: source.production_mode || null,
    music_video_contract: musicVideoContract,
    character: source.character || "@Character",
    casting_direction: source.casting_direction || null,
    voice: source.voice || null,
    speech: source.speech === true,
    flow_character: flowCharacter,
    recurring_identity: recurringIdentity,
    identity_package: identityPackage,
    reference_media: references,
    project_reference_assets: source.project_reference_assets || [],
    storyboard_assets: source.storyboard_assets || [],
    reference_media_policy: videosOnly && flowCharacter
      ? "saved_flow_character_only"
      : references.length
        ? (recurringIdentity ? "attach_once_for_identity" : "attach_once_for_stage")
      : "project_library_only",
    image_model: source.image_model || null,
    video_model: source.video_model || null,
    aspect_ratio: source.aspect_ratio || "9:16",
    mode: source.images_only === true ? "copy_first_agent_image_only" : (videosOnly ? "copy_first_agent_video_only" : "copy_first_agent_two_stage"),
    workflow: source.images_only === true ? ["generate_images"] : (videosOnly ? ["generate_videos"] : ["generate_images", "animate_images"]),
    duration_seconds: Number(source.duration_seconds || 6),
    multishot: source.multishot !== false,
    shots_per_video: Number(source.shots_per_video || 3),
    spend_gate: "required",
    expected_max_credits: source.expected_max_credits == null ? null : Number(source.expected_max_credits),
    estimated_image_credits_per_asset: Number(source.estimated_image_credits_per_asset ?? 5),
    estimated_video_credits_per_asset: Number(source.estimated_video_credits_per_asset || 15),
    video_batch_size: Math.min(4, Math.max(1, Number(source.video_batch_size) || 4)),
    max_agent_recovery_rounds: Number(source.max_agent_recovery_rounds ?? 2),
    scenes,
    expected_assets: scenes.flatMap((scene) => source.images_only === true
      ? [{ scene_id: scene.id, type: "image", name: `${runId}-${scene.id}-IMAGE` }]
      : videosOnly
        ? [{ scene_id: scene.id, type: "video", name: `${runId}-${scene.id}-VIDEO` }]
      : [
          { scene_id: scene.id, type: "image", name: `${runId}-${scene.id}-IMAGE` },
          { scene_id: scene.id, type: "video", name: `${runId}-${scene.id}-VIDEO` }
        ]),
    status: "prepared"
  };
  job.image_prompt = buildImagePrompt(job);
  job.video_prompt = buildVideoPrompt(job);
  job.agent_prompt = buildAgentPrompt(job);
  job.image_prompt_chars = job.image_prompt.length;
  job.video_prompt_chars = job.video_prompt.length;
  job.prompt_chars = job.agent_prompt.length;
  job.delivery = job.prompt_chars <= Number(source.max_message_chars || 50000) ? "single_message" : "requires_scene_chunking";
  writeJson(path.join(outDir, "agent-job.json"), job);
  fs.writeFileSync(path.join(outDir, "agent-image-prompt.txt"), `${job.image_prompt}\n`, "utf8");
  fs.writeFileSync(path.join(outDir, "agent-video-prompt.txt"), `${job.video_prompt}\n`, "utf8");
  fs.writeFileSync(path.join(outDir, "agent-prompt.txt"), `${job.agent_prompt}\n`, "utf8");
  console.log(`[OK] job=${path.join(outDir, "agent-job.json")}`);
  console.log(`[OK] scenes=${scenes.length} expected_assets=${job.expected_assets.length} prompt_chars=${job.prompt_chars} delivery=${job.delivery}`);
  console.log("[SAFE] Prepared only. Nothing was sent to Flow and no credits were spent.");
}

main();
