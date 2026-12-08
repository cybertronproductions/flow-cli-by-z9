#!/usr/bin/env node
"use strict";

const path = require("node:path");
const { parseArgs, readJson, writeJson } = require("../src/common");

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.job || !args.observed) {
    console.log("Usage: flow-forge agent-reconcile --job agent-job.json --observed observed-assets.json [--out recovery.json]");
    process.exit(1);
  }
  const jobPath = path.resolve(args.job);
  const observedPath = path.resolve(args.observed);
  const job = readJson(jobPath);
  const observedRaw = readJson(observedPath);
  const observed = new Set((Array.isArray(observedRaw) ? observedRaw : observedRaw.assets || []).map((asset) => typeof asset === "string" ? asset : asset.name));
  const completed = job.expected_assets.filter((asset) => observed.has(asset.name));
  const missing = job.expected_assets.filter((asset) => !observed.has(asset.name));
  const missingSceneIds = [...new Set(missing.map((asset) => asset.scene_id))];
  const result = {
    kind: "flow-agent-reconciliation",
    run_id: job.run_id,
    checked_at: new Date().toISOString(),
    expected: job.expected_assets.length,
    completed: completed.length,
    missing: missing.length,
    missing_scene_ids: missingSceneIds,
    next_action: missing.length ? "agent_retry_then_direct_fallback" : "complete",
    agent_retry_prompt: missing.length
      ? `Continue job ${job.run_id}. Generate only these missing asset names: ${missing.map((asset) => asset.name).join(", ")}. Do not regenerate completed assets. Report each result explicitly.`
      : null,
    direct_fallback_assets: missing
  };
  const out = path.resolve(args.out || path.join(path.dirname(jobPath), "recovery.json"));
  writeJson(out, result);
  console.log(`[OK] expected=${result.expected} completed=${result.completed} missing=${result.missing}`);
  console.log(`[OK] next_action=${result.next_action} report=${out}`);
  if (missing.length) process.exitCode = 2;
}

main();
