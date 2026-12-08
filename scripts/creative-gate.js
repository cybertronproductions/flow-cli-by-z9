#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { parseArgs, readJson, writeJson } = require("../src/common");

function sha256(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

function load(out) {
  const root = path.resolve(out);
  const manifestPath = path.join(root, "creative-manifest.json");
  if (!fs.existsSync(manifestPath)) throw new Error(`creative_manifest_not_found:${manifestPath}`);
  return { root, manifestPath, manifest: readJson(manifestPath) };
}

function stageState(root, relative) {
  const file = path.join(root, relative, "agent-run-ledger.json");
  if (!fs.existsSync(file)) return "not_started";
  return readJson(file).state || "in_progress";
}

function printStatus(root, manifest) {
  const status = {
    run_id: manifest.run_id,
    copy_locked: manifest.gates?.copy_locked === true,
    identity_files_distinct: manifest.gates?.identity_files_distinct === true,
    identity_visual_review: manifest.gates?.identity_visual_review || "REQUIRED",
    storyboard_approved: manifest.gates?.storyboard_approved === true,
    stages: {
      storyboards: stageState(root, "01-storyboards"),
      avatar: stageState(root, "02-avatar-scenes"),
      brolls: stageState(root, "03-product-brolls")
    }
  };
  console.log(JSON.stringify(status, null, 2));
}

function approve(args, root, manifestPath, manifest) {
  const gate = String(args.gate || "").toLowerCase();
  if (!["identity", "storyboard"].includes(gate)) throw new Error("gate_must_be_identity_or_storyboard");
  if (args.confirm !== "true") throw new Error("explicit_confirmation_required:use_--confirm_true");
  if (!args.evidence) throw new Error("approval_evidence_required");
  const evidence = path.resolve(args.evidence);
  if (!fs.existsSync(evidence) || !fs.statSync(evidence).isFile()) {
    throw new Error(`approval_evidence_not_found:${evidence}`);
  }
  if (gate === "storyboard" && manifest.gates?.identity_visual_review !== "APPROVED") {
    throw new Error("identity_must_be_approved_before_storyboard");
  }

  manifest.gates ||= {};
  const now = new Date().toISOString();
  const record = {
    gate,
    approved_at: now,
    evidence_file: evidence,
    evidence_sha256: sha256(evidence),
    operator_confirmation: true
  };
  manifest.approval_log ||= [];
  manifest.approval_log.push(record);
  if (gate === "identity") manifest.gates.identity_visual_review = "APPROVED";
  if (gate === "storyboard") manifest.gates.storyboard_approved = true;
  writeJson(manifestPath, manifest);
  console.log(`[APPROVED] gate=${gate} evidence_sha256=${record.evidence_sha256}`);
  printStatus(root, manifest);
}

try {
  const args = parseArgs(process.argv.slice(2));
  if (!args.out) {
    console.log("Usage: flow-forge creative-status --out runtime/campanha");
    console.log("   or: flow-forge creative-approve --out runtime/campanha --gate identity|storyboard --evidence arquivo --confirm true");
    process.exit(1);
  }
  const { root, manifestPath, manifest } = load(args.out);
  if (args.action === "approve") approve(args, root, manifestPath, manifest);
  else printStatus(root, manifest);
} catch (error) {
  console.error(`[FAIL] ${error.message}`);
  process.exit(1);
}
