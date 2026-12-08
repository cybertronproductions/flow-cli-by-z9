#!/usr/bin/env node
"use strict";

const { chromium } = require("playwright-core");
const { DEFAULT_CDP_URL, parseArgs, isFlowProjectUrl } = require("../src/common");

function mediaId(value) {
  try { return new URL(value).searchParams.get("name"); } catch { return null; }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.contains) throw new Error("missing_--contains");
  const browser = await chromium.connectOverCDP(args.cdp || DEFAULT_CDP_URL);
  try {
    const page = browser.contexts().flatMap((context) => context.pages())
      .find((candidate) => isFlowProjectUrl(candidate.url()));
    if (!page) throw new Error("flow_project_not_open");
    const matches = page.locator("p").filter({ hasText: args.contains });
    if (!await matches.count()) throw new Error("matching_message_not_found");
    const result = await matches.last().evaluate((element) => {
      let node = element;
      for (let depth = 0; node && depth < 9; depth++, node = node.parentElement) {
        const images = [...node.querySelectorAll("img")].map((img) => ({
          alt: img.alt || "",
          src: img.currentSrc || img.src
        })).filter((item) => item.src);
        if (images.length >= 2) return { depth, images };
      }
      return { depth: null, images: [] };
    });
    console.log(JSON.stringify({
      contains: args.contains,
      depth: result.depth,
      references: result.images.map((item, index) => ({
        order: index + 1,
        media_id: mediaId(item.src),
        alt: item.alt,
        src: item.src
      }))
    }, null, 2));
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(`[FAIL] ${error.stack || error.message}`);
  process.exit(1);
});
