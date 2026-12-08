#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { parseArgs, readJson } = require("../src/common");

const STAGES = {
  storyboards: { dir: "01-storyboards", job: "agent-job.json" },
  avatar: { dir: "02-avatar-scenes", job: "agent-job.json" },
  brolls: { dir: "03-product-brolls", job: "broll-agent-job.json" }
};

function main() {
  const args = parseArgs(process.argv.slice(2));
  const stage = String(args.stage || "").toLowerCase();
  if (!args.out || !STAGES[stage]) {
    console.log("Usage: flow-forge creative-run --out runtime/campanha --stage storyboards|avatar|brolls [--execute true --approve-max-credits N --stop-at-balance N]");
    process.exit(1);
  }
  const root = path.resolve(args.out);
  const manifestPath = path.join(root, "creative-manifest.json");
  if (!fs.existsSync(manifestPath)) throw new Error(`creative_manifest_not_found:${manifestPath}`);
  const manifest = readJson(manifestPath);
  if (manifest.gates?.copy_locked !== true) throw new Error("copy_not_locked");
  if (manifest.gates?.identity_visual_review !== "APPROVED") throw new Error("identity_not_approved");
  if (stage !== "storyboards" && manifest.gates?.storyboard_approved !== true) {
    throw new Error("storyboard_not_approved");
  }

  const spec = STAGES[stage];
  const job = path.join(root, spec.dir, spec.job);
  if (!fs.existsSync(job)) throw new Error(`stage_job_not_found:${job}`);

  const childArgs = [path.join(__dirname, "agent-run.js"), "--job", job];
  if (args.execute === "true") {
    const cap = Number(args["approve-max-credits"]);
    const floor = Number(args["stop-at-balance"]);
    if (!Number.isFinite(cap) || cap <= 0) throw new Error("missing_or_invalid_approve_max_credits");
    if (!Number.isFinite(floor) || floor < 0) throw new Error("missing_or_invalid_stop_at_balance");
    childArgs.push("--execute", "--approve-max-credits", String(cap), "--stop-at-balance", String(floor));
  }
  if (args.cdp) childArgs.push("--cdp", String(args.cdp));
  if (args["timeout-seconds"]) childArgs.push("--timeout-seconds", String(args["timeout-seconds"]));
  if (args["face-gate-evidence"]) childArgs.push("--face-gate-evidence", String(args["face-gate-evidence"]));
  if (args["confirm-face-gate"]) childArgs.push("--confirm-face-gate", String(args["confirm-face-gate"]));

  console.log(`[FLOW] run_id=${manifest.run_id} stage=${stage} mode=${args.execute === "true" ? "execute" : "dry-run"}`);
  const result = spawnSync(process.execPath, childArgs, {
    cwd: path.resolve(__dirname, ".."),
    stdio: "inherit",
    windowsHide: true,
    shell: false
  });
  process.exit(result.status == null ? 1 : result.status);
}

try {
  main();
} catch (error) {
  console.error(`[FAIL] ${error.message}`);
  process.exit(1);
}
