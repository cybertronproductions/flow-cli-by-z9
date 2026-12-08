"use strict";

const MODE = "music_video_fast_lane_v2";
const STATIC_LANGUAGE = /\b(?:hard cut|slowly|calm(?:ly)?|locked[- ]?off|stands? still|standing still|remains? still|subtle natural movement|natural believable motion only)\b/i;

function requiredList(value, minimum, label) {
  if (!Array.isArray(value) || value.filter(Boolean).length < minimum) {
    throw new Error(`music_video_${label}_requires_${minimum}_items`);
  }
  return value.filter(Boolean).map(String);
}

function validateScene(scene, index, scenes) {
  const id = scene.id || `scene_${index + 1}`;
  for (const field of ["scene", "action", "camera", "entry_motion", "exit_motion"]) {
    if (!String(scene[field] || "").trim()) throw new Error(`music_video_${id}_missing_${field}`);
  }
  if (scene.motion_speed !== "extreme") throw new Error(`music_video_${id}_motion_speed_must_be_extreme`);
  requiredList(scene.style_motifs, 2, `${id}_style_motifs`);
  if (scene.character_required === true && !String(scene.performance || "").trim()) {
    throw new Error(`music_video_${id}_character_requires_performance`);
  }
  const shots = Array.isArray(scene.shots) ? scene.shots : [];
  if (shots.length < 2 || shots.length > 3) throw new Error(`music_video_${id}_requires_2_or_3_continuous_shots`);
  const direction = [scene.action, scene.camera, scene.performance, ...shots.map((shot) => shot.action || shot)].join(" ");
  if (STATIC_LANGUAGE.test(direction)) throw new Error(`music_video_${id}_contains_static_or_hard_cut_language`);
  if (index + 1 < scenes.length && String(scene.exit_motion) !== String(scenes[index + 1].entry_motion)) {
    throw new Error(`music_video_motion_mismatch:${id}->${scenes[index + 1].id || index + 2}`);
  }
}

function validateMusicVideoFastLane({ source, scenes, references, identityPackage }) {
  if (source.production_mode !== MODE) return null;
  if (source.recurring_identity !== true || references.length !== 2 || identityPackage?.status !== "APPROVED") {
    throw new Error("music_video_character_sheet_v2_gate_requires_approved_selfie_and_sheet");
  }
  if (source.aspect_ratio !== "16:9") throw new Error("music_video_requires_16_9");
  if (Number(source.duration_seconds) !== 10) throw new Error("music_video_requires_10_second_assets");
  if (Number(source.video_batch_size) !== 4) throw new Error("music_video_requires_microbatches_of_four");
  if (source.images_only === true || source.videos_only === true) throw new Error("music_video_fast_lane_requires_two_stage_images_then_video");
  if (!/nano banana 2/i.test(String(source.image_model || "")) || Number(source.estimated_image_credits_per_asset) !== 0) {
    throw new Error("music_video_requires_free_nano_banana_2_stills");
  }
  if (!/omni flash/i.test(String(source.video_model || ""))) throw new Error("music_video_requires_omni_flash");
  const style = source.style_spec || {};
  if (!String(style.preset || "").trim()) throw new Error("music_video_style_preset_required");
  requiredList(style.identity_anchors, 3, "identity_anchors");
  requiredList(style.world_anchors, 3, "world_anchors");
  scenes.forEach((scene, index) => validateScene(scene, index, scenes));
  return {
    mode: MODE,
    preset: style.preset,
    identity_anchors: style.identity_anchors,
    world_anchors: style.world_anchors,
    gates: {
      CHARACTER_SHEET_V2_GATE: "APPROVED",
      ACTION_GATE: "APPROVED",
      MOTION_CONTINUITY_GATE: "APPROVED",
      STYLE_SPECIFICITY_GATE: "APPROVED"
    }
  };
}

function assertMusicVideoFastLaneJob(job) {
  if (job.production_mode !== MODE) return;
  for (const gate of ["CHARACTER_SHEET_V2_GATE", "ACTION_GATE", "MOTION_CONTINUITY_GATE", "STYLE_SPECIFICITY_GATE"]) {
    if (job.music_video_contract?.gates?.[gate] !== "APPROVED") throw new Error(`music_video_gate_not_approved:${gate}`);
  }
  if (job.video_batch_size !== 4 || job.aspect_ratio !== "16:9" || job.duration_seconds !== 10) {
    throw new Error("music_video_job_contract_changed_after_prepare");
  }
}

module.exports = { MODE, assertMusicVideoFastLaneJob, validateMusicVideoFastLane };
