#!/usr/bin/env node
"use strict";

const path = require("node:path");
const { spawnSync } = require("node:child_process");

const ROOT = path.resolve(__dirname, "..");
const PACKAGE_VERSION = require(path.join(ROOT, "package.json")).version;
const ALIASES = { "--help": "help", "-h": "help", "--version": "version", "-v": "version" };

const COMMANDS = {
  help: {
    description: "Show available commands",
    run: () => help()
  },
  version: {
    description: "Show installed version (also --version, -v)",
    run: () => { console.log(`flow-z9 ${PACKAGE_VERSION}`); return 0; }
  },
  setup: {
    description: "Install the skill for Codex and the Claude Code plugin, then run doctor (--remove undoes it)",
    run: (args) => nodeScript("scripts/setup.js", args)
  },
  update: {
    description: "Install the newest release tag from GitHub, then setup again (--tag vX.Y.Z to pin)",
    run: (args) => nodeScript("scripts/setup.js", ["--update", ...args])
  },
  doctor: {
    description: "Check Node, Chrome/Chromium, Playwright, CDP, and runtime folders",
    run: (args) => nodeScript("scripts/doctor.js", args)
  },
  "creative-prepare": {
    description: "Prepare the complete DTC flow: copy lock, identity gate, 2 storyboards, avatar scenes and product B-rolls",
    run: (args) => nodeScript("scripts/prepare-creative.js", args)
  },
  "animation-prepare": {
    description: "Prepare one existing image for direct animation without forcing character sheet or storyboard",
    run: (args) => nodeScript("scripts/prepare-animation-job.js", args)
  },
  "creative-status": {
    description: "Show copy, identity, storyboard and production gates for one creative",
    run: (args) => nodeScript("scripts/creative-gate.js", ["--action", "status", ...args])
  },
  "creative-approve": {
    description: "Approve identity or storyboard with a hashed evidence file",
    run: (args) => nodeScript("scripts/creative-gate.js", ["--action", "approve", ...args])
  },
  "creative-run": {
    description: "Run storyboards, avatar or B-roll stage while enforcing prior gates and credit limits",
    run: (args) => nodeScript("scripts/creative-run.js", args)
  },
  "browser-open": {
    description: "Open the dedicated Chrome profile for Google Flow",
    run: (args) => nodeScript("scripts/launch-browser.js", args)
  },
  "headless-start": {
    description: "Start the authenticated Flow browser engine without a visible window",
    run: (args) => nodeScript("scripts/launch-browser.js", ["--headless", ...args])
  },
  login: {
    description: "Alias for browser-open",
    run: (args) => nodeScript("scripts/launch-browser.js", args)
  },
  ready: {
    description: "Open/warm the dedicated Flow Chrome and print live account/credit status",
    run: () => sequence([
      ["scripts/launch-browser.js", ["--wait-for-flow", "true"]],
      ["scripts/http-auth-status.js", []]
    ])
  },
  "auth-status": {
    description: "Account and credits via Flow RPC inside the dedicated Chrome (no credit spent)",
    run: (args) => nodeScript("scripts/http-auth-status.js", args)
  },
  projects: {
    description: "List Flow projects via RPC (--limit N)",
    run: (args) => nodeScript("scripts/flow-ls.js", args)
  },
  "media-list": {
    description: "List a project's images/videos with prompt and size via RPC (--project-id UUID)",
    run: (args) => nodeScript("scripts/flow-ls.js", args)
  },
  upload: {
    description: "Upload a local image to a project via the UI and print its media_id (--file X --project-id UUID)",
    run: (args) => nodeScript("scripts/upload.js", args)
  },
  fila: {
    description: "Permanent queue: fila add <file> | run [--sempre] | status [--esperar 60] | resgatar (drop .txt in ~/.flow-fila/entrada)",
    run: (args) => nodeScript("scripts/fila.js", args)
  },
  "continuity-qa": {
    description: "Check that each Frames video landed on its keyframes (SSIM); --redo regenerates only the bad ones and builds best/",
    run: (args) => nodeScript("scripts/continuity-qa.js", args)
  },
  "image-direct": {
    description: "Generate in direct mode (Agent off): Nano Banana 2.1 image or --kind video with --max-credits, then download originals",
    run: (args) => nodeScript("scripts/image-direct.js", args)
  },
  "reference-upload-http": {
    description: "Disabled since flow.google.com (references upload through the UI in agent-run)",
    run: (args) => nodeScript("scripts/http-upload-reference.js", args)
  },
  "agent-status-http": {
    description: "List Flow Agent sessions or inspect turn count via read-only RPC",
    run: (args) => nodeScript("scripts/http-agent-status.js", args)
  },
  "agent-prepare": {
    description: "Build one complete Flow Agent production job from copy or scenes",
    run: (args) => nodeScript("scripts/prepare-agent-job.js", args)
  },
  "agent-send": {
    description: "Ping the Flow Agent safely or send an approved complete production job",
    run: (args) => nodeScript("scripts/agent-send.js", args)
  },
  "reference-inspect": {
    description: "Inspect the actual reference thumbnails attached to a Flow Agent message",
    run: (args) => nodeScript("scripts/inspect-reference-message.js", args)
  },
  "reference-audit": {
    description: "Upload references without sending, verify Flow receipts, and save a visual proof",
    run: (args) => nodeScript("scripts/audit-reference-upload.js", args)
  },
  "agent-run": {
    description: "Run a copy-first two-stage Agent job with credit cap, ledger, and selective retry",
    run: (args) => nodeScript("scripts/agent-run.js", args)
  },
  "agent-reconcile": {
    description: "Compare expected assets with observed assets and build recovery work",
    run: (args) => nodeScript("scripts/reconcile-agent-job.js", args)
  },
  "broll-agent-prepare": {
    description: "Build one copy-anchored Flow Agent B-roll production job without spending credits",
    run: (args) => nodeScript("scripts/prepare-broll-agent-job.js", args)
  },
  "pipeline-prepare": {
    description: "Prepare image and sequential UGC queues from one avatar manifest",
    run: (args) => nodeScript("scripts/prepare-avatar-pipeline.js", args)
  },
  "pipeline-validate": {
    description: "Validate an avatar pipeline offline without spending credits",
    run: (args) => nodeScript("scripts/validate-avatar-pipeline.js", args)
  },
  "retry-failed": {
    description: "Return only retryable failed jobs to pending state",
    run: (args) => nodeScript("scripts/retry-failed.js", args)
  },
  "videos-download": {
    description: "List project videos via RPC (--discover-cdp true --project-id UUID) and download byte-exact originals",
    run: (args) => nodeScript("scripts/download-project-videos.js", args)
  },
  "media-download": {
    description: "Same as videos-download; --type image for images, --exclude-inventory for only-new media",
    run: (args) => nodeScript("scripts/download-project-videos.js", args)
  },
  "broll-align": {
    description: "Align downloaded B-rolls to exact spoken copy using Whisper word timestamps",
    run: (args) => nodeScript("scripts/align-brolls.js", args)
  },
  "broll-render": {
    description: "Render a non-destructive B-roll overlay preview from an edit plan",
    run: (args) => nodeScript("scripts/render-broll-preview.js", args)
  }
};

function nodeScript(relativeScript, args = []) {
  return run(process.execPath, [path.join(ROOT, relativeScript), ...args]);
}

function sequence(steps) {
  for (const [script, args] of steps) {
    const status = nodeScript(script, args);
    if (status !== 0) return status;
  }
  return 0;
}

function run(cmd, args) {
  // cwd = pasta do usuario: caminhos relativos (--out, --manifest) valem de onde ele rodou o flow-z9.
  const result = spawnSync(cmd, args, {
    stdio: "inherit",
    shell: false,
    windowsHide: true
  });
  return result.status == null ? 1 : result.status;
}

function help() {
  console.log(`FLOW CLI BY Z9 ${PACKAGE_VERSION}`);
  console.log("");
  console.log("Usage:");
  console.log("  flow-z9 <command> [args]");
  console.log("");
  for (const [name, command] of Object.entries(COMMANDS)) {
    console.log(`  ${name.padEnd(22)} ${command.description}`);
  }
  console.log("");
  console.log("First run:");
  console.log("  flow-z9 setup");
  console.log("  flow-z9 login      (once, with a window, to sign in to Google)");
  console.log("  flow-z9 ready");
  console.log("");
  return 0;
}

const [commandName = "help", ...args] = process.argv.slice(2);
const command = COMMANDS[ALIASES[commandName] || commandName];

if (!command) {
  console.error(`Unknown command: ${commandName}`);
  help();
  process.exit(1);
}

process.exit(command.run(args));
