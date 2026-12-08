#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { parseArgs, readJson, ensureDir } = require("../src/common");

function ff(value) {
  return Number(value).toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.plan || !args.out) throw new Error("Usage: broll-render --plan edit-plan.json --out preview.mp4 [--asset-root DIR]");
  const planPath = path.resolve(args.plan);
  const plan = readJson(planPath);
  if (plan.policy?.overlay_only === false) {
    throw new Error("Edit plan is not overlay-only; refusing to replace the VSL base.");
  }
  if (plan.policy?.preserve_base_audio === false) {
    throw new Error("Edit plan does not preserve base audio; refusing to render.");
  }
  const baseVideo = path.resolve(args.base || plan.base_video || "");
  if (!fs.existsSync(baseVideo)) throw new Error(`Base video not found: ${baseVideo}`);
  const assetRoot = path.resolve(args["asset-root"] || path.dirname(path.dirname(planPath)));
  const output = path.resolve(args.out);
  ensureDir(path.dirname(output));

  const timeline = (plan.timeline || []).filter((item) => item.status === "aligned");
  if (!timeline.length) throw new Error("Edit plan has no aligned B-rolls.");
  const command = ["-hide_banner", "-y", "-i", baseVideo];
  for (const item of timeline) {
    const file = path.resolve(assetRoot, item.asset);
    if (!fs.existsSync(file)) throw new Error(`B-roll not found for scene ${item.scene_id}: ${file}`);
    command.push("-i", file);
  }

  const filters = [];
  let base = "0:v";
  timeline.forEach((item, index) => {
    const input = index + 1;
    const overlay = `ov${input}`;
    const next = `v${input}`;
    const start = ff(item.timeline_start);
    const end = ff(item.timeline_end);
    const sourceOut = ff(item.source_out);
    filters.push(`[${input}:v]trim=start=0:end=${sourceOut},setpts=PTS-STARTPTS+${start}/TB,scale=1080:1920:flags=lanczos,setsar=1[${overlay}]`);
    filters.push(`[${base}][${overlay}]overlay=0:0:enable='between(t,${start},${end})':eof_action=pass[${next}]`);
    base = next;
  });

  const filterPath = path.join(path.dirname(output), "broll-overlay-filter.txt");
  fs.writeFileSync(filterPath, `${filters.join(";\n")}\n`, "utf8");
  command.push(
    "-filter_complex_script", filterPath,
    "-map", `[${base}]`, "-map", "0:a?",
    "-c:v", "h264_nvenc", "-preset", "p4", "-tune", "hq", "-rc", "vbr", "-cq", "20", "-b:v", "0",
    "-c:a", "copy", "-movflags", "+faststart", output
  );
  console.log(`[RENDER] base=${baseVideo}`);
  console.log(`[RENDER] overlays=${timeline.length} output=${output}`);
  const result = spawnSync("ffmpeg", command, { stdio: "inherit", windowsHide: true });
  if (result.status !== 0) process.exit(result.status || 1);
  console.log(`[DONE] ${output}`);
}

try { main(); } catch (error) { console.error(`[FAIL] ${error.message}`); process.exit(1); }
