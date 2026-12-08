#!/usr/bin/env node
"use strict";

// Fila permanente do Flow: "solta e fica criando".
//   fila add <arquivo.txt|.json> [--kind video --model "Omni 1.1 Flash" --duration 4s --aspect 16:9 --count 1
//            --project-id UUID --max-credits N --qa --qa-credits N --nome lote]
//   fila run [--contas 9232] [--lote-max 50] [--sempre]   daemon: processa até esvaziar (--sempre = fica vigiando entrada/)
//   fila status [--esperar 60] [--json]                    1 linha; com --esperar segura até mudar algo
//   fila resgatar                                          recupera pelo prompt o que ficou "gerando" (nunca gera de novo)
// .txt: 1 prompt por linha. Cabeçalho "# chave: valor" (kind, model, duration, resolution, aspect, count, project,
// max-credits, qa, qa-credits). Etiquetas por linha: [i] / [v] e proporção [16:9] / [9:16] / [1:1] / [4:3] / [3:4].
// .json: lista do image-direct ([{name, prompt, start_media_id?, end_media_id?}]) ou {settings:{...}, prompts:[...]}.
// Cada lote roda pelo image-direct (processo separado) e herda tudo dele: aba própria, esteira, despachante,
// teto de créditos, reenvio só em status 8, coleta pelos media_id.

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");
const { parseArgs, ensureDir, ROOT, timestamp, DEFAULT_CDP_PORT } = require("../src/common");

const HOME = path.resolve(process.env.FLOW_FILA_HOME || path.join(os.homedir(), ".flow-fila"));
const STATE = path.join(HOME, "fila.json");
const DAEMON = path.join(HOME, "daemon.json");
const INBOX = path.join(HOME, "entrada");
const OUT = path.join(HOME, "saida");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => new Date().toISOString();

function load() {
  try { return JSON.parse(fs.readFileSync(STATE, "utf8")); } catch { return { lotes: {}, jobs: [] }; }
}
function save(state) {
  ensureDir(HOME);
  const tmp = `${STATE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 1));
  fs.renameSync(tmp, STATE);
}
function daemonAlive() {
  try {
    const d = JSON.parse(fs.readFileSync(DAEMON, "utf8"));
    process.kill(d.pid, 0);
    return d;
  } catch { return null; }
}

// ---------- add ----------
const SETTING_KEYS = ["kind", "model", "duration", "resolution", "aspect", "count"];
function parseTxt(text) {
  const settings = {};
  const prompts = [];
  for (const raw of text.replace(/^﻿/, "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const header = line.match(/^#\s*([a-z-]+)\s*:\s*(.+)$/i);
    if (header) { settings[header[1].toLowerCase()] = header[2].trim(); continue; }
    if (line.startsWith("#")) continue;
    const item = { prompt: line };
    item.prompt = item.prompt.replace(/^((?:\[[^\]]+\]\s*)+)/, (tags) => {
      for (const t of tags.match(/\[([^\]]+)\]/g)) {
        const v = t.slice(1, -1).trim().toLowerCase();
        if (v === "i" || v === "imagem") item.kind = "image";
        else if (v === "v" || v === "video" || v === "vídeo") item.kind = "video";
        else if (/^\d+:\d+$/.test(v)) item.aspect = v;
      }
      return "";
    }).trim();
    if (item.prompt) prompts.push(item);
  }
  return { settings, prompts };
}

function add(args) {
  const file = args._file;
  if (!file || !fs.existsSync(file)) throw new Error("Uso: fila add <arquivo.txt|.json> [flags]");
  const text = fs.readFileSync(file, "utf8");
  let { settings, prompts } = file.toLowerCase().endsWith(".json")
    ? (() => { const j = JSON.parse(text.replace(/^﻿/, "")); return Array.isArray(j) ? { settings: {}, prompts: j } : { settings: j.settings || {}, prompts: j.prompts || [] }; })()
    : parseTxt(text);
  for (const k of [...SETTING_KEYS, "project", "max-credits", "qa", "qa-credits"]) if (args[k] != null) settings[k] = args[k];
  if (args["project-id"]) settings.project = args["project-id"];
  const cap = Number(settings["max-credits"] || 0);
  if (!Number.isFinite(cap) || cap < 0) throw new Error(`max-credits inválido (${settings["max-credits"]}): use um número >= 0`);
  const state = load();
  const id = (args.nome || path.basename(file, path.extname(file))).replace(/[^\w.-]+/g, "-").slice(0, 40) + "-" + Date.now().toString(36);
  const kind = settings.kind === "video" ? "video" : "image";
  state.lotes[id] = {
    id, origem: path.resolve(file), criado: now(), status: "pendente",
    settings: { kind, model: settings.model || null, duration: settings.duration || null, resolution: settings.resolution || null, aspect: settings.aspect || (kind === "video" ? "16:9" : "16:9"), count: Number(settings.count || 1) },
    project_id: settings.project || null, conta: args.conta || null,
    max_credits: cap, gasto_esperado: 0,
    qa: String(settings.qa || "") === "true" || settings.qa === true, qa_credits: Number(settings["qa-credits"] || 0), qa_feito: false
  };
  prompts.forEach((p, i) => state.jobs.push({
    id: `${id}#${String(i + 1).padStart(3, "0")}`, lote: id, name: p.name || `${String(i + 1).padStart(3, "0")}`,
    prompt: p.prompt, kind: p.kind || kind, aspect: p.aspect || null,
    start_media_id: p.start_media_id || null, end_media_id: p.end_media_id || null, ref_media_ids: p.ref_media_ids || null,
    status: "pendente", media: [], tentativas: 0, atualizado: now()
  }));
  save(state);
  console.log(`[FILA] lote ${id}: ${prompts.length} prompt(s), ${kind}, teto ${state.lotes[id].max_credits} créditos`);
  return id;
}

// ---------- status ----------
function summary(state = load()) {
  const by = (s) => state.jobs.filter((j) => j.status === s).length;
  const lotes = Object.values(state.lotes);
  const total = state.jobs.length;
  const gasto = lotes.reduce((s, l) => s + (l.gasto_esperado || 0), 0);
  const teto = lotes.reduce((s, l) => s + (l.max_credits || 0) + (l.qa_credits || 0), 0);
  const d = daemonAlive();
  const ativos = lotes.filter((l) => l.status !== "concluido").map((l) => l.id.split("-").slice(0, -1).join("-") || l.id);
  const finalizando = Boolean(d && ativos.length && !by("gerando") && !by("pendente"));
  return {
    finalizando,
    total, pronto: by("pronto"), gerando: by("gerando"), pendente: by("pendente"), falhou: by("falhou"), recusado: by("recusado"),
    gasto, teto, daemon: d ? d.pid : null, lotes_abertos: ativos,
    linha: `fila: ${by("pronto")}/${total} prontos · ${by("gerando")} gerando · ${by("pendente")} na fila · ${by("falhou")} falhas${by("recusado") ? ` · ${by("recusado")} recusados (filtro, mudar prompt)` : ""} · ${gasto}/${teto} cr · daemon ${d ? `ativo (${d.pid})` : "parado"}${finalizando ? " · finalizando (QA)" : ""}${ativos.length ? ` · lotes: ${ativos.join(", ")}` : ""}`
  };
}

// Saída: 3 = ainda trabalhando, 2 = acabou com falhas, 0 = acabou limpo.
// --esperar N: volta na 1a mudança (ou em N s). --ate-acabar: volta só quando terminou (ou em N s, padrão 540).
async function status(args) {
  const untilDone = args["ate-acabar"] === "true";
  const wait = Number(args.esperar || (untilDone ? 540 : 0)) * 1000;
  const start = Date.now();
  const first = summary();
  let s = first;
  const working = (x) => Boolean(x.daemon && (x.gerando || x.pendente || x.finalizando));
  const key = (x) => `${x.pronto}|${x.falhou}|${x.gerando}|${x.daemon}|${x.total}|${x.finalizando}`;
  while (wait && Date.now() - start < wait && working(s) && (untilDone || key(s) === key(first))) {
    await sleep(3000);
    s = summary();
  }
  console.log(args.json === "true" ? JSON.stringify(s) : s.linha);
  process.exitCode = working(s) || s.gerando || s.pendente ? 3 : (s.falhou || s.recusado ? 2 : 0);
}

// ---------- run ----------
function imageDirect(argv) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(ROOT, "scripts", "image-direct.js"), ...argv], { windowsHide: true });
    let log = "";
    child.stdout.on("data", (d) => { log += d; });
    child.stderr.on("data", (d) => { log += d; });
    child.on("close", (code) => resolve({ code, log }));
  });
}

function settingsArgs(lote, kind, aspect) {
  const s = lote.settings;
  const a = ["--kind", kind, "--aspect", aspect || s.aspect, "--count", String(s.count)];
  if (kind === "video") {
    if (s.model) a.push("--model", s.model);
    if (s.duration) a.push("--duration", s.duration);
    if (s.resolution) a.push("--resolution", s.resolution);
  }
  return a;
}

// Volta pro estado o que um manifesto do image-direct diz (pronto, falhou, ou ainda sem mídia).
function applyManifest(state, jobs, manifest) {
  const byName = new Map((manifest.results || []).map((r) => [r.name, r]));
  for (const j of jobs) {
    const r = byName.get(j.id);
    if (r && r.media && r.media.length) Object.assign(j, { status: "pronto", media: r.media.map((m) => m.file), media_ids: r.media.map((m) => m.media_id), erro: null });
    else if (r && r.status === "failed" && !r.submitted_at && j.tentativas < 3) Object.assign(j, { status: "pendente", erro: r.error }); // nem saiu: seguro repetir (até 3x)
    // Pedido nunca saiu da página e a reconciliação (que vigia até o prazo) não achou a mídia: não gerou. Seguro repetir.
    // Só imagem (0 crédito): vídeo cobrado sem o pedido ser visto seria cobrado duas vezes, então vai pra falhou.
    else if (r && j.kind === "image" && /no_generation_request/.test(r.error || "") && !(r.media || []).length && j.tentativas < 3) Object.assign(j, { status: "pendente", erro: r.error });
    // Filtro de conteúdo do Flow: mesmo prompt cai de novo. Não volta pra fila nem pro retentar; muda o prompt.
    else if (r && r.status === "recusado") Object.assign(j, { status: "recusado", erro: r.error });
    // enviado=false só quando provadamente nem saiu: é o que deixa o retentar devolver um vídeo pra fila.
    else Object.assign(j, { status: "falhou", erro: (r && r.error) || "sem resultado no manifesto", enviado: !(r && r.status === "failed" && !r.submitted_at) });
    j.atualizado = now();
  }
}

// Gasto de uma rodada: o maior entre o esperado (custo x aceitos) e a queda real do saldo (pega envio ambíguo cobrado).
const spent = (m) => Math.max(Number(m.credits_expected) || 0, Number(m.credits_spent) || 0);

async function runBatch(state, lote, jobs, port) {
  const kind = jobs[0].kind;
  const aspect = jobs[0].aspect;
  const dir = ensureDir(path.join(OUT, lote.id, `lote-${timestamp()}`));
  const prompts = path.join(dir, "prompts.json");
  fs.writeFileSync(prompts, JSON.stringify(jobs.map((j) => ({ name: j.id, prompt: j.prompt, start_media_id: j.start_media_id || undefined, end_media_id: j.end_media_id || undefined, ref_media_ids: j.ref_media_ids || undefined }))));
  const remaining = Math.max(0, lote.max_credits - lote.gasto_esperado);
  const argv = ["--prompts", prompts, "--submit-all", "--max-credits", String(remaining), "--out", dir, "--cdp", `http://127.0.0.1:${port}`, ...settingsArgs(lote, kind, aspect)];
  argv.push(...(lote.project_id ? ["--project-id", lote.project_id] : ["--new-project"]));
  jobs.forEach((j) => { j.status = "gerando"; j.tentativas++; j.atualizado = now(); j.lote_dir = dir; j.enviado = null; });
  save(state);
  console.log(`[FILA] ${lote.id}: enviando ${jobs.length} (${kind}) na porta ${port}`);
  const { code, log } = await imageDirect(argv);
  const fresh = load();
  const mine = fresh.jobs.filter((j) => jobs.some((x) => x.id === j.id));
  const manifestFile = path.join(dir, "manifest.json");
  if (fs.existsSync(manifestFile)) {
    const manifest = JSON.parse(fs.readFileSync(manifestFile, "utf8"));
    applyManifest(fresh, mine, manifest);
    const l = fresh.lotes[lote.id];
    l.project_id = l.project_id || manifest.project_id;
    if (Number.isFinite(manifest.ui_cost_per_submit)) l.custo = manifest.ui_cost_per_submit;
    l.gasto_esperado += spent(manifest);
  } else {
    // Sem manifesto: o image-direct caiu antes do fim. Pode ter gerado: resgate pelo prompt decide.
    mine.forEach((j) => { j.status = "gerando"; j.erro = `image-direct saiu ${code} sem manifesto: ${log.trim().split("\n").pop()}`; });
    const l = fresh.lotes[lote.id];
    l.project_id = l.project_id || (log.match(/project\/([0-9a-f-]{36})/) || [])[1] || null;
    // Não se sabe o que foi cobrado: reserva o pior caso (custo x envios, ou tudo o que o image-direct podia gastar).
    l.gasto_esperado += l.custo != null ? Math.min(remaining, l.custo * mine.length) : remaining;
  }
  save(fresh);
  return fresh;
}

// Resgate: o que ficou "gerando" (daemon/Chrome caiu) é procurado pelo prompt exato; nunca gera de novo.
async function rescue(port, { which = "gerando", notFound = "falhou" } = {}) {
  let state = load();
  const stuck = state.jobs.filter((j) => j.status === which);
  const byLote = new Map();
  stuck.forEach((j) => byLote.set(j.lote, [...(byLote.get(j.lote) || []), j]));
  for (const [loteId, jobs] of byLote) {
    const lote = state.lotes[loteId];
    if (!lote.project_id) { jobs.forEach((j) => { j.status = "falhou"; j.erro = "resgate sem projeto conhecido"; }); continue; }
    const dir = ensureDir(path.join(OUT, loteId, `resgate-${timestamp()}`));
    const prompts = path.join(dir, "prompts.json");
    fs.writeFileSync(prompts, JSON.stringify(jobs.map((j) => ({ name: j.id, prompt: j.prompt, start_media_id: j.start_media_id || undefined, end_media_id: j.end_media_id || undefined, ref_media_ids: j.ref_media_ids || undefined }))));
    console.log(`[FILA] resgate ${loteId}: ${jobs.length} job(s) pelo prompt, sem gerar`);
    const { code, log } = await imageDirect(["--prompts", prompts, "--collect-only", "--project-id", lote.project_id, "--timeout-sec", "120", "--out", dir, "--cdp", `http://127.0.0.1:${port}`, ...settingsArgs(lote, jobs[0].kind, jobs[0].aspect)]);
    state = load();
    const mf = path.join(dir, "manifest.json");
    const mine = state.jobs.filter((j) => jobs.some((x) => x.id === j.id));
    if (!fs.existsSync(mf)) {
      // Resgate não rodou (Chrome fechado, login, rede): sem prova de nada, ninguém volta pra fila.
      mine.forEach((j) => { j.status = "falhou"; j.erro = `resgate não rodou (saiu ${code}): ${log.trim().split("\n").pop()}`; });
    } else {
      const sent = new Map(mine.map((j) => [j.id, j.enviado]));
      applyManifest(state, mine, JSON.parse(fs.readFileSync(mf, "utf8")));
      // Não achou no projeto: imagem (0 crédito) ou vídeo que provadamente nem saiu podem voltar.
      // Vídeo ambíguo (pode ter sido cobrado) fica em falhou: decisão humana, nunca reenvio automático.
      mine.filter((j) => j.status !== "pronto").forEach((j) => {
        j.enviado = sent.get(j.id);
        j.status = j.kind === "image" || j.enviado === false ? notFound : "falhou";
        j.erro = `resgate não achou no projeto: ${j.erro || ""}`.trim();
      });
    }
    save(state);
  }
}

function ingestInbox(state) {
  ensureDir(INBOX);
  const done = ensureDir(path.join(INBOX, "processados"));
  for (const f of fs.readdirSync(INBOX).filter((x) => /\.(txt|json)$/i.test(x))) {
    const src = path.join(INBOX, f);
    try {
      add({ _file: src });
      fs.renameSync(src, path.join(done, `${Date.now()}-${f}`));
    } catch (e) {
      // Arquivo ruim não derruba o daemon: vai pra entrada/erro com o motivo e os outros lotes seguem.
      const bad = path.join(ensureDir(path.join(INBOX, "erro")), `${Date.now()}-${f}`);
      fs.renameSync(src, bad);
      fs.writeFileSync(`${bad}.erro.txt`, `${e.message}\n`);
      console.error(`[FILA] ${f} recusado: ${e.message} (movido pra ${bad})`);
    }
  }
  return load();
}

async function maybeQa(state, lote, port) {
  if (!lote.qa || lote.qa_feito || lote.settings.kind !== "video") return state;
  const jobs = state.jobs.filter((j) => j.lote === lote.id && j.status === "pronto" && j.start_media_id);
  if (!jobs.length) return state;
  const dir = ensureDir(path.join(OUT, lote.id, "continuity-qa"));
  const manifestFile = path.join(dir, "fila-manifest.json");
  fs.writeFileSync(manifestFile, JSON.stringify({
    project_id: lote.project_id, aspect: lote.settings.aspect, settings: lote.settings,
    results: jobs.map((j) => ({ name: j.id, prompt: j.prompt, start_media_id: j.start_media_id, end_media_id: j.end_media_id, media: j.media.map((file, i) => ({ file, media_id: (j.media_ids || [])[i] })) }))
  }));
  console.log(`[FILA] ${lote.id}: QA de continuidade${lote.qa_credits ? `, refaz até ${lote.qa_credits} cr` : ", só medindo"}`);
  const argv = [path.join(ROOT, "scripts", "continuity-qa.js"), "--manifest", manifestFile, "--out", dir];
  if (lote.qa_credits) argv.push("--redo", "--max-credits", String(lote.qa_credits));
  const r = spawnSync(process.execPath, argv, { encoding: "utf8", windowsHide: true, env: { ...process.env, FLOW_CDP_URL: `http://127.0.0.1:${port}` } });
  const fresh = load();
  // Gasto do QA entra no gasto do lote; sem relatório (QA caiu), conta o teto dele.
  let qaGasto = lote.qa_credits;
  try { qaGasto = JSON.parse(fs.readFileSync(path.join(dir, "continuity-qa.json"), "utf8")).redo_runs.reduce((s, f) => s + spent(JSON.parse(fs.readFileSync(f, "utf8"))), 0); } catch {}
  fresh.lotes[lote.id].gasto_esperado += qaGasto;
  fresh.lotes[lote.id].qa_feito = true;
  fresh.lotes[lote.id].qa_resultado = (r.stdout || "").trim().split("\n").pop();
  fresh.lotes[lote.id].qa_best = path.join(dir, "best");
  save(fresh);
  return fresh;
}

async function run(args) {
  ensureDir(HOME);
  const other = daemonAlive();
  if (other && other.pid !== process.pid) throw new Error(`já tem daemon da fila rodando (pid ${other.pid})`);
  fs.writeFileSync(DAEMON, JSON.stringify({ pid: process.pid, inicio: now() }));
  const ports = String(args.contas || DEFAULT_CDP_PORT).split(",").map((p) => p.trim());
  const port = ports[0]; // ponytail: 1 conta por daemon; várias contas = um daemon por conta (--contas 9234 noutro processo)
  const batchMax = Number(args["lote-max"] || 50);
  try {
    if (load().jobs.some((j) => j.status === "gerando")) await rescue(port);
    for (;;) {
      let state = ingestInbox(load());
      const lote = Object.values(state.lotes).find((l) => l.status !== "concluido" && (!l.conta || l.conta === port)
        && state.jobs.some((j) => j.lote === l.id && j.status === "pendente"));
      if (lote) {
        const pend = state.jobs.filter((j) => j.lote === lote.id && j.status === "pendente");
        const sig = (j) => `${j.kind}|${j.aspect || ""}`;
        const batch = pend.filter((j) => sig(j) === sig(pend[0])).slice(0, batchMax);
        state = await runBatch(state, lote, batch, port);
        if (state.jobs.some((j) => j.status === "gerando")) await rescue(port); // caiu sem manifesto
        console.log(`[FILA] ${summary(load()).linha}`);
        continue;
      }
      // Lotes sem pendente: QA (se pedido) e fecha.
      for (const l of Object.values(state.lotes).filter((x) => x.status !== "concluido")) {
        if (state.jobs.some((j) => j.lote === l.id && j.status === "gerando")) continue;
        state = await maybeQa(state, l, port);
        state.lotes[l.id].status = "concluido";
        state.lotes[l.id].concluido = now();
        save(state);
        console.log(`[FILA] lote ${l.id} concluído`);
      }
      if (args.sempre !== "true") break;
      await sleep(5000);
    }
  } finally {
    try { if (JSON.parse(fs.readFileSync(DAEMON, "utf8")).pid === process.pid) fs.unlinkSync(DAEMON); } catch {}
  }
  console.log(`[FILA] ${summary().linha}`);
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const args = parseArgs(rest);
  args._file = rest.find((r) => !r.startsWith("--") && fs.existsSync(r));
  if (cmd === "add") return add(args);
  if (cmd === "run") return run(args);
  if (cmd === "status") return status(args);
  if (cmd === "resgatar") return rescue(String(args.contas || DEFAULT_CDP_PORT).split(",")[0]);
  // retentar: confere pelo prompt o que falhou; achou = pronto; não achou = volta pra fila só imagem e vídeo que nem saiu.
  if (cmd === "retentar") {
    await rescue(String(args.contas || DEFAULT_CDP_PORT).split(",")[0], { which: "falhou", notFound: "pendente" });
    const st = load();
    for (const l of Object.values(st.lotes)) if (st.jobs.some((j) => j.lote === l.id && j.status === "pendente")) l.status = "pendente";
    save(st);
    return console.log(`[FILA] ${summary().linha}`);
  }
  console.log("Uso: flow-forge fila add <arquivo> | run [--sempre] | status [--esperar 60 | --ate-acabar] | resgatar | retentar");
  process.exitCode = 1;
}

module.exports = { parseTxt, applyManifest };

if (require.main === module) main().catch((e) => { console.error(`[FILA] ERRO: ${e.message}`); process.exit(1); });
