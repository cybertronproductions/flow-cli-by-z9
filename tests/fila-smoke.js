#!/usr/bin/env node
"use strict";

// Fila: .txt com cabeçalho/etiquetas vira jobs certos; status em 1 linha com código de saída 3 (pendente).
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const home = fs.mkdtempSync(path.join(os.tmpdir(), "fila-smoke-"));
const txt = path.join(home, "lote.txt");
fs.writeFileSync(txt, "# kind: image\n# max-credits: 0\n\n[i] gear macro\n[v] [9:16] neon sign\n# comentário\nsem etiqueta\n");
const cli = path.join(__dirname, "..", "scripts", "fila.js");
const env = { ...process.env, FLOW_FILA_HOME: home };
assert.strictEqual(spawnSync(process.execPath, [cli, "add", txt, "--nome", "smoke"], { env, encoding: "utf8" }).status, 0);
const state = JSON.parse(fs.readFileSync(path.join(home, "fila.json"), "utf8"));
assert.deepStrictEqual(state.jobs.map((j) => [j.kind, j.aspect, j.prompt]), [["image", null, "gear macro"], ["video", "9:16", "neon sign"], ["image", null, "sem etiqueta"]]);
const st = spawnSync(process.execPath, [cli, "status"], { env, encoding: "utf8" });
assert.strictEqual(st.status, 3);
assert.match(st.stdout, /^fila: 0\/3 prontos · 0 gerando · 3 na fila/);
fs.rmSync(home, { recursive: true, force: true });
console.log("PASS fila-smoke: txt com cabeçalho/etiquetas vira jobs; status em 1 linha.");
