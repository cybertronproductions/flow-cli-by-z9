"use strict";

function assetNames(job, scene) {
  const explicit = scene.output_name || scene.asset_id;
  return {
    image: `${job.run_id}-${scene.id}-IMAGE`,
    video: explicit || `${job.run_id}-${scene.id}-VIDEO`
  };
}

function identityInstruction(job) {
  if (/^No recurring character/i.test(job.character || "")) {
    return "No recurring character or identity reference is required for this batch. Prioritize the scene evidence and scientific visualization.";
  }
  if (job.recurring_identity === false && (job.reference_media || []).length) {
    return "Use the attached media only as the exact visual source for this one-off job. No continuing identity is promised. Do not create a character sheet or redesign the person.";
  }
  const projectRefs = job.project_reference_assets || [];
  if (projectRefs.length) {
    return `Use these existing project assets only as identity references: ${projectRefs.join(", ")}. The identity package must already exist before this Flow job. Never create, regenerate, complete, correct or replace a character sheet inside Flow. Do not regenerate, animate, upload, or modify the references.`;
  }
  if ((job.reference_media || []).length) {
    return "Use the media attached to this message only as identity references. The identity package was created and approved outside Flow. Never create, regenerate, complete, correct or replace a character sheet inside Flow. Do not animate or modify the reference files.";
  }
  return `Use ${job.character || "the established project character"} as the identity reference already available in this project.`;
}

function storyboardInstruction(job) {
  const assets = job.storyboard_assets || [];
  if (!assets.length) {
    return "No approved storyboard asset was supplied. Follow the written scene direction exactly and do not reuse unrelated project media.";
  }
  return `Use these approved project assets only as composition, environment and action maps: ${assets.join(", ")}. They are storyboard collages: never animate them and never use them as facial identity. Create a clean new still for every scene.`;
}

function voiceInstruction(job) {
  if (job.speech !== true) {
    return "Silent performance only: no dialogue, narration, singing, lip-sync or mouth movements suggesting speech.";
  }
  const character = job.flow_character;
  if (!character?.name || character.native_voice !== true) {
    return "BLOCKED: recurring speech requires one saved Flow Character with its native Flow voice attached before generation.";
  }
  return `For every scene, select and use the saved Flow Character named ${JSON.stringify(character.name)}. Use only the native voice already attached to that Flow Character. Do not create, select, describe or substitute another voice, and do not use external audio.`;
}

function listLine(label, value) {
  if (!value || (Array.isArray(value) && !value.length)) return null;
  const text = String(Array.isArray(value) ? value.join("; ") : value);
  return `${label}: ${text}${/[.!?]$/.test(text) ? "" : "."}`;
}

function formatDirection(job) {
  const ratio = String(job.aspect_ratio || "9:16");
  return ratio === "16:9" ? "landscape 16:9" : ratio === "9:16" ? "vertical 9:16" : ratio;
}

function musicVideoStyle(job, scene) {
  if (job.production_mode !== "music_video_fast_lane_v2") return [];
  return [
    `Style preset: ${job.music_video_contract.preset}.`,
    `Identity and skin anchors: ${job.music_video_contract.identity_anchors.join("; ")}.`,
    `World anchors: ${job.music_video_contract.world_anchors.join("; ")}.`,
    listLine("Scene-specific motifs", scene.style_motifs),
    scene.character_required === true
      ? "CHARACTER REQUIRED: the approved protagonist, tactical skin, eyewear and a readable physical action must all be visible. An empty environment is a failed still."
      : "Environment beat: no idle protagonist is required, but the scene must show an active physical event."
  ].filter(Boolean);
}

function imageSceneBlock(job, scene) {
  const names = assetNames(job, scene);
  const style = scene.visual_style || (scene.visual_mode === "scientific"
    ? "Premium evidence-based scientific visualization grounded in a real photographic environment: physically plausible optics, restrained diagnostic overlays, accurate data geometry, no fake readable metrics, no sci-fi holograms."
    : "Photorealistic natural UGC/documentary realism.");
  return [
    `SCENE ${scene.id} — COPY: ${JSON.stringify(scene.dialogue || "")}`,
    listLine("Source anchor", scene.anchor_text),
    scene.source_in != null && scene.source_out != null
      ? `Source timing: ${scene.source_in}s–${scene.source_out}s (${scene.source_duration}s spoken). Raw asset duration remains ${Number(scene.duration_seconds || job.duration_seconds || 6)} seconds.`
      : null,
    `Editorial function: ${scene.editorial_function || "literal B-roll that advances the copy"}.`,
    `New environment: ${scene.scene}.`,
    listLine("Still-image direction", scene.image_prompt || scene.action || "natural documentary action matching the copy"),
    listLine("Performance", scene.performance),
    listLine("Camera", scene.image_camera || scene.camera),
    listLine("Secondary physics", scene.secondary_physics),
    listLine("Scene-specific exclusions", scene.negative_constraints),
    `Create exactly one brand-new ${formatDirection(job)} still image and identify it as ${names.image}.`,
    `${style} Preserve any visible person's face, age, skin tone, hair, body proportions and characteristic asymmetry. No collage, split screen, readable text, logos or watermark.`
  ].filter(Boolean).join("\n");
}

function videoSceneBlock(job, scene) {
  const names = assetNames(job, scene);
  const duration = Number(scene.duration_seconds || job.duration_seconds || 6);
  const directVideo = job.mode === "copy_first_agent_video_only" || job.mode === "broll_omni_video_only";
  const isBrollOmni = job.mode === "broll_omni_video_only";
  const fastMusicVideo = job.production_mode === "music_video_fast_lane_v2";
  const shots = Array.isArray(scene.shots) && scene.shots.length
    ? scene.shots
    : [
        { range: `0.0–${Math.min(2, duration).toFixed(1)}s`, action: "the exact still first frame comes alive with subtle natural movement" },
        { range: `${Math.min(2, duration).toFixed(1)}–${Math.min(4, duration).toFixed(1)}s`, action: scene.action || "a second coherent angle advances the literal action in the copy" },
        { range: `${Math.min(4, duration).toFixed(1)}–${duration.toFixed(1)}s`, action: scene.payoff || "a visual payoff or restrained plot twist completes the beat" }
      ];
  return [
    `SCENE ${scene.id} — COPY: ${JSON.stringify(scene.dialogue || "")}`,
    listLine("Source anchor", scene.anchor_text),
    scene.source_in != null && scene.source_out != null
      ? `Source timing: ${scene.source_in}s–${scene.source_out}s (${scene.source_duration}s spoken). Keep the final handle outside the spoken window.`
      : null,
    directVideo
      ? isBrollOmni
        ? `Create exactly one ${duration}-second ${formatDirection(job)} Google Flow Omni B-roll video identified as ${names.video}. Motion starts at frame zero.`
        : `Use the saved Flow Character and this written scene direction to create exactly one ${duration}-second ${formatDirection(job)} video identified as ${names.video}.`
      : `Use ${names.image} as the exact first frame and create exactly one ${duration}-second ${formatDirection(job)} video identified as ${names.video}.`,
    `Multishot timeline (${shots.length} coherent shots):`,
    ...shots.map((shot, index) => `SHOT ${index + 1} ${shot.range}: ${shot.action}`),
    directVideo
      ? isBrollOmni
        ? `Visual direction: ${scene.action || "literal visual proof of the copy anchor"}. Preserve geography, eyelines, object continuity, wardrobe when present, and physical cause-and-effect across every shot.`
        : "Begin with the saved Flow Character already inside the requested scene. Preserve that exact Character, attached native voice, environment and lighting logic throughout."
      : "Shot 1 must begin on the exact source still. Later shots may change angle or shot size, but must preserve the same person, wardrobe, environment, lighting logic and temporal continuity.",
    listLine("Camera", scene.camera),
    fastMusicVideo ? `Entry motion: ${scene.entry_motion}. Exit motion: ${scene.exit_motion}. Motion speed: EXTREME.` : null,
    fastMusicVideo ? "Movement starts at frame zero. Preserve one continuous action vector. Hide each transition inside whip-pan, foreground occlusion, debris, smoke, portal light or match-on-action; never use a hard cut." : null,
    listLine("Secondary physics", scene.secondary_physics),
    listLine("Scene-specific exclusions", scene.negative_constraints),
    ...musicVideoStyle(job, scene),
    job.speech === true
      ? `Speak this exact copy with native lip sync: ${JSON.stringify(scene.dialogue || "")}.`
      : "Silent performance only: no dialogue, narration, singing, lip-sync or mouth movements suggesting speech.",
    "No subtitles, readable text, logos, watermark, identity drift, duplicated limbs or unrelated scene changes."
  ].join("\n");
}

function buildImagePrompt(job, scenes = job.scenes) {
  return [
    `Execute IMAGE STAGE for Flow production job ${job.run_id}.`,
    `Use ${job.image_model || "the project's current image model"} only. Do not use any video model.`,
    identityInstruction(job),
    storyboardInstruction(job),
    listLine("Casting direction", job.casting_direction),
    "The spoken copy is the source of truth. Create one new still per scene; do not create videos in this stage.",
    "Scene order is editorial order. Give lead scenes marked HERO disproportionate visual impact; keep supporting beats literal and easy to cut.",
    job.production_mode === "music_video_fast_lane_v2"
      ? "This is a high-velocity music film. Every character still must already show a physical action, not a neutral pose; every environment must contain a specific anomaly, threat or interactive mechanism."
      : null,
    "Generate serially. Retry only a failed scene. Never regenerate a completed asset.",
    "Before spending credits, request one confirmation for this stage. Never claim success unless the asset visibly exists in the project library.",
    "At the end, report every requested image asset name with status success, failed or pending.",
    "",
    ...scenes.map((scene) => `${imageSceneBlock(job, scene)}\n`)
  ].join("\n");
}

function buildVideoPrompt(job, scenes = job.scenes) {
  if (job.mode === "animate_existing_image") {
    if (!String(job.video_prompt || "").trim()) throw new Error("animate_existing_image_video_prompt_missing");
    return job.video_prompt;
  }
  const directVideo = job.mode === "copy_first_agent_video_only" || job.mode === "broll_omni_video_only";
  const isBrollOmni = job.mode === "broll_omni_video_only";
  return [
    `Execute VIDEO STAGE for Flow production job ${job.run_id}.`,
    directVideo
      ? isBrollOmni
        ? "Create every requested B-roll directly with Google Flow Omni. Do not create a separate image stage and do not reuse unrelated project media."
        : "Create every requested video directly with the saved Flow Character. Do not create a separate image stage and do not substitute older project media or another character."
      : "Animate only the image assets created by the IMAGE STAGE below. Do not create replacement stills and do not use older project media as first frames.",
    voiceInstruction(job),
    isBrollOmni
      ? `Default duration: ${Number(job.duration_seconds || 10)} seconds. Exactly five causal microshots changing every two seconds: proof, cause, mechanism, consequence, clean close.`
      : `Default duration: ${Number(job.duration_seconds || 6)} seconds. Default rhythm: ${Math.max(1, Number(job.shots_per_video) || 3)} coherent shots distributed across the scene timeline.`,
    job.production_mode === "music_video_fast_lane_v2"
      ? "HIGH_VELOCITY_ACTION: maximum three continuous shots per asset and maximum two motion-hidden transitions. No hard cuts, idle poses, slow camera or generic scenic filler."
      : null,
    "Generate serially. Retry only a failed scene. Never regenerate a completed video.",
    "Before spending credits, request one confirmation for this stage. Never claim completion unless the video visibly exists in the project library.",
    "At the end, report every requested video asset name with status completed, queued, failed or pending.",
    "",
    ...scenes.map((scene) => `${videoSceneBlock(job, scene)}\n`)
  ].join("\n");
}

function videoBatches(job, requestedSize = job.video_batch_size || 4) {
  const size = Math.min(4, Math.max(1, Number(requestedSize) || 4));
  const batches = [];
  for (let index = 0; index < job.scenes.length; index += size) batches.push(job.scenes.slice(index, index + size));
  return batches;
}

function sceneBlock(scene, runId, character, voice) {
  const job = { run_id: runId, character, voice, duration_seconds: scene.duration_seconds || 6, speech: Boolean(voice) };
  return `${imageSceneBlock(job, scene)}\n\n${videoSceneBlock(job, scene)}`;
}

function buildAgentPrompt(job) {
  if (job.workflow?.length === 1 && job.workflow[0] === "generate_images") return buildImagePrompt(job);
  if (job.workflow?.length === 1 && job.workflow[0] === "generate_videos") return buildVideoPrompt(job);
  return `${buildImagePrompt(job)}\n\n--- AFTER ALL IMAGE ASSETS SUCCEED ---\n\n${buildVideoPrompt(job)}`;
}

module.exports = {
  assetNames,
  buildAgentPrompt,
  buildImagePrompt,
  buildVideoPrompt,
  videoBatches,
  imageSceneBlock,
  sceneBlock,
  videoSceneBlock,
  voiceInstruction
};
