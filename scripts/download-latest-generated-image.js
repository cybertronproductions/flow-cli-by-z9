#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { chromium } = require("playwright-core");
const { DEFAULT_CDP_URL, parseArgs, isFlowProjectUrl } = require("../src/common");

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.out) throw new Error("missing_--out");
  const browser = await chromium.connectOverCDP(args.cdp || DEFAULT_CDP_URL);
  try {
    const page = browser.contexts().flatMap((context) => context.pages())
      .find((candidate) => isFlowProjectUrl(candidate.url()));
    if (!page) throw new Error("flow_project_not_open");
    const source = await page.getByAltText("Imagem gerada", { exact: true }).first().getAttribute("src");
    if (!source) throw new Error("generated_image_not_found");
    const response = await page.request.get(new URL(source, page.url()).href);
    if (!response.ok()) throw new Error(`image_download_failed:${response.status()}`);
    const bytes = await response.body();
    const out = path.resolve(args.out);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, bytes);
    console.log(JSON.stringify({
      out,
      bytes: bytes.length,
      content_type: response.headers()["content-type"],
      sha256: crypto.createHash("sha256").update(bytes).digest("hex")
    }));
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(`[FAIL] ${error.message}`);
  process.exit(1);
});
