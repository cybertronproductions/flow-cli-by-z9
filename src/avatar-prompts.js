"use strict";

const PHONE_REALISM = "natural handheld phone footage, ordinary wide phone lens, chest-height framing, slight handheld tilt, mild perspective distortion, subtle autofocus inconsistency, uneven automatic exposure, mixed white balance, realistic skin pores and flyaway hairs, unedited domestic UGC, no studio polish, no cinematic lighting, no beauty filter, no interface, no watermark";

function identityLock(name) {
  return `Use the attached identity references as the highest-priority source for ${name}'s facial geometry, eye shape, brows, nose, lips, cheekbones, jaw, skin tone, hairline, characteristic asymmetry, age presentation, and body proportions. Do not turn this person into a generic model.`;
}

function imagePrompt({ avatarName, scene, action, wardrobe, framing = "medium close-up", extra = "" }) {
  return [
    "Vertical 9:16 realistic UGC still for a DTC creator campaign.",
    identityLock(avatarName),
    `${avatarName} ${action || "speaks naturally to the camera"}.`,
    wardrobe ? `Wardrobe: ${wardrobe}.` : "Wear believable everyday creator clothing with natural fabric folds.",
    `Scene: ${scene}.`,
    `Composition: ${framing}, slightly imperfect off-center phone framing.`,
    PHONE_REALISM + ".",
    extra,
    "Keep the face sharp and identity-consistent. No extra people, duplicated objects, malformed hands, impossible reflections, plastic skin, readable text, logos, UI, phone frame, or style drift."
  ].filter(Boolean).join(" ");
}

function videoPrompt({ avatarName, scene, action, wardrobe, dialogue, hasAudio, continuation }) {
  return [
    "A continuous 10-second vertical 9:16 talking-head UGC video, one natural take with no internal cuts.",
    continuation
      ? "Begin exactly from the supplied first frame, preserving pose, camera position, background geometry, lighting direction, wardrobe, and identity from the previous clip."
      : "Begin exactly from the supplied first frame; do not redesign the person or the environment.",
    identityLock(avatarName),
    `${avatarName} ${action || "speaks directly to the phone camera with restrained natural hand gestures"}.`,
    wardrobe ? `Wardrobe remains ${wardrobe}.` : "Wardrobe remains unchanged throughout this clip.",
    `Scene: ${scene}.`,
    hasAudio
      ? "Synchronize mouth movement precisely to the attached audio chunk. Do not invent, omit, paraphrase, or add spoken words."
      : dialogue ? `He says exactly: "${dialogue}".` : "Natural silent speaking performance for later audio replacement.",
    PHONE_REALISM + ".",
    "Maintain stable facial structure, teeth, hands, background, and exposure across every frame. No cutaways, no montage, no camera teleportation, no identity drift, no wardrobe change, no extra fingers, no subtitles, no text, no logos, no watermark."
  ].join(" ");
}

module.exports = { imagePrompt, videoPrompt, identityLock, PHONE_REALISM };
