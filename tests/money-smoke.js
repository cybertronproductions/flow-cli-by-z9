#!/usr/bin/env node
"use strict";

// Travas de dinheiro, offline: teto de crédito inválido para antes do Chrome; fila não reenvia vídeo
// ambíguo; aceite só reenvia status 8; falha de medição do QA lança em vez de reprovar a cena.
process.env.FLOW_CDP_URL = "http://127.0.0.1:9";
process.env.FLOW_CDP_PORT = "9";
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "money-smoke-"));
process.env.FLOW_FILA_HOME = tmp;
process.env.FLOW_Z9_HOME = tmp;
const run = (script, argv) => spawnSync(process.execPath, [path.join(__dirname, "..", "scripts", script), ...argv], { env: process.env, encoding: "utf8", timeout: 30000 });

async function main() {
  // 1. --max-credits sem valor / texto / negativo: exit 1 com erro de max-credits, nunca erro de navegador.
  for (const bad of [["--max-credits", "--submit-all"], ["--max-credits", "abc"], ["--max-credits", "-1"]]) {
    const r = run("image-direct.js", ["--prompt", "x", "--kind", "video", ...bad]);
    assert.strictEqual(r.status, 1, `${bad}: ${r.stderr}`);
    assert.match(r.stderr, /max-credits inválido/);
    assert.doesNotMatch(r.stderr, /BROWSER_REQUIRED|Chrome|AUTH_REQUIRED/);
  }
  // O mesmo na entrada da fila e no upload (UUID do projeto conferido antes do Chrome).
  const txt = path.join(tmp, "lote.txt");
  fs.writeFileSync(txt, "# max-credits: abc\nprompt\n");
  assert.strictEqual(run("fila.js", ["add", txt]).status, 1);
  const up = run("upload.js", ["--file", txt, "--project-id", "abc"]);
  assert.strictEqual(up.status, 1);
  assert.match(up.stderr, /project-id inválido/);

  // 2. applyManifest: só imagem sem pedido visto volta pra fila; vídeo vai pra falhou.
  const { applyManifest } = require("../scripts/fila");
  const job = (id, kind, tentativas = 1) => ({ id, kind, tentativas, status: "gerando", media: [] });
  const jobs = [job("ok", "image"), job("antes", "video"), job("gasto", "video", 3), job("img-nogen", "image"), job("vid-nogen", "video"), job("filtro", "video"), job("sumiu", "image")];
  applyManifest({}, jobs, { results: [
    { name: "ok", status: "ok", media: [{ file: "a.png", media_id: "m1" }] },
    { name: "antes", status: "failed", error: "frame_not_in_picker" },
    { name: "gasto", status: "failed", error: "frame_not_in_picker" },
    { name: "img-nogen", status: "failed", submitted_at: 1, error: "sem mídia (no_generation_request)", media: [] },
    { name: "vid-nogen", status: "failed", submitted_at: 1, error: "sem mídia (no_generation_request)", media: [] },
    { name: "filtro", status: "recusado", submitted_at: 1, error: "recusado pelo Flow", media: [] }
  ] });
  assert.deepStrictEqual(jobs.map((j) => [j.id, j.status]), [["ok", "pronto"], ["antes", "pendente"], ["gasto", "falhou"], ["img-nogen", "pendente"], ["vid-nogen", "falhou"], ["filtro", "recusado"], ["sumiu", "falhou"]]);
  assert.deepStrictEqual(jobs[0].media_ids, ["m1"]);
  // Só o que provadamente nem saiu fica com enviado=false (é o que o retentar pode devolver pra fila).
  assert.deepStrictEqual([jobs[2].enviado, jobs[4].enviado, jobs[6].enviado], [false, true, true]);

  // 2b. retentar sem manifesto do resgate (Chrome fechado): nada volta pra fila, nem vídeo ambíguo nem imagem.
  const uuid = "22222222-2222-4222-8222-222222222222";
  const lote = { id: "L", status: "concluido", settings: { kind: "video", aspect: "16:9", count: 1 }, project_id: uuid, max_credits: 70, gasto_esperado: 0 };
  fs.writeFileSync(path.join(tmp, "fila.json"), JSON.stringify({ lotes: { L: lote }, jobs: [
    { id: "L#001", lote: "L", prompt: "a", kind: "video", status: "falhou", erro: "sem mídia (accept_timeout)", enviado: true, media: [], tentativas: 1 },
    { id: "L#002", lote: "L", prompt: "b", kind: "video", status: "falhou", erro: "frame_not_in_picker", enviado: false, media: [], tentativas: 3 }
  ] }));
  assert.strictEqual(run("fila.js", ["retentar", "--contas", "9"]).status, 0);
  const after = JSON.parse(fs.readFileSync(path.join(tmp, "fila.json"), "utf8"));
  assert.deepStrictEqual(after.jobs.map((j) => j.status), ["falhou", "falhou"]);
  assert.match(after.jobs[0].erro, /resgate não rodou/);

  // 2c. .txt inválido na entrada/ não derruba o daemon: vai pra entrada/erro com o motivo.
  fs.mkdirSync(path.join(tmp, "entrada"), { recursive: true });
  fs.writeFileSync(path.join(tmp, "entrada", "ruim.txt"), "# max-credits: 50 créditos\nprompt\n");
  const daemon = run("fila.js", ["run", "--contas", "9"]);
  assert.strictEqual(daemon.status, 0, daemon.stderr);
  assert.ok(!fs.existsSync(path.join(tmp, "entrada", "ruim.txt")));
  assert.ok(fs.readdirSync(path.join(tmp, "entrada", "erro")).some((f) => f.endsWith("ruim.txt.erro.txt")));

  // 2d. Números inválidos que desligariam travas: limiar do QA, pedidos em voo e ritmo.
  const qaManifest = path.join(tmp, "qa.json");
  fs.writeFileSync(qaManifest, "{}");
  for (const bad of [["--threshold"], ["--threshold", "60"]]) {
    const r = run("continuity-qa.js", ["--manifest", qaManifest, "--redo", "--max-credits", "28", ...bad]);
    assert.strictEqual(r.status, 1);
    assert.match(r.stderr, /threshold inválido/);
  }
  for (const bad of [["--inflight", "--submit-all"], ["--pace-ms", "abc"]]) {
    const r = run("image-direct.js", ["--prompt", "x", ...bad]);
    assert.strictEqual(r.status, 1);
    assert.match(r.stderr, /inflight\/--pace-ms inválido/);
  }

  // 3. acceptance: sucesso, status 8 (pode reenviar) e status 3 (ambíguo, não reenvia).
  const { acceptance } = require("../scripts/image-direct");
  const req = (row) => ({
    url: () => "https://flow.google.com/_/Flow/data/batchexecute?rpcids=gen01",
    response: async () => ({ status: () => 200, text: async () => `)]}'\n\n99\n${JSON.stringify([["wrb.fr", "gen01", ...row]])}\n` })
  });
  const id = "11111111-1111-4111-8111-111111111111";
  const okAccept = await acceptance(req([JSON.stringify([[[id, null, "w", `https://flow-content.google/image/${id}?Signature=s`]]])]), "image");
  assert.deepStrictEqual(okAccept, { ok: true, media: [{ id, url: `https://flow-content.google/image/${id}?Signature=s` }] });
  assert.deepStrictEqual(await acceptance(req([null, null, null, [8]]), "image"), { ok: false, retryable: true, error: "status_8" });
  assert.deepStrictEqual(await acceptance(req([null, null, null, [3]]), "image"), { ok: false, retryable: false, error: "status_3" });

  // 3b. Tela unificada (2026-12-17): geração direta sai por WebChannel e o prompt vai em req0___data__.
  const { isWebChannelGeneration, isGenerationRequest, carriesPrompt } = require("../scripts/image-direct");
  const prompt = "red blood cell waving inside an artery, no text";
  const data = JSON.stringify([null, [[prompt]], "x".repeat(600)]);
  const wc = {
    url: () => "https://flow.google.com/_/Flow/streamCreationAgentChat/channel?VER=8&RID=1",
    method: () => "POST",
    postData: () => `count=1&ofs=0&req0___data__=${encodeURIComponent(data)}`
  };
  assert.ok(isWebChannelGeneration(wc) && isGenerationRequest(wc));
  assert.ok(carriesPrompt(wc, prompt));
  assert.ok(!carriesPrompt(wc, "outro prompt"));
  assert.ok(!isWebChannelGeneration({ ...wc, method: () => "GET" }));

  // 4. Medição que falha lança (antes devolvia 0 e o --redo pagava a refação).
  const { ssim, lastFrameIndex } = require("../scripts/continuity-qa");
  const missing = path.join(tmp, "nao-existe.mp4");
  assert.throws(() => ssim(missing, missing), /ssim não mediu/);
  assert.throws(() => lastFrameIndex(missing), /ffprobe não contou/);

  // 5. URL do projeto: só https.
  const { isFlowProjectUrl } = require("../src/common");
  assert.ok(isFlowProjectUrl(`https://flow.google.com/project/${id}`));
  assert.ok(!isFlowProjectUrl(`http://flow.google.com/project/${id}`));
}

main().then(() => {
  console.log("PASS money-smoke: teto, limiar e ritmo inválidos param antes do Chrome; vídeo ambíguo não volta pra fila (nem no retentar); entrada ruim não derruba o daemon; aceite e medição falham fechados.");
}).finally(() => fs.rmSync(tmp, { recursive: true, force: true })).catch((error) => {
  console.error(error);
  process.exit(1);
});
