"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const DEFAULT_CDP_PORT = Number(process.env.FLOW_CDP_PORT || 9232);
const DEFAULT_CDP_URL = process.env.FLOW_CDP_URL || `http://127.0.0.1:${DEFAULT_CDP_PORT}`;
const DEFAULT_FLOW_URL = process.env.FLOW_URL || "https://flow.google.com/";
const DEFAULT_DOWNLOAD_DIR = path.resolve(process.env.FLOW_DOWNLOAD_DIR || dataDir("downloads"));
const DEFAULT_REPORT_DIR = path.resolve(process.env.FLOW_REPORT_DIR || dataDir("reports"));

// Perfil do navegador, downloads e staging ficam fora da pasta do código (que o update substitui).
function dataDir(...parts) {
  return path.join(process.env.FLOW_Z9_HOME || path.join(os.homedir(), ".flow-z9"), ...parts);
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith("--")) continue;
    const key = arg.slice(2);
    const next = argv[i + 1];
    if (next && !next.startsWith("--")) {
      out[key] = next;
      i++;
    } else {
      out[key] = "true";
    }
  }
  return out;
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function writeJson(file, data) {
  ensureDir(path.dirname(file));
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

function timestamp() {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

function flowProjectId(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || !["flow.google.com", "labs.google"].includes(url.hostname)) return null;
    return url.pathname.match(/\/project\/([^/?#]+)/i)?.[1] || null;
  } catch {
    return null;
  }
}

function isFlowUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && (url.hostname === "flow.google.com" ||
      (url.hostname === "labs.google" && /\/flow(?:\/|$)/i.test(url.pathname)));
  } catch {
    return false;
  }
}

function isFlowProjectUrl(value) {
  return flowProjectId(value) !== null;
}

function isFlowProjectHomeUrl(value) {
  if (!isFlowProjectUrl(value)) return false;
  try {
    return !/\/edit(?:\/|$)/i.test(new URL(value).pathname);
  } catch {
    return false;
  }
}

function sameFlowProject(left, right) {
  const leftId = flowProjectId(left);
  const rightId = flowProjectId(right);
  return Boolean(leftId && rightId && leftId === rightId);
}

function browserCandidates() {
  const custom = process.env.FLOW_CHROME_PATH ? [{ name: "chrome", path: process.env.FLOW_CHROME_PATH }] : [];
  if (process.platform === "darwin") {
    const apps = ["/Applications", path.join(os.homedir(), "Applications")];
    const bundles = [["chrome", "Google Chrome.app/Contents/MacOS/Google Chrome"], ["edge", "Microsoft Edge.app/Contents/MacOS/Microsoft Edge"],
      ["chromium", "Chromium.app/Contents/MacOS/Chromium"], ["brave", "Brave Browser.app/Contents/MacOS/Brave Browser"]];
    return [...custom, ...bundles.flatMap(([name, rel]) => apps.map((dir) => ({ name, path: path.join(dir, rel) })))];
  }
  if (process.platform !== "win32") {
    const dirs = (process.env.PATH || "").split(path.delimiter).concat("/usr/bin", "/usr/local/bin", "/snap/bin", "/opt/google/chrome");
    const bins = [["chrome", "google-chrome"], ["chrome", "google-chrome-stable"], ["chrome", "chrome"], ["edge", "microsoft-edge"],
      ["edge", "microsoft-edge-stable"], ["chromium", "chromium"], ["chromium", "chromium-browser"], ["brave", "brave-browser"]];
    return [...custom, ...bins.flatMap(([name, bin]) => [...new Set(dirs)].filter(Boolean).map((dir) => ({ name, path: path.join(dir, bin) })))];
  }
  return [
    ...custom,
    { name: "chrome", path: path.join(process.env.PROGRAMFILES || "", "Google\\Chrome\\Application\\chrome.exe") },
    { name: "chrome", path: path.join(process.env["PROGRAMFILES(X86)"] || "", "Google\\Chrome\\Application\\chrome.exe") },
    { name: "chrome", path: path.join(process.env.LOCALAPPDATA || "", "Google\\Chrome\\Application\\chrome.exe") },
    { name: "edge", path: path.join(process.env["PROGRAMFILES(X86)"] || "", "Microsoft\\Edge\\Application\\msedge.exe") },
    { name: "edge", path: path.join(process.env.PROGRAMFILES || "", "Microsoft\\Edge\\Application\\msedge.exe") },
    { name: "opera-gx", path: path.join(process.env.LOCALAPPDATA || "", "Programs\\Opera GX\\opera.exe") },
    { name: "opera", path: path.join(process.env.LOCALAPPDATA || "", "Programs\\Opera\\opera.exe") }
  ];
}

function findBrowser(preferred = process.env.FLOW_BROWSER || "chrome") {
  const candidates = browserCandidates();
  return candidates.find((candidate) => candidate.name === preferred && fs.existsSync(candidate.path))
    || candidates.find((candidate) => fs.existsSync(candidate.path))
    || null;
}

function normalizeJobs(raw) {
  if (Array.isArray(raw)) return raw;
  if (raw && Array.isArray(raw.jobs)) return raw.jobs;
  throw new Error("Queue JSON must be an array or an object with a jobs array.");
}

function readPrompt(job) {
  if (job.prompt) return String(job.prompt).trim();
  if (!job.prompt_file) throw new Error(`Job ${job.job_id || "(unknown)"} has no prompt or prompt_file.`);
  return fs.readFileSync(job.prompt_file, "utf8").trim();
}

module.exports = {
  ROOT,
  DEFAULT_CDP_PORT,
  DEFAULT_CDP_URL,
  DEFAULT_FLOW_URL,
  DEFAULT_DOWNLOAD_DIR,
  DEFAULT_REPORT_DIR,
  dataDir,
  parseArgs,
  ensureDir,
  readJson,
  writeJson,
  timestamp,
  flowProjectId,
  isFlowUrl,
  isFlowProjectUrl,
  isFlowProjectHomeUrl,
  sameFlowProject,
  browserCandidates,
  findBrowser,
  normalizeJobs,
  readPrompt
};
