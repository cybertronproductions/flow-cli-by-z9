"use strict";

// Contrato do Flow novo (flow.google.com, desde 2026-10): app Angular que fala por
// batchexecute com cookie + XSRF. Toda chamada roda DENTRO do Chrome dedicado (CDP),
// então não existe token nem cookie em disco. Mapa do contrato de 2026-10-09.
// Geração NUNCA passa por aqui: exige reCAPTCHA Enterprise mintado pela própria página
// (e a página detecta sequestro do grecaptcha). Gerar é só pela UI.

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { DEFAULT_CDP_URL, DEFAULT_FLOW_URL } = require("./common");

const FLOW_ORIGIN = "https://flow.google.com";
const RPC = {
  credits: "nzlxg",          // VideoFxService.GetCredits
  projects: "UpteDb",        // FlowService.GetProjects
  projectContents: "Zzl0ze", // FlowService.GetProjectContents
  media: "as29s",            // FlowService.GetMedia -> URL assinada em flow-content.google
  agentSessions: "mrlkwd",   // FlowCreationAgentService.ListSessions
  agentSession: "GN0Bre"     // FlowCreationAgentService.GetSession
};
const UUID = /^[0-9a-f]{8}-[0-9a-f-]{27,}$/i;

class FlowContractError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = "FlowContractError";
    this.code = code;
    this.details = details;
  }
}

const sha256 = (bytes) => crypto.createHash("sha256").update(bytes).digest("hex");
const isoFromTs = (value) => (Array.isArray(value) && value[0] ? new Date(value[0] * 1000).toISOString() : null);

// Compat: a sessão agora vive no Chrome dedicado; arquivo de sessão não é mais lido.
function loadSession() { return {}; }

function assertUuid(value, code) {
  if (!UUID.test(value || "")) throw new FlowContractError(code, `${code}: expected UUID, got ${value || "(empty)"}`);
  return value;
}

function parseBatchResponse(text, rpcid) {
  for (const line of String(text).split("\n")) {
    if (!line.includes('"wrb.fr"')) continue;
    let rows;
    try { rows = JSON.parse(line); } catch { continue; }
    for (const row of rows) {
      if (row[0] !== "wrb.fr" || row[1] !== rpcid) continue;
      if (row[2] == null) throw new FlowContractError("RPC_ERROR", `Flow RPC ${rpcid} failed (status ${JSON.stringify(row[5] ?? null)}).`);
      return JSON.parse(row[2]);
    }
  }
  throw new FlowContractError("CONTRACT_DRIFT", `Flow RPC ${rpcid} missing from response.`);
}

// Roda no navegador: usa o XSRF (SNlM0e) e os ids de build que a própria página expõe.
async function inPageBatchExecute([rpcid, payload]) {
  const w = window.WIZ_global_data;
  if (!w || !w.SNlM0e) return { status: 401, text: "" };
  const qs = new URLSearchParams({
    rpcids: rpcid,
    "source-path": location.pathname,
    "f.sid": w.FdrFJe,
    bl: w.cfb2h,
    hl: document.documentElement.lang || "pt-BR",
    _reqid: String(100000 + Math.floor(Math.random() * 800000)),
    rt: "c"
  });
  const body = new URLSearchParams({ "f.req": JSON.stringify([[[rpcid, JSON.stringify(payload), null, "generic"]]]), at: w.SNlM0e });
  const response = await fetch(`${w.eptZe || "/_/AiSandboxAngularFrontend/"}data/batchexecute?${qs}`, {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/x-www-form-urlencoded;charset=UTF-8", "x-same-domain": "1" },
    body
  });
  return { status: response.status, text: await response.text() };
}

async function rpc(page, rpcid, payload = [], { timeoutMs = 30000 } = {}) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new FlowContractError("TIMEOUT", `Flow RPC ${rpcid} timeout after ${timeoutMs}ms`)), timeoutMs);
  });
  try {
    const { status, text } = await Promise.race([page.evaluate(inPageBatchExecute, [rpcid, payload]), timeout]);
    if (status === 401 || status === 403) throw new FlowContractError("AUTH_REQUIRED", "Flow sem login no Chrome dedicado. Rode: flow-forge login");
    if (status === 429) throw new FlowContractError("RATE_LIMITED", `Flow RPC ${rpcid} rate limited`);
    if (status >= 400) throw new FlowContractError(status >= 500 ? "PROVIDER_ERROR" : "CONTRACT_DRIFT", `Flow RPC ${rpcid} HTTP ${status}`, { status });
    return parseBatchResponse(text, rpcid);
  } finally {
    clearTimeout(timer);
  }
}

// CDP cru (WebSocket nativo do Node 22): a auto-cura não pode depender do Playwright, que é o que trava.
function cdpSend(wsUrl, method, params = {}, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const done = (fn, value) => { clearTimeout(timer); ws.close(); fn(value); };
    const timer = setTimeout(() => done(reject, new Error(`${method} timeout`)), timeoutMs);
    ws.onopen = () => ws.send(JSON.stringify({ id: 1, method, params }));
    ws.onmessage = (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id === 1) msg.error ? done(reject, new Error(msg.error.message)) : done(resolve, msg.result);
    };
    ws.onerror = () => done(reject, new Error(`${method}: websocket error`));
  });
}

// CPU por segundo de cada renderer entre duas amostras de SystemInfo.getProcessInfo.
function rendererCpuRates(samplesA, samplesB, intervalMs) {
  const before = new Map(samplesA.filter((p) => p.type === "renderer").map((p) => [p.id, p.cpuTime]));
  return new Map(samplesB.filter((p) => p.type === "renderer" && before.has(p.id))
    .map((p) => [p.id, (p.cpuTime - before.get(p.id)) / (intervalMs / 1000)]));
}

// Decisão pura: só renderer em loop (>= 0.8 s de CPU por segundo) e só se alguma aba travou.
// ponytail: CDP não liga aba a pid; um renderer saudável muito ocupado ao lado de uma aba travada também cai.
function pickHungRenderers(samplesA, samplesB, intervalMs, hungPageCount) {
  if (!hungPageCount) return [];
  return [...rendererCpuRates(samplesA, samplesB, intervalMs)].filter(([, rate]) => rate >= 0.8).map(([pid]) => pid);
}

// Aba que não responde Runtime.evaluate trava o connectOverCDP. Mata só o renderer em loop, fecha a aba
// morta e reabre o Flow. Nunca reinicia o Chrome.
async function healHungFlow(cdpUrl) {
  const json = (p) => fetch(`${cdpUrl}${p}`, { signal: AbortSignal.timeout(3000) }).then((r) => r.json());
  const pages = (await json("/json/list")).filter((t) => t.type === "page");
  const alive = await Promise.all(pages.map((t) => cdpSend(t.webSocketDebuggerUrl, "Runtime.evaluate", { expression: "1" }).then(() => true, () => false)));
  const hung = pages.filter((_, i) => !alive[i]);
  if (!hung.length) return { healed: false };

  const browserWs = (await json("/json/version")).webSocketDebuggerUrl;
  const sample = () => cdpSend(browserWs, "SystemInfo.getProcessInfo").then((r) => r.processInfo);
  const a = await sample();
  const t0 = Date.now();
  await new Promise((r) => setTimeout(r, 1000));
  const b = await sample();
  const intervalMs = Date.now() - t0;
  const rates = rendererCpuRates(a, b, intervalMs);
  const killed = [];
  for (const pid of pickHungRenderers(a, b, intervalMs, hung.length)) {
    try { process.kill(pid); killed.push({ pid, cpu_pct: Math.round(rates.get(pid) * 100) }); } catch {}
  }
  for (const t of hung) await cdpSend(browserWs, "Target.closeTarget", { targetId: t.id }).catch(() => {});
  const flowLeft = (await json("/json/list")).some((t) => t.type === "page" && t.url.startsWith(`${FLOW_ORIGIN}/`));
  if (!flowLeft) await cdpSend(browserWs, "Target.createTarget", { url: `${FLOW_ORIGIN}/` }).catch(() => {});
  const who = killed.length ? `${killed.map((k) => `renderer pid ${k.pid} a ${k.cpu_pct}% de CPU`).join(", ")} encerrado` : "nenhum renderer em loop";
  console.error(`[HEAL] aba do Flow travada: ${who}, aba ${flowLeft ? "fechada" : "reaberta"}`);
  return { healed: true, killed: killed.map((k) => k.pid), closed: hung.map((t) => t.id) };
}

// ownPage: quem mexe na TELA (gerar) abre a própria aba e fecha no fim. Duas rodadas na mesma aba se
// atropelam (frame trocado, crédito queimado). Leitura por RPC pode usar qualquer aba do Flow.
async function openFlow({ cdpUrl = DEFAULT_CDP_URL, projectId, ownPage = false } = {}) {
  const { chromium } = require("playwright-core");
  const up = await fetch(`${cdpUrl}/json/version`, { signal: AbortSignal.timeout(3000) }).then((r) => r.ok, () => false);
  if (!up) throw new FlowContractError("BROWSER_REQUIRED", `Chrome dedicado do Flow fechado em ${cdpUrl}. Rode: flow-forge headless-start`);
  const connect = () => chromium.connectOverCDP(cdpUrl, { timeout: 15000 });
  let browser;
  try {
    browser = await connect();
  } catch {
    await healHungFlow(cdpUrl).catch((error) => console.error(`[HEAL] falhou: ${error.message}`));
    try {
      browser = await connect();
    } catch (error) {
      throw new FlowContractError("BROWSER_HUNG", `Chrome do Flow está aberto em ${cdpUrl}, mas uma aba não responde (travada) e a auto-cura não resolveu. Não reinicie o Chrome: encerre só o processo da aba travada. Detalhe: ${String(error.message).split("\n")[0]}`);
    }
  }
  const context = browser.contexts()[0];
  const pages = context.pages();
  const isFlowPage = (p) => p.url().startsWith(`${FLOW_ORIGIN}/`);
  const appPages = pages.filter((p) => isFlowPage(p) && !p.url().startsWith(`${FLOW_ORIGIN}/about`));
  let page = ownPage ? null : ((projectId && appPages.find((p) => p.url().includes(`/project/${projectId}`)))
    || appPages.find((p) => p.url().includes("/project/"))
    || appPages[0]);
  // Aba que esta rodada criou: se falhar (sem login, timeout), fecha. Antes ficava aberta e cada
  // auth-status deslogado somava uma aba (27 abas num Chrome em 2026-11-05).
  const created = !page;
  // Login do Google aberto e nenhuma aba do Flow logada: alguém está entrando. Abrir aba nova
  // roubaria o foco da tela de login no meio da senha.
  if (created && pages.some((p) => p.url().startsWith("https://accounts.google.com/"))) {
    await browser.close().catch(() => {});
    throw new FlowContractError("AUTH_REQUIRED", "Flow sem login: login do Google em andamento no Chrome dedicado. Termine o login e rode de novo.");
  }
  if (created) page = await context.newPage();
  const giveUp = async () => {
    if (ownPage || created) await page.close().catch(() => {});
    await browser.close().catch(() => {});
  };
  try {
    if (projectId && !page.url().includes(`/project/${projectId}`)) {
      await page.goto(`${FLOW_ORIGIN}/project/${projectId}`, { waitUntil: "domcontentloaded", timeout: 60000 });
    } else if (!isFlowPage(page)) {
      await page.goto(DEFAULT_FLOW_URL, { waitUntil: "domcontentloaded", timeout: 60000 });
    }
  } catch (error) {
    await giveUp();
    throw error;
  }
  const ready = await page.waitForFunction(() => Boolean(window.WIZ_global_data?.SNlM0e), null, { timeout: 30000 }).then(() => true, () => false);
  if (!ready) {
    const url = page.url();
    await giveUp();
    throw new FlowContractError("AUTH_REQUIRED", `Flow sem login no Chrome dedicado (${url}). Rode: flow-forge login`);
  }
  return { browser, context, page, ownPage };
}

// Abre, executa e desconecta (o Chrome dedicado continua aberto; a aba própria é fechada).
async function withFlow(fn, options = {}) {
  const flow = await openFlow(options);
  try {
    return await fn(flow);
  } finally {
    if (flow.ownPage) await flow.page.close().catch(() => {});
    await flow.browser.close().catch(() => {});
  }
}

const usePage = (options, fn) => (options.page ? fn(options.page) : withFlow(({ page }) => fn(page), options));

async function getCredits(page) {
  const credits = await rpc(page, RPC.credits, []);
  return { credits: Number(credits[0]), credits_expire_at: isoFromTs(credits[6]) };
}

async function getAccountStatus(_legacySession, options = {}) {
  return usePage(options, async (page) => {
    const account = await page.evaluate(() => window.WIZ_global_data?.oPEP7c || null);
    return {
      authenticated: true,
      account,
      email: account, // alias: quem confere a conta pela chave `email`
      ...(await getCredits(page)),
      transport: "batchexecute-in-browser",
      token_persisted: false
    };
  });
}

async function listProjects(options = {}) {
  return usePage(options, async (page) => {
    const data = await rpc(page, RPC.projects, ["projects/*", Number(options.limit || 50), null, null, null, null, [1]]);
    return (data[0] || []).map((item) => ({ project_id: item[0], title: item[1]?.[0] || "", updated_at: isoFromTs(item[1]?.[2]) }));
  });
}

function mediaFromContents(item, titles = new Map()) {
  const isVideo = Boolean(item[7]);
  const generation = isVideo ? item[7]?.[0] : item[6]?.[0];
  return {
    media_id: item[0],
    workflow_id: item[2] || null,
    type: isVideo ? "video" : "image",
    origin: generation ? "generated" : "uploaded",
    prompt: generation?.[7] || "",
    created_at: isoFromTs(item[5]?.[0]),
    bytes: item[5]?.[13] ?? null,
    dimensions: isVideo ? null : (item[6]?.[2] || null),
    // Mesmo token "asb" que o seletor de mídia da UI usa na miniatura (casa mídia ↔ opção).
    thumb_token: item[5]?.[5]?.split("/asb/")[1]?.split("=")[0] || null,
    // Título curto que o Flow dá (é o que a busca do seletor encontra).
    title: titles.get(item[0]) || null
  };
}

async function listMedia({ projectId, ...options }) {
  assertUuid(projectId, "INVALID_PROJECT_ID");
  return usePage(options, async (page) => {
    const data = await rpc(page, RPC.projectContents, [`projects/${projectId}`, null, null, null, [1]]);
    const titles = new Map((data[1] || []).map((scene) => [scene[3]?.[4], scene[3]?.[0]]));
    return (data[2] || []).map((item) => mediaFromContents(item, titles));
  });
}

function signedUrls(value, out = []) {
  if (typeof value === "string" && value.startsWith("https://flow-content.google/")) out.push(value);
  else if (Array.isArray(value)) value.forEach((child) => signedUrls(child, out));
  return out;
}

async function getMediaUrl({ mediaId, ...options }) {
  assertUuid(mediaId, "INVALID_MEDIA_ID");
  return usePage(options, async (page) => {
    const urls = signedUrls(await rpc(page, RPC.media, [mediaId]));
    const url = urls.find((u) => u.includes("/video/")) || urls.find((u) => u.includes("/image/"));
    if (!url) throw new FlowContractError("MEDIA_NOT_READY", `Flow media ${mediaId} has no downloadable URL yet.`);
    return { url, type: url.includes("/video/") ? "video" : "image" };
  });
}

// URL assinada (Cloud CDN) baixa o original byte a byte, sem cookie.
async function downloadSignedMedia(url, destination) {
  const response = await fetch(url);
  if (!response.ok) throw new FlowContractError("DOWNLOAD_FAILED", `flow-content HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.writeFileSync(destination, bytes);
  return { bytes: bytes.length, sha256: sha256(bytes), content_type: (response.headers.get("content-type") || "").split(";")[0] };
}

const agentSessionView = (item) => ({
  agentSessionId: item[0],
  sessionContext: { sessionTitle: item[1]?.[0] || null, lastUpdatedTime: isoFromTs(item[1]?.[2]) }
});

async function listAgentSessions({ projectId, ...options }) {
  assertUuid(projectId, "INVALID_PROJECT_ID");
  return usePage(options, async (page) => (await rpc(page, RPC.agentSessions, [projectId]))[0]?.map(agentSessionView) || []);
}

async function getAgentSession({ sessionId, ...options }) {
  assertUuid(sessionId, "INVALID_AGENT_SESSION_ID");
  return usePage(options, async (page) => {
    const data = await rpc(page, RPC.agentSession, [sessionId]);
    return { sessionInfo: agentSessionView(data[0] || []), turns: data[1] || [] };
  });
}

// Mídias criadas pela resposta de uma geração (payload já parseado do batchexecute).
// Imagem (ogiZ0b): data[0] = [[mediaId, null, workflowId, …URL assinada]] e volta com a mídia pronta.
// Vídeo (nprQif e afins): volta na hora, data[3] = [[mediaId, projectId, workflowId, …]]; fica pronto depois.
function generationMedia(data, kind) {
  const urlIn = (entry) => {
    const urls = [];
    const walk = (v) => { if (typeof v === "string" && v.startsWith("https://flow-content.google/")) urls.push(v); else if (Array.isArray(v)) v.forEach(walk); };
    walk(entry);
    return urls.find((u) => u.includes(`/${kind}/`)) || null;
  };
  const pick = (list) => (Array.isArray(list) ? list : []).map((e) => ({ id: e?.[0], url: urlIn(e) })).filter((m) => UUID.test(m.id || ""));
  const image = pick(data?.[0]);
  return image.length ? image : pick(data?.[3]);
}

// ponytail: upload por RPC (FlowService.UploadImage, rpcid maseQ) não mapeado; referências sobem pela UI.
async function uploadReference() {
  throw new FlowContractError("NOT_SUPPORTED", "Upload HTTP saiu do ar com o flow.google.com. Referências sobem pela UI (agent-run / flow-reference-attachments).");
}

module.exports = {
  FLOW_ORIGIN,
  RPC,
  FlowContractError,
  loadSession,
  parseBatchResponse,
  generationMedia,
  rpc,
  pickHungRenderers,
  healHungFlow,
  openFlow,
  withFlow,
  getCredits,
  getAccountStatus,
  listProjects,
  listMedia,
  getMediaUrl,
  downloadSignedMedia,
  listAgentSessions,
  getAgentSession,
  uploadReference
};
