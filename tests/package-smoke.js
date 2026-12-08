#!/usr/bin/env node
"use strict";
process.env.FLOW_CDP_URL = "http://127.0.0.1:9";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { spawnSync } = require("node:child_process");
const { flowProjectId, isFlowUrl, isFlowProjectUrl, isFlowProjectHomeUrl, sameFlowProject } = require("../src/common");

const root = path.resolve(__dirname, "..");
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "flow-z9-smoke-"));
process.on("exit", () => fs.rmSync(temp, { recursive: true, force: true }));

const legacyFlow = "https://labs.google/fx/tools/flow/project/00000000-0000-0000-0000-000000000000";
const currentFlow = "https://flow.google.com/project/00000000-0000-0000-0000-000000000000";
if (!isFlowUrl(legacyFlow) || !isFlowProjectUrl(currentFlow) || !isFlowProjectHomeUrl(currentFlow) ||
    isFlowProjectHomeUrl(`${currentFlow}/edit/scene-1`) || !sameFlowProject(legacyFlow, currentFlow) ||
    flowProjectId(currentFlow) !== "00000000-0000-0000-0000-000000000000" || isFlowUrl("https://google.com/search")) {
  throw new Error("flow_url_compatibility_failed");
}

function fakePng(name, seed) {
  const file = path.join(temp, name);
  fs.writeFileSync(file, Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), crypto.createHash("sha256").update(seed).digest()]));
  return file;
}

const selfie = fakePng("selfie.png", "selfie");
const sheet = fakePng("sheet.png", "sheet");
const product = fakePng("product.png", "product");
const copy = "This is the exact first sentence. This is the exact second sentence.";
const manifest = {
  run_id: "SMOKE",
  project_url: "https://labs.google/fx/tools/flow/project/00000000-0000-0000-0000-000000000000",
  copy,
  speech: true,
  duration_seconds: 10,
  reference_media: [selfie, sheet],
  product_reference_media: [product],
  requires_product_reference: true,
  scenes: [
    { id: "S001", dialogue: "This is the exact first sentence.", scene: "bedroom", editorial_function: "hook" },
    { id: "S002", dialogue: "This is the exact second sentence.", scene: "bathroom", editorial_function: "product" }
  ]
};
const manifestPath = path.join(temp, "manifest.json");
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
const out = path.join(temp, "out");
const result = spawnSync(process.execPath, [path.join(root, "bin", "flow-forge.js"), "creative-prepare", "--manifest", manifestPath, "--out", out], {
  cwd: root,
  encoding: "utf8",
  windowsHide: true
});
if (result.status !== 0) {
  process.stderr.write(result.stdout || "");
  process.stderr.write(result.stderr || "");
  process.exit(result.status || 1);
}

for (const relative of [
  "COPY-LOCK.txt",
  "IDENTITY-CHECK.html",
  "creative-manifest.json",
  "RUNBOOK.md",
  "01-storyboards/agent-job.json",
  "02-avatar-scenes/agent-job.json",
  "03-product-brolls/broll-agent-job.json"
]) {
  if (!fs.existsSync(path.join(out, relative))) throw new Error(`missing_output:${relative}`);
}

// Quem instalou por npm não tem bin\ na pasta de trabalho: o runbook só pode usar o comando flow-z9.
if (/node bin/.test(fs.readFileSync(path.join(out, "RUNBOOK.md"), "utf8"))) throw new Error("runbook_must_use_flow_z9_command");

const summary = JSON.parse(fs.readFileSync(path.join(out, "creative-manifest.json"), "utf8"));
if (summary.scenes !== 2 || summary.storyboard_sheets !== 2) throw new Error("wrong_scene_or_storyboard_count");
if (summary.gates.paid_generation_authorized !== false) throw new Error("paid_gate_must_default_false");
if (summary.identity_package_origin !== "codex_chatgpt_outside_flow") {
  throw new Error("identity_package_must_originate_outside_flow");
}
const storyboardImagePrompt = fs.readFileSync(path.join(out, "01-storyboards", "agent-image-prompt.txt"), "utf8");
if (!/Never create, regenerate, complete, correct or replace a character sheet inside Flow/i.test(storyboardImagePrompt)) {
  throw new Error("flow_prompt_missing_character_sheet_prohibition");
}

function cli(args) {
  return spawnSync(process.execPath, [path.join(root, "bin", "flow-forge.js"), ...args], {
    cwd: root,
    encoding: "utf8",
    windowsHide: true
  });
}

const blockedBeforeIdentity = cli(["creative-run", "--out", out, "--stage", "storyboards"]);
if (blockedBeforeIdentity.status === 0 || !/identity_not_approved/.test(blockedBeforeIdentity.stderr)) {
  throw new Error("storyboard_must_block_before_identity");
}

const identityApproval = cli(["creative-approve", "--out", out, "--gate", "identity", "--evidence", selfie, "--confirm", "true"]);
if (identityApproval.status !== 0) throw new Error(`identity_approval_failed:${identityApproval.stderr}`);

const storyboardDryRun = cli(["creative-run", "--out", out, "--stage", "storyboards"]);
if (storyboardDryRun.status !== 0 || !/\[DRY\]/.test(storyboardDryRun.stdout)) {
  throw new Error(`storyboard_dry_run_failed:${storyboardDryRun.stderr}`);
}
const paidWithoutLimits = cli(["creative-run", "--out", out, "--stage", "storyboards", "--execute", "true"]);
if (paidWithoutLimits.status === 0 || !/missing_or_invalid_approve_max_credits/.test(paidWithoutLimits.stderr)) {
  throw new Error("paid_execution_must_require_credit_limits");
}

const blockedBeforeStoryboard = cli(["creative-run", "--out", out, "--stage", "avatar"]);
if (blockedBeforeStoryboard.status === 0 || !/storyboard_not_approved/.test(blockedBeforeStoryboard.stderr)) {
  throw new Error("avatar_must_block_before_storyboard");
}

const storyboardEvidence = path.join(out, "01-storyboards", "agent-prompt.txt");
const storyboardApproval = cli(["creative-approve", "--out", out, "--gate", "storyboard", "--evidence", storyboardEvidence, "--confirm", "true"]);
if (storyboardApproval.status !== 0) throw new Error(`storyboard_approval_failed:${storyboardApproval.stderr}`);

for (const stage of ["avatar", "brolls"]) {
  const dry = cli(["creative-run", "--out", out, "--stage", stage]);
  if (dry.status !== 0 || !/\[DRY\]/.test(dry.stdout)) {
    throw new Error(`${stage}_dry_run_failed:${dry.stderr}`);
  }
}

const cliSource = fs.readFileSync(path.join(root, "bin", "flow-forge.js"), "utf8");
for (const match of cliSource.matchAll(/nodeScript\("([^"]+)"/g)) {
  if (!fs.existsSync(path.join(root, match[1]))) throw new Error(`command_script_missing:${match[1]}`);
}

const mismatched = { ...manifest, copy: `${copy} Extra words not present in scenes.` };
const mismatchPath = path.join(temp, "mismatch.json");
fs.writeFileSync(mismatchPath, JSON.stringify(mismatched, null, 2));
const mismatchResult = spawnSync(process.execPath, [path.join(root, "bin", "flow-forge.js"), "creative-prepare", "--manifest", mismatchPath, "--out", path.join(temp, "mismatch-out")], {
  cwd: root,
  encoding: "utf8",
  windowsHide: true
});
if (mismatchResult.status === 0 || !/copy_lock_mismatch/.test(mismatchResult.stderr)) {
  throw new Error("copy_lock_negative_test_failed");
}

const duplicate = { ...manifest, reference_media: [selfie, selfie] };
const duplicatePath = path.join(temp, "duplicate.json");
fs.writeFileSync(duplicatePath, JSON.stringify(duplicate, null, 2));
const duplicateResult = spawnSync(process.execPath, [path.join(root, "bin", "flow-forge.js"), "creative-prepare", "--manifest", duplicatePath, "--out", path.join(temp, "duplicate-out")], {
  cwd: root,
  encoding: "utf8",
  windowsHide: true
});
if (duplicateResult.status === 0 || !/identity_references_are_duplicate_files/.test(duplicateResult.stderr)) {
  throw new Error("identity_duplicate_negative_test_failed");
}

const transcriptPath = path.join(temp, "transcript.json");
const scenesPath = path.join(temp, "scenes.json");
const assetsPath = path.join(temp, "assets.json");
const editPlanPath = path.join(temp, "edit-plan.json");
fs.writeFileSync(transcriptPath, JSON.stringify({
  segments: [{ words: [
    { word: "Useful", start: 1.0, end: 1.4 },
    { word: "power", start: 1.5, end: 1.9 },
    { word: "Hidden", start: 3.0, end: 3.4 },
    { word: "waste", start: 3.5, end: 3.9 }
  ] }]
}));
fs.writeFileSync(scenesPath, JSON.stringify({
  scenes: [{ id: "S001", dialogue: "Useful power. Hidden waste." }]
}));
fs.writeFileSync(assetsPath, JSON.stringify({
  assets: [
    { scene_id: "S001", file: "omni.mp4", anchor_text: "Useful power", source_in: 0, source_out: 2 },
    { scene_id: "S001", file: "omni.mp4", anchor_text: "Hidden waste", source_in: 4, source_out: 6 }
  ]
}));
const align = cli([
  "broll-align",
  "--transcript", transcriptPath,
  "--scenes", scenesPath,
  "--assets", assetsPath,
  "--out", editPlanPath
]);
if (align.status !== 0) throw new Error(`broll_align_failed:${align.stderr}`);
const editPlan = JSON.parse(fs.readFileSync(editPlanPath, "utf8"));
if (editPlan.timeline[1].copy !== "Hidden waste" ||
    editPlan.timeline[1].source_in !== 4 ||
    editPlan.timeline[1].source_out > 6) {
  throw new Error("broll_align_must_preserve_microbeat_anchor_and_source_window");
}

const agentRunSource = fs.readFileSync(path.join(root, "scripts", "agent-run.js"), "utf8");
if (!agentRunSource.includes("please confirm if [^.\\n]{0,80}\\bproceed")) {
  throw new Error("agent_run_must_confirm_flow_i_should_proceed_prompt");
}
if (!agentRunSource.includes("(?:begin|proceed|go ahead)")) {
  throw new Error("agent_run_must_confirm_flow_should_i_go_ahead_prompt");
}
if (!agentRunSource.includes("text_confirmation_credit_cap_exceeded")) {
  throw new Error("agent_run_text_confirmation_must_enforce_live_credit_quote");
}

console.log("PASS package-smoke: copy lock, identity evidence, ordered gates, 2 storyboards, avatar and product B-roll dry-runs.");
