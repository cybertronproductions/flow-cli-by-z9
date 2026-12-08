#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { parseArgs } = require("../src/common");
const { loadSession, uploadReference } = require("../src/flow-http-contract");

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.image || !args["project-id"]) throw new Error("Usage: flow-forge reference-upload-http --image file.png --project-id UUID [--execute]");
  const image = path.resolve(args.image);
  if (!fs.existsSync(image)) throw new Error(`reference_media_not_found:${image}`);
  if (args.execute !== "true") {
    console.log(JSON.stringify({ dry_run: true, image, project_id: args["project-id"], external_write: "upload_only", credits_spent: 0 }));
    return;
  }
  const session = loadSession(args.session);
  const result = await uploadReference({ session, projectId: args["project-id"], imagePath: image });
  console.log(JSON.stringify({ ok: true, ...result }, null, 2));
}

main().catch((error) => {
  console.error(JSON.stringify({ ok: false, code: error.code || "UNEXPECTED", message: error.message }));
  process.exit(1);
});
