#!/usr/bin/env node
"use strict";

const { parseArgs } = require("../src/common");
const { loadSession, getAccountStatus } = require("../src/flow-http-contract");

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const session = loadSession(args.session);
  const status = await getAccountStatus(session);
  console.log(JSON.stringify(status, null, 2));
}

main().catch((error) => {
  console.error(JSON.stringify({ ok: false, code: error.code || "UNEXPECTED", message: error.message }));
  process.exit(1);
});
