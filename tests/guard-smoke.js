#!/usr/bin/env node
"use strict";

// Trava de privacidade e de versão antes do push. Não abre navegador.
process.env.FLOW_CDP_URL = "http://127.0.0.1:9";

const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const self = path.relative(root, __filename).replace(/\\/g, "/");

// Só padrões genéricos aqui (este arquivo é versionado). Nomes pessoais e de cliente vêm de fora do git:
// .guard-private.txt (ignorado, uma regex por linha) e/ou FLOW_Z9_GUARD_TERMS (uma regex). Sem nenhum, pula essa parte.
const privateFile = path.join(root, ".guard-private.txt");
const FORBIDDEN = [
  /labs\.google\/fx\/api/, /aisandbox-pa/, /session\.json/, /[A-Z]:[\\/]Users[\\/]/i, /\b[A-Z0-9]{1,6}~\d\b/, /CYB-\d+/,
  /\b100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d+\.\d+\b/, /@gmail\.com/i,
  ...[...(fs.existsSync(privateFile) ? fs.readFileSync(privateFile, "utf8").split(/\r?\n/) : []), process.env.FLOW_Z9_GUARD_TERMS || ""]
    .map((term) => term.trim()).filter(Boolean).map((term) => new RegExp(term, "i"))
];
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const SYNTHETIC_UUIDS = new Set([
  "00000000-0000-0000-0000-000000000000",
  "11111111-1111-4111-8111-111111111111",
  "22222222-2222-4222-8222-222222222222",
  "33333333-3333-4333-8333-333333333333",
  "44444444-4444-4444-8444-444444444444",
  "55555555-5555-4555-8555-555555555555"
]);
const STATE_PATHS = ["runtime/", "-profile", "downloads/", "_backup/", "videos/"];

function git(args) {
  const result = spawnSync("git", args, { cwd: root, encoding: "utf8", windowsHide: true });
  if (result.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${result.stderr}`);
  return result.stdout.split(/\r?\n/).filter(Boolean);
}

const problems = [];
// Fora de um checkout git (ZIP da release) não há o que varrer: confere só a versão.
const inGit = spawnSync("git", ["rev-parse", "--is-inside-work-tree"], { cwd: root, encoding: "utf8", windowsHide: true }).stdout?.trim() === "true";
if (!inGit) console.log("guard-smoke: fora de um checkout git, varredura de privacidade pulada");

for (const file of inGit ? git(["ls-files"]) : []) {
  if (STATE_PATHS.some((part) => file.includes(part))) problems.push(`tracked_state: ${file}`);
}

// Tudo que iria pro GitHub (versionado + novo não ignorado). O .gitignore lista os padrões de propósito.
for (const file of inGit ? git(["ls-files", "--cached", "--others", "--exclude-standard"]) : []) {
  const full = path.join(root, file);
  if (file === self || file === ".gitignore" || !fs.existsSync(full)) continue;
  fs.readFileSync(full, "utf8").split(/\r?\n/).forEach((line, index) => {
    for (const pattern of FORBIDDEN) {
      if (pattern.test(line)) problems.push(`private_data: ${file}:${index + 1} ${pattern}`);
    }
    for (const uuid of line.match(UUID) || []) {
      if (!SYNTHETIC_UUIDS.has(uuid.toLowerCase())) problems.push(`real_uuid: ${file}:${index + 1} ${uuid}`);
    }
  });
}

const packageVersion = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).version;
const pluginVersion = JSON.parse(fs.readFileSync(path.join(root, ".claude-plugin", "plugin.json"), "utf8")).version;
const cli = spawnSync(process.execPath, [path.join(root, "bin", "flow-forge.js"), "--version"], { encoding: "utf8", windowsHide: true });
const cliVersion = cli.stdout.trim();
if (pluginVersion !== packageVersion || cliVersion !== `flow-z9 ${packageVersion}`) {
  problems.push(`version_mismatch: package.json=${packageVersion} plugin.json=${pluginVersion} cli="${cliVersion}"`);
}

if (problems.length) {
  for (const problem of problems) console.error(problem);
  console.error(`guard-smoke FAIL (${problems.length})`);
  process.exit(1);
}
console.log("guard-smoke PASS");
