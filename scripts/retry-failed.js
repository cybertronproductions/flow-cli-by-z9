#!/usr/bin/env node
"use strict";

const path = require("node:path");
const { parseArgs, readJson, writeJson, normalizeJobs } = require("../src/common");

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.queue) { console.log("Usage: flow-forge retry-failed --queue <queue.json>"); process.exit(1); }
  const queuePath = path.resolve(args.queue);
  const queue = readJson(queuePath);
  const jobs = normalizeJobs(queue);
  let reset = 0;
  for (const job of jobs) {
    const retryable = job.retry?.retryable_reasons || [];
    const maxAttempts = Number(job.retry?.max_attempts || 3);
    if (job.status === "failed" && retryable.includes(job.failure_reason) && Number(job.attempts || 0) < maxAttempts) {
      job.status = "pending";
      job.retry_requested_at = new Date().toISOString();
      reset++;
    }
  }
  writeJson(queuePath, queue);
  console.log(`[OK] retryable_jobs_reset=${reset} queue=${queuePath}`);
}

main();
