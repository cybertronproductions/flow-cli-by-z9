#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { parseArgs, ensureDir, readJson, writeJson, DEFAULT_CDP_URL, DEFAULT_DOWNLOAD_DIR, flowProjectId } = require("../src/common");
const { withFlow, listMedia, getMediaUrl, downloadSignedMedia } = require("../src/flow-http-contract");

function cleanText(value) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, 800);
}

async function captureInventory(page, projectId, mediaType) {
  const media = (await listMedia({ page, projectId })).filter((item) => item.type === mediaType);
  return {
    schema_version: 2,
    captured_at: new Date().toISOString(),
    project_url: `https://flow.google.com/project/${projectId}`,
    media: media.map((item) => ({
      media_id: item.media_id,
      prompt_hint: cleanText(item.prompt),
      origin: item.origin,
      expected_bytes: item.bytes,
      observed_dimensions: item.dimensions ? [item.dimensions.join("x")] : []
    }))
  };
}

function ffprobe(file) {
  const result = spawnSync("ffprobe", [
    "-v", "error", "-show_entries", "format=duration:stream=codec_name,codec_type,width,height,r_frame_rate",
    "-of", "json", file
  ], { encoding: "utf8", windowsHide: true });
  if (result.status !== 0) return { ok: false, error: cleanText(result.stderr || "ffprobe failed") };
  const parsed = JSON.parse(result.stdout);
  const video = (parsed.streams || []).find((stream) => stream.codec_type === "video") || {};
  return {
    ok: true,
    duration_seconds: Number(parsed.format?.duration || 0),
    width: Number(video.width || 0),
    height: Number(video.height || 0),
    codec: video.codec_name || null,
    frame_rate: video.r_frame_rate || null
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const mediaType = args.type === "image" ? "image" : "video";
  const outDir = ensureDir(path.resolve(args.out || DEFAULT_DOWNLOAD_DIR));
  const inventoryPath = path.resolve(args.inventory || path.join(outDir, `${mediaType}-inventory.json`));
  let projectUrl = null;
  const discover = args["discover-cdp"] === "true";
  const minBytes = Number(args["min-bytes"] || (mediaType === "image" ? 50000 : 100000));
  const records = await withFlow(async ({ page }) => {
    let inventory;
    if (discover) {
      const projectId = args["project-id"] || flowProjectId(args["project-url"] || "") || flowProjectId(page.url());
      if (!projectId) throw new Error("Passe --project-id ou --project-url (ou deixe o projeto aberto no Chrome dedicado).");
      inventory = await captureInventory(page, projectId, mediaType);
      writeJson(inventoryPath, inventory);
      console.log(`[INVENTORY] candidates=${inventory.media.length} file=${inventoryPath}`);
    } else {
      inventory = readJson(inventoryPath);
    }
    if (args["inventory-only"] === "true") {
      console.log("[SAFE] Inventory captured without downloading media.");
      return null;
    }
    if (args["exclude-inventory"]) {
      const excluded = new Set((readJson(path.resolve(args["exclude-inventory"])).media || []).map((item) => item.media_id));
      inventory.media = (inventory.media || []).filter((item) => !excluded.has(item.media_id));
      console.log(`[FILTER] excluded=${excluded.size} remaining=${inventory.media.length}`);
    }
    const limit = Number(args.limit || 0);
    if (Number.isFinite(limit) && limit > 0) inventory.media = (inventory.media || []).slice(0, limit);
    projectUrl = inventory.project_url || null;
    const out = [];
    let mediaIndex = 0;
    for (const item of inventory.media || []) {
      const record = { media_id: item.media_id, prompt_hint: item.prompt_hint || "", status: "pending" };
      try {
        const media = await getMediaUrl({ page, mediaId: item.media_id });
        if (media.type !== mediaType) {
          record.status = "skipped_non_matching";
          record.content_type = media.type;
        } else {
          mediaIndex++;
          const temp = path.join(outDir, `.${item.media_id}.part`);
          const saved = await downloadSignedMedia(media.url, temp);
          if (saved.bytes < minBytes) throw new Error(`${mediaType} body too small (${saved.bytes} bytes)`);
          if (item.expected_bytes && saved.bytes !== Number(item.expected_bytes)) throw new Error(`size mismatch ${saved.bytes} != ${item.expected_bytes}`);
          const subtype = saved.content_type.split("/")[1]?.toLowerCase();
          const extension = mediaType === "video" ? "mp4" : (subtype === "jpeg" ? "jpg" : (subtype === "webp" ? "webp" : "png"));
          const filename = `${String(mediaIndex).padStart(3, "0")}_${item.media_id}.${extension}`;
          const destination = path.join(outDir, filename);
          fs.renameSync(temp, destination);
          Object.assign(record, { status: "downloaded", filename, bytes: saved.bytes, sha256: saved.sha256, probe: ffprobe(destination) });
          console.log(`[OK] ${filename} bytes=${record.bytes} duration=${record.probe.duration_seconds || "?"}`);
        }
      } catch (error) {
        record.status = "failed";
        record.error = cleanText(error.message);
        console.error(`[FAIL] ${item.media_id} ${record.error}`);
      }
      out.push(record);
    }
    return out;
  }, { cdpUrl: args.cdp || DEFAULT_CDP_URL });
  if (!records) return;

  const manifest = {
    schema_version: 1,
    completed_at: new Date().toISOString(),
    project_url: projectUrl,
    output_dir: outDir,
    summary: {
      candidates: records.length,
      downloaded: records.filter((item) => item.status === "downloaded").length,
      non_matching: records.filter((item) => item.status === "skipped_non_matching").length,
      failed: records.filter((item) => item.status === "failed").length,
      technically_valid: records.filter((item) => item.status === "downloaded" && item.probe?.ok).length
    },
    media: records
  };
  const manifestName = mediaType === "video" ? "download-manifest.json" : "image-download-manifest.json";
  const manifestPath = path.join(outDir, manifestName);
  writeJson(manifestPath, manifest);
  console.log(`[DONE] ${JSON.stringify(manifest.summary)} manifest=${manifestPath}`);
  process.exit(manifest.summary.failed ? 2 : 0);
}

main().catch((error) => {
  console.error(`[FAIL] ${cleanText(error.message)}`);
  process.exit(1);
});
