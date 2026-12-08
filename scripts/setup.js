#!/usr/bin/env node
"use strict";

// flow-z9 setup           config + skill no Codex (~/.agents e ~/.codex) + plugin do Claude Code + doctor
// flow-z9 setup --remove  desfaz o setup (não toca no perfil do Chrome nem em ~/.flow-z9)
// flow-z9 update [--tag vX.Y.Z]  npm i -g da tag mais nova do GitHub + setup + update do plugin
// FLOW_Z9_DRY_RUN=1 só imprime os comandos externos; FLOW_Z9_SKIP_CLAUDE=1 ignora o Claude Code.

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { ROOT, dataDir, parseArgs } = require("../src/common");

const REPO = "https://github.com/cybertronproductions/flow-cli-by-z9.git";
const SKILL = "flow-cli-by-z9";
const MARKETPLACE = "arsenal-z9";
const PLUGIN = `flow-z9@${MARKETPLACE}`;
const DRY = process.env.FLOW_Z9_DRY_RUN === "1";
const VERSION = require(path.join(ROOT, "package.json")).version;

const home = os.homedir();
const configPath = path.join(home, ".flow-cli-by-z9.json");
const skillTargets = [
  { label: "agents-skill", dir: path.join(home, ".agents", "skills", SKILL) },
  { label: "codex-skill", dir: path.join(process.env.CODEX_HOME || path.join(home, ".codex"), "skills", SKILL) }
];

function quote(arg) {
  return /[\s"&|<>^()]/.test(arg) ? `"${arg}"` : arg;
}

// Pelo shell, para achar npm.cmd / claude.cmd no Windows. cwd fora da pasta instalada, que o npm substitui.
function sh(cmd, args) {
  const line = [cmd, ...args].map(quote).join(" ");
  console.log(`> ${line}`);
  if (DRY) return 0;
  const result = spawnSync(line, { stdio: "inherit", shell: true, cwd: home, windowsHide: true });
  return result.status ?? 1;
}

function hasClaude() {
  if (process.env.FLOW_Z9_SKIP_CLAUDE === "1") return false;
  return spawnSync("claude --version", { stdio: "ignore", shell: true, windowsHide: true }).status === 0;
}

function readConfig() {
  if (!fs.existsSync(configPath)) return {};
  try {
    return JSON.parse(fs.readFileSync(configPath, "utf8").replace(/^﻿/, ""));
  } catch {
    throw new Error(`config_invalid: ${configPath} não é JSON válido. Corrija ou apague o arquivo e rode de novo.`);
  }
}

function writeConfig(config) {
  fs.writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`, "utf8");
}

const newBackupDir = () => dataDir("backups", new Date().toISOString().replace(/[:.]/g, "-"));

function backupTo(backup, src, name) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(backup, { recursive: true });
  fs.cpSync(src, path.join(backup, name), { recursive: true });
}

function setup() {
  console.log(`FLOW CLI BY Z9 ${VERSION} setup: ${ROOT}`);
  const backup = newBackupDir();
  const config = readConfig();
  backupTo(backup, configPath, "flow-cli-by-z9.json");
  config.cli_home = ROOT; // profile_dir e o resto do config ficam como estão
  writeConfig(config);
  console.log(`[OK] config: ${configPath}`);

  for (const { label, dir } of skillTargets) {
    backupTo(backup, dir, label);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.cpSync(path.join(ROOT, "skills", SKILL), dir, { recursive: true });
    console.log(`[OK] skill: ${dir}`);
  }
  if (fs.existsSync(backup)) console.log(`[OK] backup do que existia: ${backup}`);

  if (hasClaude()) {
    const ok = sh("claude", ["plugin", "marketplace", "add", ROOT]) === 0 && sh("claude", ["plugin", "install", PLUGIN]) === 0;
    if (ok) console.log(`[OK] plugin do Claude Code: ${PLUGIN} (/flow-z9:ready e /flow-z9:fila)`);
    else console.log(`[WARN] plugin do Claude Code não instalou. Rode: claude plugin marketplace add ${quote(ROOT)} e claude plugin install ${PLUGIN}`);
  } else {
    console.log("[--] Claude Code não encontrado: plugin pulado (a skill do Codex já está instalada).");
  }

  console.log("");
  const doctor = spawnSync(process.execPath, [path.join(ROOT, "scripts", "doctor.js")], { stdio: "inherit", windowsHide: true });
  console.log("");
  if (doctor.status === 0) console.log("Pronto. Próximo passo: flow-z9 login (uma vez, com janela, para entrar na conta Google) e depois flow-z9 ready.");
  else console.log("[WARN] O doctor apontou algo acima. Corrija e rode flow-z9 doctor. A instalação em si terminou.");
  return 0;
}

function remove() {
  // Backup antes de apagar: a pasta pode ter sido posta por outra instalação, não por este setup.
  const backup = newBackupDir();
  backupTo(backup, configPath, "flow-cli-by-z9.json");
  for (const { label, dir } of skillTargets) {
    if (!fs.existsSync(dir)) continue;
    backupTo(backup, dir, label);
    fs.rmSync(dir, { recursive: true, force: true });
    console.log(`[OK] removido: ${dir} (backup em ${path.join(backup, label)})`);
  }
  if (hasClaude()) sh("claude", ["plugin", "marketplace", "remove", MARKETPLACE]); // desinstala o flow-z9 junto
  if (fs.existsSync(configPath)) {
    const { cli_home, ...rest } = readConfig();
    if (Object.keys(rest).length) writeConfig(rest);
    else fs.rmSync(configPath);
    console.log(`[OK] config sem cli_home: ${configPath}`);
  }
  console.log(`Ficam: perfil do Chrome, downloads e backups em ${dataDir()}. Para tirar o comando: npm rm -g flow-cli-by-z9`);
  return 0;
}

function latestTag(lsRemote) {
  const key = (tag) => tag.slice(1).split(".").map(Number);
  const tags = [...lsRemote.matchAll(/refs\/tags\/(v\d+\.\d+\.\d+)\r?$/gm)].map((match) => match[1]);
  tags.sort((a, b) => {
    const [x, y] = [key(a), key(b)];
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
  });
  return tags.pop() || null;
}

function update(args) {
  let tag = args.tag;
  if (!tag) {
    const result = spawnSync("git", ["ls-remote", "--tags", "--refs", REPO], { encoding: "utf8", windowsHide: true });
    tag = result.status === 0 ? latestTag(result.stdout) : null;
    if (!tag) throw new Error(`update_failed: não consegui ler as versões de ${REPO}. Confira a internet e se o Git está instalado (git --version) e tente de novo.`);
  }
  console.log(`flow-z9 ${VERSION} -> ${tag}`);
  const steps = [["npm", ["i", "-g", `git+${REPO}#${tag}`]], ["flow-z9", ["setup"]]];
  if (hasClaude()) steps.push(["claude", ["plugin", "marketplace", "update", MARKETPLACE]], ["claude", ["plugin", "update", PLUGIN]]);
  for (const [cmd, cmdArgs] of steps) {
    const status = sh(cmd, cmdArgs);
    if (status !== 0) return status;
  }
  return 0;
}

if (require.main === module) {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || process.argv.includes("-h")) {
    console.log("Uso: flow-z9 setup [--remove] | flow-z9 update [--tag vX.Y.Z]");
    process.exit(0);
  }
  process.chdir(home);
  try {
    process.exitCode = args.update ? update(args) : args.remove ? remove() : setup();
  } catch (error) {
    console.error(`[FAIL] ${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = { latestTag };
