#!/usr/bin/env node
"use strict";

// setup / setup --remove / update num HOME temporário. Nunca chama o Claude Code nem instala nada.
process.env.FLOW_CDP_URL = "http://127.0.0.1:9";

const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { latestTag } = require("../scripts/setup");

const root = path.resolve(__dirname, "..");
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "flow-z9-setup-"));

try {
  const env = { ...process.env, HOME: temp, USERPROFILE: temp, FLOW_Z9_SKIP_CLAUDE: "1" };
  for (const key of ["CODEX_HOME", "FLOW_Z9_HOME", "FLOW_Z9_DRY_RUN"]) delete env[key];
  const cli = (args, extraEnv = {}) => {
    const result = spawnSync(process.execPath, [path.join(root, "bin", "flow-forge.js"), ...args], {
      env: { ...env, ...extraEnv }, encoding: "utf8", windowsHide: true
    });
    assert.strictEqual(result.status, 0, `${args.join(" ")}\n${result.stdout}\n${result.stderr}`);
    return result.stdout;
  };

  const configPath = path.join(temp, ".flow-cli-by-z9.json");
  const profileDir = path.join(temp, "perfil-existente");
  fs.writeFileSync(configPath, `﻿${JSON.stringify({ profile_dir: profileDir })}`);
  const skills = [
    path.join(temp, ".agents", "skills", "flow-cli-by-z9"),
    path.join(temp, ".codex", "skills", "flow-cli-by-z9")
  ];
  fs.mkdirSync(skills[1], { recursive: true });
  fs.writeFileSync(path.join(skills[1], "ANTIGA.md"), "versao anterior");

  cli(["setup"]);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(configPath, "utf8")), { profile_dir: profileDir, cli_home: root });
  for (const dir of skills) {
    assert.ok(fs.existsSync(path.join(dir, "SKILL.md")), `skill missing: ${dir}`);
    assert.ok(!fs.existsSync(path.join(dir, "ANTIGA.md")), `old skill not replaced: ${dir}`);
  }
  const backups = path.join(temp, ".flow-z9", "backups");
  const [stamp] = fs.readdirSync(backups);
  assert.ok(fs.existsSync(path.join(backups, stamp, "codex-skill", "ANTIGA.md")), "old skill not backed up");
  assert.ok(fs.existsSync(path.join(backups, stamp, "flow-cli-by-z9.json")), "config not backed up");

  cli(["setup", "--remove"]);
  for (const dir of skills) assert.ok(!fs.existsSync(dir), `skill not removed: ${dir}`);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(configPath, "utf8")), { profile_dir: profileDir });
  assert.ok(fs.existsSync(backups), "remove must not touch ~/.flow-z9");
  const removed = fs.readdirSync(backups).filter((d) => d !== stamp);
  assert.ok(removed.some((d) => fs.existsSync(path.join(backups, d, "codex-skill", "SKILL.md"))), "remove must back up the skill before deleting");

  const dry = cli(["update", "--tag", "v9.9.9"], { FLOW_Z9_DRY_RUN: "1" });
  assert.match(dry, /npm i -g git\+https:\/\/github\.com\/cybertronproductions\/flow-cli-by-z9\.git#v9\.9\.9/);
  assert.match(dry, /> flow-z9 setup/);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(configPath, "utf8")), { profile_dir: profileDir }, "dry run changed config");

  const lsRemote = ["a\trefs/tags/v1.5.0", "b\trefs/tags/v2.0.0", "c\trefs/tags/v2.10.0", "d\trefs/tags/v2.9.1", "e\trefs/tags/v3.0.0-rc1", ""].join("\n");
  assert.strictEqual(latestTag(lsRemote), "v2.10.0");
  assert.strictEqual(latestTag(""), null);

  console.log("setup-smoke PASS");
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
