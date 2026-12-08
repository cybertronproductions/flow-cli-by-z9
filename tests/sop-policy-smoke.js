#!/usr/bin/env node
"use strict";
process.env.FLOW_CDP_URL = "http://127.0.0.1:9";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { spawnSync } = require("node:child_process");
const { approveFaceGate, assertRecurringIdentityApproved } = require("../src/identity-package");
const { buildVideoPrompt, videoBatches } = require("../src/agent-job-prompt");

const root = path.resolve(__dirname, "..");
const skill = fs.readFileSync(path.join(root, "skills", "flow-cli-by-z9", "SKILL.md"), "utf8");
const router = fs.readFileSync(path.join(root, "skills", "flow-cli-by-z9", "references", "SOP-ROTEADOR.md"), "utf8");
const sheetSop = fs.readFileSync(path.join(root, "skills", "flow-cli-by-z9", "references", "character-sheet-codex.md"), "utf8");
const blueprint = fs.readFileSync(path.join(root, "skills", "flow-cli-by-z9", "references", "z9-creative-blueprint.md"), "utf8");
const musicVideoSop = fs.readFileSync(path.join(root, "skills", "flow-cli-by-z9", "references", "music-video-fast-lane.md"), "utf8");

const forbiddenLabels = [["ri", "ka"], ["arqui", "teto"], ["lu", "queta"]].map((parts) => parts.join(""));
for (const relative of ["README.md", "README.en.md", "skills", "docs", "src", "scripts", "examples"]) {
  const start = path.join(root, relative);
  if (!fs.existsSync(start)) continue;
  const files = fs.statSync(start).isDirectory()
    ? fs.readdirSync(start, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => path.join(entry.parentPath, entry.name))
    : [start];
  for (const file of files) {
    const text = fs.readFileSync(file, "utf8").toLowerCase();
    for (const label of forbiddenLabels) {
      if (text.includes(label)) throw new Error(`external_brand_leaked:${path.relative(root, file)}`);
    }
  }
}

for (const route of ["Rota A", "Rota B", "Rota C", "Rota D", "Rota E"]) {
  if (!skill.includes(route)) throw new Error(`missing_skill_route:${route}`);
}
if (!/Codex\/ChatGPT/i.test(skill) || !/nunca nasce no Flow/i.test(skill)) {
  throw new Error("skill_missing_external_character_sheet_policy");
}
if (!/avatar consistente sempre exige character sheet/i.test(skill) ||
    !/Character sheet obrigatória, sem exceção/i.test(skill)) {
  throw new Error("consistent_avatar_must_always_require_character_sheet");
}
if (!/mesmo que\s+o primeiro lote tenha apenas um asset/i.test(skill)) {
  throw new Error("single_first_asset_must_not_bypass_consistency_contract");
}
if (!/menor comando suficiente/i.test(router)) throw new Error("router_not_minimal");
if (!/gerar a sheet\s+diretamente/i.test(sheetSop) || !/Não abra o Google Flow/i.test(sheetSop)) {
  throw new Error("sheet_sop_does_not_force_codex_generation");
}
for (const section of ["Casting Map", "Performance Map", "Shot Map", "Production Contract"]) {
  if (!blueprint.includes(section)) throw new Error(`creative_blueprint_missing:${section}`);
}
for (const gate of ["CHARACTER_SHEET_V2_GATE", "ACTION_GATE", "MOTION_CONTINUITY_GATE", "STYLE_SPECIFICITY_GATE"]) {
  if (!musicVideoSop.includes(gate)) throw new Error(`music_video_sop_missing:${gate}`);
}

const temp = fs.mkdtempSync(path.join(os.tmpdir(), "flow-z9-sop-"));
process.on("exit", () => fs.rmSync(temp, { recursive: true, force: true }));
const selfie = path.join(temp, "selfie.png");
fs.writeFileSync(selfie, Buffer.from("89504e470d0a1a0a00", "hex"));
const sheet = path.join(temp, "character-sheet.png");
fs.writeFileSync(sheet, Buffer.from("89504e470d0a1a0a01", "hex"));
const evidence = path.join(temp, "identity-review.png");
fs.writeFileSync(evidence, Buffer.from("89504e470d0a1a0a02", "hex"));
const faceEvidence = path.join(temp, "face-review.png");
fs.writeFileSync(faceEvidence, Buffer.from("89504e470d0a1a0a03", "hex"));
const flowCharacterEvidence = path.join(temp, "flow-character-review.png");
fs.writeFileSync(flowCharacterEvidence, Buffer.from("89504e470d0a1a0a04", "hex"));
const faceGate = approveFaceGate({
  evidenceFile: faceEvidence,
  confirmed: true,
  imageCompletedAt: new Date(Date.now() - 1000).toISOString()
});
if (faceGate.status !== "APPROVED") throw new Error("face_gate_should_approve_current_evidence");
fs.appendFileSync(faceEvidence, "changed");
try {
  approveFaceGate({ previous: faceGate });
  throw new Error("changed_face_gate_evidence_should_block");
} catch (error) {
  if (!/identity_approval_evidence_changed/.test(error.message)) throw error;
}
const animationManifest = path.join(temp, "animation.json");
fs.writeFileSync(animationManifest, JSON.stringify({
  run_id: "SOP-ANIMATION",
  project_url: "https://labs.google/fx/tools/flow/project/00000000-0000-0000-0000-000000000000",
  source_image: selfie,
  recurring_identity: false,
  duration_seconds: 10,
  dialogue: "",
  action: "natural breathing, one blink and one subtle hand movement"
}, null, 2));

const animationOut = path.join(temp, "animation-out");
const animation = spawnSync(process.execPath, [
  path.join(root, "bin", "flow-forge.js"),
  "animation-prepare",
  "--manifest", animationManifest,
  "--out", animationOut
], { cwd: root, encoding: "utf8", windowsHide: true });

if (animation.status !== 0) {
  throw new Error(`single_image_animation_should_not_require_sheet:${animation.stderr}`);
}
const animationJob = JSON.parse(fs.readFileSync(path.join(animationOut, "agent-job.json"), "utf8"));
if (animationJob.reference_media.length !== 1 || animationJob.expected_assets.length !== 1) {
  throw new Error("single_image_animation_wrong_asset_count");
}
if (animationJob.expected_assets[0].type !== "video" || animationJob.image_prompt !== "") {
  throw new Error("single_image_animation_should_prepare_only_one_video");
}
if (!/Do not create a replacement still, character sheet, storyboard/i.test(animationJob.agent_prompt)) {
  throw new Error("single_image_animation_missing_flow_boundary");
}
if (!/10-second vertical 9:16 video/i.test(animationJob.agent_prompt) || /landscape 9:16/i.test(animationJob.agent_prompt)) {
  throw new Error("single_image_animation_aspect_direction_mismatch");
}
if (!/opening frame must reproduce the approved source image exactly/i.test(animationJob.agent_prompt) ||
    /plain black shorts|gold waistband|approved amber character|all five shots/i.test(animationJob.agent_prompt)) {
  throw new Error("single_image_animation_must_preserve_source_without_leaking_another_production");
}

const recurringManifest = path.join(temp, "animation-recurring.json");
fs.writeFileSync(recurringManifest, JSON.stringify({
  source_image: selfie,
  recurring_identity: true,
  duration_seconds: 10
}, null, 2));
const recurring = spawnSync(process.execPath, [
  path.join(root, "bin", "flow-forge.js"),
  "animation-prepare",
  "--manifest", recurringManifest,
  "--out", path.join(temp, "animation-recurring-out")
], { cwd: root, encoding: "utf8", windowsHide: true });
if (recurring.status === 0 || !/recurring_identity_requires_avatar_route_and_codex_character_sheet/.test(recurring.stderr)) {
  throw new Error("recurring_identity_must_route_to_codex_character_sheet");
}

const genericMissingSheetManifest = path.join(temp, "generic-missing-sheet.json");
fs.writeFileSync(genericMissingSheetManifest, JSON.stringify({
  run_id: "GENERIC-MISSING-SHEET",
  reference_media: [selfie],
  scenes: [{ id: "S001", dialogue: "Exact copy.", scene: "room" }]
}, null, 2));
const genericMissingSheet = spawnSync(process.execPath, [
  path.join(root, "bin", "flow-forge.js"),
  "agent-prepare",
  "--manifest", genericMissingSheetManifest,
  "--out", path.join(temp, "generic-missing-sheet-out")
], { cwd: root, encoding: "utf8", windowsHide: true });
if (genericMissingSheet.status === 0 ||
    !/consistent_avatar_requires_exactly_two_references/.test(genericMissingSheet.stderr)) {
  throw new Error("generic_agent_route_must_not_bypass_character_sheet");
}

const oneOffManifest = path.join(temp, "generic-one-off.json");
fs.writeFileSync(oneOffManifest, JSON.stringify({
  run_id: "GENERIC-ONE-OFF",
  recurring_identity: false,
  reference_media: [selfie],
  images_only: true,
  scenes: [{ id: "S001", dialogue: "", scene: "same exact source moment" }]
}, null, 2));
const oneOffOut = path.join(temp, "generic-one-off-out");
const oneOff = spawnSync(process.execPath, [
  path.join(root, "bin", "flow-forge.js"),
  "agent-prepare",
  "--manifest", oneOffManifest,
  "--out", oneOffOut
], { cwd: root, encoding: "utf8", windowsHide: true });
if (oneOff.status !== 0) throw new Error(`explicit_one_off_should_pass:${oneOff.stderr}`);
const oneOffJob = JSON.parse(fs.readFileSync(path.join(oneOffOut, "agent-job.json"), "utf8"));
if (oneOffJob.recurring_identity !== false || oneOffJob.identity_package !== null) {
  throw new Error("one_off_job_must_not_create_identity_package");
}

const consistentManifest = path.join(temp, "generic-consistent.json");
fs.writeFileSync(consistentManifest, JSON.stringify({
  run_id: "GENERIC-CONSISTENT",
  recurring_identity: true,
  identity_package_origin: "codex_chatgpt_native_image",
  identity_approval: {
    approved: true,
    evidence_file: evidence
  },
  reference_media: [selfie, sheet],
  scenes: [
    { id: "S001", dialogue: "Exact first scene.", scene: "room" },
    { id: "S002", dialogue: "Exact second scene.", scene: "kitchen" }
  ]
}, null, 2));
const consistentOut = path.join(temp, "generic-consistent-out");
const consistent = spawnSync(process.execPath, [
  path.join(root, "bin", "flow-forge.js"),
  "agent-prepare",
  "--manifest", consistentManifest,
  "--out", consistentOut
], { cwd: root, encoding: "utf8", windowsHide: true });
if (consistent.status !== 0) throw new Error(`approved_identity_package_should_prepare:${consistent.stderr}`);
const consistentJobPath = path.join(consistentOut, "agent-job.json");
const consistentJob = JSON.parse(fs.readFileSync(consistentJobPath, "utf8"));
assertRecurringIdentityApproved(consistentJob, consistentJobPath);
if (consistentJob.identity_package.references[0].role !== "master_selfie" ||
    consistentJob.identity_package.references[1].role !== "character_sheet") {
  throw new Error("identity_reference_order_must_be_selfie_then_sheet");
}

const directedManifest = path.join(temp, "directed.json");
fs.writeFileSync(directedManifest, JSON.stringify({
  run_id: "Z9-DIRECTED",
  recurring_identity: false,
  images_only: true,
  estimated_image_credits_per_asset: 0,
  casting_direction: "Credible real customer, direct and visibly uncomfortable.",
  scenes: [{
    id: "S001",
    dialogue: "Exact copy.",
    scene: "bedroom",
    visual_style: "Sharp dark cinematic still with physically plausible optics.",
    performance: "restrained concern followed by relief",
    camera: "handheld medium selfie shot",
    secondary_physics: ["fabric reacts to her fingers"],
    negative_constraints: ["no advertising pose"]
  }]
}, null, 2));
const directedOut = path.join(temp, "directed-out");
const directed = spawnSync(process.execPath, [
  path.join(root, "bin", "flow-forge.js"),
  "agent-prepare",
  "--manifest", directedManifest,
  "--out", directedOut
], { cwd: root, encoding: "utf8", windowsHide: true });
if (directed.status !== 0) throw new Error(`directed_job_should_prepare:${directed.stderr}`);
const directedPrompt = fs.readFileSync(path.join(directedOut, "agent-image-prompt.txt"), "utf8");
for (const marker of ["Casting direction", "Performance", "Camera", "Secondary physics", "Scene-specific exclusions"]) {
  if (!directedPrompt.includes(marker)) throw new Error(`directed_prompt_missing:${marker}`);
}

const pendingManifest = path.join(temp, "generic-pending.json");
fs.writeFileSync(pendingManifest, JSON.stringify({
  run_id: "GENERIC-PENDING",
  recurring_identity: true,
  identity_package_origin: "codex_chatgpt_native_image",
  reference_media: [selfie, sheet],
  scenes: [{ id: "S001", dialogue: "Exact copy.", scene: "room" }]
}, null, 2));
const pendingOut = path.join(temp, "generic-pending-out");
const pending = spawnSync(process.execPath, [
  path.join(root, "bin", "flow-forge.js"),
  "agent-prepare",
  "--manifest", pendingManifest,
  "--out", pendingOut
], { cwd: root, encoding: "utf8", windowsHide: true });
if (pending.status !== 0) throw new Error(`pending_identity_should_allow_offline_prepare:${pending.stderr}`);
const pendingRun = spawnSync(process.execPath, [
  path.join(root, "bin", "flow-forge.js"),
  "agent-run",
  "--job", path.join(pendingOut, "agent-job.json"),
  "--execute",
  "--approve-max-credits", "20",
  "--stop-at-balance", "0"
], { cwd: root, encoding: "utf8", windowsHide: true });
if (pendingRun.status === 0 ||
    !/consistent_avatar_identity_approval_required_before_flow/.test(pendingRun.stderr)) {
  throw new Error("paid_runner_must_block_unapproved_consistent_identity_before_browser");
}

const wrongOriginManifest = path.join(temp, "generic-wrong-origin.json");
fs.writeFileSync(wrongOriginManifest, JSON.stringify({
  recurring_identity: true,
  identity_package_origin: "flow",
  reference_media: [selfie, sheet],
  scenes: [{ id: "S001", dialogue: "Exact copy.", scene: "room" }]
}, null, 2));
const wrongOrigin = spawnSync(process.execPath, [
  path.join(root, "bin", "flow-forge.js"),
  "agent-prepare",
  "--manifest", wrongOriginManifest,
  "--out", path.join(temp, "generic-wrong-origin-out")
], { cwd: root, encoding: "utf8", windowsHide: true });
if (wrongOrigin.status === 0 ||
    !/character_sheet_origin_must_be_codex_chatgpt_outside_flow/.test(wrongOrigin.stderr)) {
  throw new Error("flow_must_never_be_accepted_as_character_sheet_origin");
}

const pipelineManifest = path.join(temp, "pipeline-consistent.json");
fs.writeFileSync(pipelineManifest, JSON.stringify({
  recurring_identity: true,
  identity_package_origin: "codex_chatgpt_native_image",
  identity_approval: {
    approved: true,
    evidence_file: evidence
  },
  avatar: {
    name: "the approved creator",
    reference_images: [selfie, sheet]
  },
  videos: [{
    id: "UGC_01",
    dialogue: "This is a complete ten second test line for our approved creator.",
    duration_seconds: 10
  }]
}, null, 2));
const pipelineOut = path.join(temp, "pipeline-consistent-out");
const pipelinePrepare = spawnSync(process.execPath, [
  path.join(root, "bin", "flow-forge.js"),
  "pipeline-prepare",
  "--manifest", pipelineManifest,
  "--out", pipelineOut
], { cwd: root, encoding: "utf8", windowsHide: true });
if (pipelinePrepare.status !== 0) throw new Error(`pipeline_identity_prepare_failed:${pipelinePrepare.stderr}`);
const pipelineValidate = spawnSync(process.execPath, [
  path.join(root, "bin", "flow-forge.js"),
  "pipeline-validate",
  "--pipeline", path.join(pipelineOut, "pipeline.json")
], { cwd: root, encoding: "utf8", windowsHide: true });
if (pipelineValidate.status !== 0) throw new Error(`pipeline_identity_validate_failed:${pipelineValidate.stderr}`);

const speakingManifest = path.join(temp, "flow-native-speaking.json");
fs.writeFileSync(speakingManifest, JSON.stringify({
  run_id: "FLOW-NATIVE-SPEAKING",
  recurring_identity: true,
  identity_package_origin: "codex_chatgpt_native_image",
  identity_approval: { approved: true, evidence_file: evidence },
  reference_media: [selfie, sheet],
  speech: true,
  videos_only: true,
  flow_character: {
    name: "Approved Character",
    native_voice: true,
    evidence_file: flowCharacterEvidence
  },
  scenes: [{ id: "S001", dialogue: "This exact line is spoken natively in Flow.", scene: "approved room" }]
}, null, 2));
const speakingOut = path.join(temp, "flow-native-speaking-out");
const speakingPrepare = spawnSync(process.execPath, [
  path.join(root, "bin", "flow-forge.js"),
  "agent-prepare",
  "--manifest", speakingManifest,
  "--out", speakingOut
], { cwd: root, encoding: "utf8", windowsHide: true });
if (speakingPrepare.status !== 0) throw new Error(`flow_native_speaking_prepare_failed:${speakingPrepare.stderr}`);
const speakingJobPath = path.join(speakingOut, "agent-job.json");
const speakingJob = JSON.parse(fs.readFileSync(speakingJobPath, "utf8"));
if (speakingJob.flow_character.name !== "Approved Character" ||
    speakingJob.expected_assets.length !== 1 || speakingJob.expected_assets[0].type !== "video" ||
    speakingJob.workflow[0] !== "generate_videos" ||
    speakingJob.reference_media_policy !== "saved_flow_character_only" ||
    !/Do not create a separate image stage/i.test(speakingJob.video_prompt) ||
    !/native voice already attached to that Flow Character/i.test(speakingJob.video_prompt) ||
    /external audio/i.test(speakingJob.video_prompt) === false) {
  throw new Error("flow_native_character_voice_prompt_missing");
}
const directedJob = JSON.parse(fs.readFileSync(path.join(directedOut, "agent-job.json"), "utf8"));
if (!directedPrompt.includes("Sharp dark cinematic still") || directedJob.estimated_image_credits_per_asset !== 0) {
  throw new Error("directed_job_must_preserve_style_and_zero_cost_model");
}

const musicManifest = path.join(temp, "music-video-fast-lane.json");
const musicScene = (id, entry, exit) => ({
  id,
  dialogue: "",
  scene: "A corroded occult military catacomb under a dark-matter storm, with an asymmetric biomechanical creature blocking the route.",
  image_prompt: "The approved protagonist is already sprinting through falling debris toward the creature.",
  character_required: true,
  performance: "sprints, vaults a broken slab and shoulder-checks the creature without losing momentum",
  action: "Z9 accelerates from frame zero, clears the obstacle and exits still running",
  camera: "low 24 mm chase camera races beside him with aggressive parallax and a sharp face",
  entry_motion: entry,
  exit_motion: exit,
  motion_speed: "extreme",
  style_motifs: ["dark-matter debris lensing", "corroded occult machinery"],
  shots: [
    { range: "0.0-3.4s", action: "Z9 launches into a full sprint while the camera accelerates beside him" },
    { range: "3.4-6.8s", action: "foreground debris wipes the lens as he vaults the slab in one matched movement" },
    { range: "6.8-10.0s", action: "the camera emerges from smoke as he impacts the creature and exits still accelerating" }
  ]
});
fs.writeFileSync(musicManifest, JSON.stringify({
  run_id: "MUSIC-FAST-LANE",
  production_mode: "music_video_fast_lane_v2",
  recurring_identity: true,
  identity_package_origin: "codex_chatgpt_native_image",
  identity_approval: { approved: true, evidence_file: evidence },
  reference_media: [selfie, sheet],
  aspect_ratio: "16:9",
  duration_seconds: 10,
  video_batch_size: 4,
  image_model: "Nano Banana 2",
  video_model: "Omni Flash",
  estimated_image_credits_per_asset: 0,
  estimated_video_credits_per_asset: 15,
  style_spec: {
    preset: "DARK_Z9_TACTICAL_COSMIC",
    identity_anchors: ["approved face geometry", "round black tactical goggles", "black exosuit with broad chest carapace"],
    world_anchors: ["dark-matter anomalies", "asymmetric biomechanical monsters", "corroded occult military architecture"]
  },
  scenes: [musicScene("S001", "forward-right", "forward-right"), musicScene("S002", "forward-right", "forward-up")]
}, null, 2));
const musicOut = path.join(temp, "music-video-fast-lane-out");
const musicPrepare = spawnSync(process.execPath, [
  path.join(root, "bin", "flow-forge.js"), "agent-prepare", "--manifest", musicManifest, "--out", musicOut
], { cwd: root, encoding: "utf8", windowsHide: true });
if (musicPrepare.status !== 0) throw new Error(`music_video_fast_lane_should_prepare:${musicPrepare.stderr}`);
const musicJobPath = path.join(musicOut, "agent-job.json");
const musicJob = JSON.parse(fs.readFileSync(musicJobPath, "utf8"));
if (musicJob.music_video_contract?.gates?.ACTION_GATE !== "APPROVED" || musicJob.video_batch_size !== 4) {
  throw new Error("music_video_fast_lane_gates_or_batch_missing");
}
if (!/Movement starts at frame zero/.test(musicJob.video_prompt) || /Hard cut to/i.test(musicJob.video_prompt)) {
  throw new Error("music_video_fast_lane_motion_prompt_invalid");
}
const tamperedMusicJob = path.join(temp, "music-video-tampered.json");
musicJob.music_video_contract.gates.ACTION_GATE = "PENDING";
fs.writeFileSync(tamperedMusicJob, JSON.stringify(musicJob, null, 2));
const tamperedMusicRun = spawnSync(process.execPath, [
  path.join(root, "bin", "flow-forge.js"), "agent-run", "--job", tamperedMusicJob,
  "--execute", "--approve-max-credits", "30", "--stop-at-balance", "0"
], { cwd: root, encoding: "utf8", windowsHide: true });
if (tamperedMusicRun.status === 0 || !/music_video_gate_not_approved:ACTION_GATE/.test(tamperedMusicRun.stderr)) {
  throw new Error("music_video_paid_runner_must_block_tampered_gate");
}
const nineSceneJob = {
  ...speakingJob,
  scenes: Array.from({ length: 9 }, (_, index) => ({
    ...speakingJob.scenes[0],
    id: `S${String(index + 1).padStart(3, "0")}`,
    dialogue: `Exact line ${index + 1}.`
  }))
};
const batches = videoBatches(nineSceneJob, 10);
if (batches.length !== 3 || batches[0].length !== 4 || batches[1].length !== 4 || batches[2].length !== 1) {
  throw new Error("flow_video_batches_must_cap_at_four_assets");
}
const firstBatchPrompt = buildVideoPrompt(nineSceneJob, batches[0]);
if (!/S004/.test(firstBatchPrompt) || /S005/.test(firstBatchPrompt)) {
  throw new Error("flow_video_batch_prompt_must_include_only_its_scenes");
}
const missingCharacterJobPath = path.join(temp, "missing-flow-character-job.json");
fs.writeFileSync(missingCharacterJobPath, JSON.stringify({ ...speakingJob, flow_character: null }, null, 2));
const missingCharacterRun = spawnSync(process.execPath, [
  path.join(root, "bin", "flow-forge.js"),
  "agent-run",
  "--job", missingCharacterJobPath,
  "--execute",
  "--approve-max-credits", "20",
  "--stop-at-balance", "0"
], { cwd: root, encoding: "utf8", windowsHide: true });
if (missingCharacterRun.status === 0 ||
    !/recurring_speaking_character_requires_saved_flow_character_native_voice/.test(missingCharacterRun.stderr)) {
  throw new Error("paid_speaking_batch_must_require_saved_flow_character_native_voice");
}

const manifest = path.join(temp, "manifest.json");
fs.writeFileSync(manifest, JSON.stringify({
  run_id: "SOP-NEGATIVE",
  project_url: "https://labs.google/fx/tools/flow/project/00000000-0000-0000-0000-000000000000",
  copy: "Exact copy.",
  reference_media: [selfie],
  scenes: [{ id: "S001", dialogue: "Exact copy.", scene: "room" }]
}, null, 2));

const missingSheet = spawnSync(process.execPath, [
  path.join(root, "bin", "flow-forge.js"),
  "creative-prepare",
  "--manifest", manifest,
  "--out", path.join(temp, "out")
], { cwd: root, encoding: "utf8", windowsHide: true });

if (missingSheet.status === 0) throw new Error("missing_sheet_should_block_full_creative");
if (!/generate_in_codex_chatgpt_before_flow_never_inside_flow/.test(missingSheet.stderr)) {
  throw new Error(`wrong_missing_sheet_guidance:${missingSheet.stderr}`);
}

console.log("PASS sop-policy: all avatar routes enforce approved Codex/ChatGPT character sheets before Flow.");
