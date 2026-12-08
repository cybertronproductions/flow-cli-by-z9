#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { parseArgs, readJson, writeJson, ensureDir } = require("../src/common");
const { imagePrompt, videoPrompt } = require("../src/avatar-prompts");
const { prepareIdentityPackage } = require("../src/identity-package");

function absoluteFrom(base, value) {
  if (!value) return null;
  return path.isAbsolute(value) ? value : path.resolve(base, value);
}

function requireFile(file, label) {
  if (!file || !fs.existsSync(file)) throw new Error(`${label}_not_found:${file || "missing"}`);
  return file;
}

function extractFirstFrame(video, output) {
  ensureDir(path.dirname(output));
  const result = spawnSync("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", "-ss", "0.1", "-i", video, "-frames:v", "1", output], { encoding: "utf8", windowsHide: true });
  if (result.status !== 0) throw new Error(`first_frame_extract_failed:${result.stderr || result.stdout}`);
  return output;
}

function retryPolicy(raw = {}) {
  return {
    max_attempts: Number(raw.max_attempts || 3),
    backoff_seconds: raw.backoff_seconds || [20, 60, 180],
    retryable_reasons: raw.retryable_reasons || ["rate_limit", "temporary_error", "network_error", "pending_timeout"]
  };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.manifest || !args.out) {
    console.log("Usage: flow-forge pipeline-prepare --manifest avatar-project.json --out runtime/project");
    process.exit(1);
  }

  const manifestPath = path.resolve(args.manifest);
  const manifestDir = path.dirname(manifestPath);
  const outputDir = ensureDir(path.resolve(args.out));
  const source = readJson(manifestPath);
  const avatar = source.avatar || {};
  const avatarName = String(avatar.name || "the creator").trim();
  let references = (avatar.reference_images || []).map((file) => requireFile(absoluteFrom(manifestDir, file), "reference_image"));
  if (!references.length && avatar.source_video) {
    const sourceVideo = requireFile(absoluteFrom(manifestDir, avatar.source_video), "source_video");
    references = [extractFirstFrame(sourceVideo, path.join(outputDir, "assets", "avatar-first-frame.png"))];
    if (avatar.character_sheet) {
      references.push(requireFile(absoluteFrom(manifestDir, avatar.character_sheet), "character_sheet"));
    }
  }
  const identityPackage = prepareIdentityPackage({
    references,
    origin: avatar.identity_package_origin || source.identity_package_origin,
    approval: avatar.identity_approval || source.identity_approval,
    gateFile: avatar.identity_gate_file || source.identity_gate_file,
    baseDir: manifestDir
  });

  const policy = retryPolicy(source.retry);
  const common = { status: "pending", attempts: 0, retry: policy, created_at: new Date().toISOString() };
  const imageJobs = (source.images || []).map((item, index) => ({
    ...common,
    job_id: item.id || `IMG_${String(index + 1).padStart(3, "0")}`,
    type: "image",
    avatar_name: avatarName,
    prompt: item.prompt || imagePrompt({ avatarName, ...item }),
    reference_images: item.reference_images?.map((file) => absoluteFrom(manifestDir, file)) || references,
    model: item.model || source.defaults?.image_model || "nano_banana_2",
    aspect_ratio: item.aspect_ratio || source.defaults?.aspect_ratio || "9:16",
    outputs_per_prompt: Number(item.outputs_per_prompt || 1),
    expected_file: item.expected_file || `${item.id || `IMG_${String(index + 1).padStart(3, "0")}`}.png`
  }));

  const videoJobs = (source.videos || []).map((item, index) => {
    const audio = absoluteFrom(manifestDir, item.audio_file);
    if (audio) requireFile(audio, "audio_file");
    return {
      ...common,
      job_id: item.id || `UGC_${String(index + 1).padStart(2, "0")}`,
      type: "video",
      sequence_index: index + 1,
      avatar_name: avatarName,
      prompt: item.prompt || videoPrompt({ avatarName, ...item, hasAudio: Boolean(audio), continuation: index > 0 }),
      model: item.model || source.defaults?.video_model || "gemini_omni_flash",
      aspect_ratio: item.aspect_ratio || source.defaults?.aspect_ratio || "9:16",
      duration_seconds: Number(item.duration_seconds || 10),
      audio_file: audio,
      reference_images: references,
      first_frame_strategy: index === 0 ? "identity_reference" : "previous_approved_last_frame",
      previous_job_id: index === 0 ? null : (source.videos[index - 1].id || `UGC_${String(index).padStart(2, "0")}`),
      expected_file: item.expected_file || `${item.id || `UGC_${String(index + 1).padStart(2, "0")}`}.mp4`
    };
  });

  const pipeline = {
    kind: "flow-avatar-pipeline",
    version: 1,
    created_at: new Date().toISOString(),
    source_manifest: manifestPath,
    project_url: source.project_url || null,
    recurring_identity: true,
    avatar: {
      name: avatarName,
      reference_images: references,
      identity_package: identityPackage
    },
    policy: {
      browser: source.browser || "chrome",
      max_in_flight: Number(source.max_in_flight || 1),
      spend_confirmation_required: true,
      screenshots_enabled: false,
      retry: policy
    },
    counts: { images: imageJobs.length, videos: videoJobs.length },
    image_queue: path.join(outputDir, "images.queue.json"),
    video_queue: path.join(outputDir, "videos.queue.json")
  };
  writeJson(pipeline.image_queue, { kind: "flow-avatar-image-queue", jobs: imageJobs });
  writeJson(pipeline.video_queue, { kind: "flow-avatar-video-queue", jobs: videoJobs });
  writeJson(path.join(outputDir, "pipeline.json"), pipeline);
  console.log(`[OK] pipeline=${path.join(outputDir, "pipeline.json")}`);
  console.log(`[OK] images=${imageJobs.length} videos=${videoJobs.length} avatar=${avatarName}`);
  console.log("[SAFE] Queue prepared only. No browser action and no credits spent.");
}

main();
