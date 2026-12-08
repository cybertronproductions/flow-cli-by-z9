#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { parseArgs, readJson, normalizeJobs } = require("../src/common");
const { assertRecurringIdentityApproved } = require("../src/identity-package");

function validateQueue(file, type) {
  const jobs = normalizeJobs(readJson(file));
  const errors = [];
  const ids = new Set();
  for (const job of jobs) {
    if (!job.job_id) errors.push(`${type}:missing_job_id`);
    if (ids.has(job.job_id)) errors.push(`${type}:duplicate:${job.job_id}`);
    ids.add(job.job_id);
    if (!String(job.prompt || "").trim()) errors.push(`${job.job_id}:empty_prompt`);
    for (const reference of job.reference_images || []) if (!fs.existsSync(reference)) errors.push(`${job.job_id}:missing_reference:${reference}`);
    if (job.audio_file && !fs.existsSync(job.audio_file)) errors.push(`${job.job_id}:missing_audio:${job.audio_file}`);
    if (type === "video" && job.duration_seconds !== 10) errors.push(`${job.job_id}:duration_must_be_10s`);
    if (job.aspect_ratio !== "9:16") errors.push(`${job.job_id}:aspect_must_be_9:16`);
  }
  return { count: jobs.length, errors };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.pipeline) { console.log("Usage: flow-forge pipeline-validate --pipeline runtime/project/pipeline.json"); process.exit(1); }
  const pipelinePath = path.resolve(args.pipeline);
  const pipeline = readJson(pipelinePath);
  assertRecurringIdentityApproved({
    recurring_identity: pipeline.recurring_identity === true,
    identity_package: pipeline.avatar?.identity_package
  }, pipelinePath);
  const images = validateQueue(pipeline.image_queue, "image");
  const videos = validateQueue(pipeline.video_queue, "video");
  const errors = [...images.errors, ...videos.errors];
  if (errors.length) {
    console.error(`[FAIL] ${errors.length} pipeline issue(s)`);
    errors.forEach((error) => console.error(`- ${error}`));
    process.exit(2);
  }
  console.log(`[OK] pipeline=${pipelinePath}`);
  console.log(`[OK] images=${images.count} videos=${videos.count} invalid=0`);
  console.log("[SAFE] Offline validation only. No browser action and no credits spent.");
}

main();
