#!/usr/bin/env node
"use strict";

// Lista projetos (sem --project-id) ou mídias de um projeto, por RPC. Não gasta crédito.
const { parseArgs } = require("../src/common");
const { listProjects, listMedia } = require("../src/flow-http-contract");

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const result = args["project-id"]
    ? await listMedia({ projectId: args["project-id"] })
    : await listProjects({ limit: args.limit });
  console.log(JSON.stringify(result, null, 2));
}

main().catch((error) => {
  console.error(JSON.stringify({ ok: false, code: error.code || "UNEXPECTED", message: error.message }));
  process.exit(1);
});
