#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { chromium } = require("playwright-core");
const { DEFAULT_CDP_URL, parseArgs, readJson, writeJson, isFlowProjectHomeUrl, isFlowProjectUrl, isFlowUrl, sameFlowProject } = require("../src/common");
const { getCredits } = require("../src/flow-http-contract");
const { attachReferenceMedia, attachSavedFlowCharacter } = require("../src/flow-reference-attachments");
const { approveFaceGate, assertRecurringIdentityApproved } = require("../src/identity-package");
const { buildImagePrompt, buildVideoPrompt, videoBatches } = require("../src/agent-job-prompt");
const { assertMusicVideoFastLaneJob } = require("../src/music-video-fast-lane");
const { startNewAgentSession } = require("./start-new-agent-session");

const TERMINAL_OK = new Set(["success", "completed", "complete", "ready"]);
const ACCEPTED = new Set([...TERMINAL_OK, "queued", "pending"]);

function sha256(value) {
  return crypto.createHash("sha256").update(String(value)).digest("hex");
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function visible(locator) {
  return locator.isVisible().catch(() => false);
}

async function findFlowPage(browser, projectUrl) {
  const pages = browser.contexts().flatMap((context) => context.pages());
  let page = pages.slice().reverse().find((candidate) => isFlowProjectHomeUrl(candidate.url()))
    || pages.slice().reverse().find((candidate) => isFlowProjectUrl(candidate.url()));
  if (!page && projectUrl) {
    page = pages.find((candidate) => isFlowUrl(candidate.url())) || pages[0];
    if (!page) {
      const context = browser.contexts()[0] || await browser.newContext();
      page = await context.newPage();
    }
    await page.goto(projectUrl, { waitUntil: "domcontentloaded", timeout: 60000 });
  }
  if (!page) throw new Error("flow_project_not_open");
  if (projectUrl && !sameFlowProject(page.url(), projectUrl)) {
    await page.goto(projectUrl, { waitUntil: "domcontentloaded", timeout: 30000 });
  }
  return page;
}

async function promptBox(page) {
  for (const locator of [
    page.locator('[role="textbox"][contenteditable="true"]').last(),
    page.locator('div[contenteditable="true"]').last(),
    page.locator('textarea:not(.g-recaptcha-response)').last()
  ]) {
    if (await visible(locator)) return locator;
  }
  throw new Error("agent_prompt_box_not_found");
}

async function sendText(page, text) {
  const box = await promptBox(page);
  await box.fill(text);
  const current = box.locator("xpath=ancestor::*[contains(concat(' ', normalize-space(@class), ' '), ' base-prompt-box ')][1]");
  const composer = await current.count() ? current : box.locator("xpath=../..");
  const namedSend = composer.getByRole("button", { name: /Iniciar geração|Start generation/i }).last();
  const send = await visible(namedSend) ? namedSend : composer.locator("button").filter({ hasText: "arrow_forward" }).last();
  await send.waitFor({ state: "visible", timeout: 30000 });
  const deadline = Date.now() + 60000;
  while (await send.isDisabled().catch(() => true)) {
    if (Date.now() >= deadline) throw new Error("agent_send_button_disabled");
    await sleep(1000);
  }
  await send.click({ timeout: 10000, force: true });
}

async function readCreditBalance(page) {
  const { credits } = await getCredits(page);
  if (!Number.isFinite(credits)) throw new Error("credit_balance_rpc_unavailable");
  return credits;
}

async function enforceBalanceFloor({ page, floor, estimatedCost, ledger, stage, save }) {
  if (!Number.isFinite(floor)) return null;
  const balance = await readCreditBalance(page);
  ledger.credit_snapshots ||= [];
  ledger.credit_snapshots.push({ stage, checked_at: new Date().toISOString(), balance, floor, estimated_cost: estimatedCost });
  save();
  if (balance <= floor) throw new Error(`credit_floor_reached:balance=${balance}:floor=${floor}`);
  if (balance - estimatedCost < floor) {
    throw new Error(`credit_floor_would_be_crossed:balance=${balance}:estimated=${estimatedCost}:floor=${floor}`);
  }
  console.log(`[CREDIT] stage=${stage} balance=${balance} estimated=${estimatedCost} floor=${floor}`);
  return balance;
}

function extractCost(body) {
  const matches = [
    ...body.matchAll(/(?:custa|custar)\s+(\d+)\s+cr[eé]ditos/gi),
    ...body.matchAll(/(?:costs?|spend)\s+(\d+)\s+credits?/gi)
  ].sort((a, b) => a.index - b.index);
  return matches.length ? Number(matches.at(-1)[1]) : null;
}

function statusFor(body, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const lastAssetIndex = body.lastIndexOf(name);
  if (lastAssetIndex >= 0) {
    const tail = body.slice(lastAssetIndex, lastAssetIndex + 800);
    const labelled = tail.match(/(?:Status|Estado)\s*:\s*(success|completed|complete|ready|queued|pending|failed|falha|error)/i);
    if (labelled) return labelled[1].toLowerCase().replace("falha", "failed");
    if (/waiting in (?:the )?queue|has been .*scheduled|has been .*queued|successfully queued|now queued for production|scheduled .*queued|queued\s*\(active in system queue\)|aguardando na fila/i.test(tail)) return "queued";
  }
  const matches = [...body.matchAll(new RegExp(`${escaped}\\s*(?::|\\t|[—–-])\\s*(success|completed|complete|ready|queued|pending|failed|falha|error)`, "gi"))];
  const match = matches.at(-1);
  return match ? match[1].toLowerCase().replace("falha", "failed") : null;
}

function collectStatuses(body, names) {
  const statuses = Object.fromEntries(names.map((name) => [name, statusFor(body, name)]));
  if (names.length === 1 && !statuses[names[0]]) {
    const labelled = [...body.matchAll(/(?:Status|Estado)\s*:\s*(success|completed|complete|ready|queued|pending|failed|falha|error)/gi)].at(-1);
    if (labelled) statuses[names[0]] = labelled[1].toLowerCase().replace("falha", "failed");
    else if (/has been .*scheduled|has been .*queued|successfully queued|now queued for production|currently queued|waiting in (?:the )?queue|aguardando na fila/i.test(body.slice(-5000))) statuses[names[0]] = "queued";
  }
  return statuses;
}

async function assistantTranscript(page) {
  return (await page.locator("body").innerText().catch(() => "")).slice(-15000);
}

function reservedCredits(ledger, exceptStage = null) {
  return Object.entries(ledger.stages).reduce((total, [name, state]) => {
    if (name === exceptStage || !state.submitted_at) return total;
    return total + Number(state.approved_credits || state.estimated_credits || 0) + Number(state.retry_estimated_credits || 0);
  }, 0);
}

function approvalChoices(page) {
  return page.locator("div")
    .filter({ has: page.locator("i.google-symbols").filter({ hasText: /^check$/ }) })
    .filter({ hasText: /^check\s*(?:Aprovar|Approve)$/ });
}

async function approveIfRequested(page, body, maxCredits, stopAtBalance, ledger, stage, save) {
  if (ledger.stages[stage].approved_credits) return false;
  const approvals = approvalChoices(page);
  const baseline = Number(ledger.stages[stage].approval_button_count_before_submit || 0);
  const count = await approvals.count().catch(() => 0);
  if (count <= baseline) return false;
  const approve = approvals.nth(count - 1);
  if (!await visible(approve)) return false;
  const quotedCost = extractCost(body);
  if (quotedCost == null) throw new Error("credit_confirmation_without_visible_cost");
  const cost = Math.max(quotedCost, Number(ledger.stages[stage].estimated_credits || 0));
  if (reservedCredits(ledger, stage) + cost > maxCredits) {
    throw new Error(`credit_cap_exceeded:reserved=${reservedCredits(ledger, stage)}:cost=${cost}:cap=${maxCredits}`);
  }
  await enforceBalanceFloor({ page, floor: stopAtBalance, estimatedCost: cost, ledger, stage: `${stage}:approval`, save });
  await sleep(1000);
  await approve.click({ force: true, timeout: 10000 });
  const proofDeadline = Date.now() + 360000;
  let approvalConfirmed = false;
  while (Date.now() < proofDeadline) {
    await sleep(500);
    const openAgent = page.getByRole("button", { name: /Abrir|Open/i }).last();
    if (await visible(openAgent)) await openAgent.click({ force: true }).catch(() => {});
    const recent = await assistantTranscript(page, Number(ledger.stages[stage].assistant_message_count_before_submit || 0));
    const progressVisible = /\b(?:[1-9]\d?|100)%\b/.test(recent);
    const queuedOrScheduled = /has been .*scheduled|has been .*queued|scheduled .*queued|queued (?:for production|.*waiting)|now queued for production|currently queued|waiting (?:in (?:the )?queue|to process)|successfully initiated|Status:\s*queued|na fila|aguardando na fila/i.test(recent);
    if (progressVisible || queuedOrScheduled || !await visible(approve)) {
      approvalConfirmed = true;
      break;
    }
  }
  if (!approvalConfirmed) throw new Error(`credit_approval_not_confirmed:cost=${cost}:stage=${stage}`);
  ledger.stages[stage].approved_credits = cost;
  ledger.stages[stage].quoted_credits = quotedCost;
  ledger.stages[stage].approval_confirmed_at = new Date().toISOString();
  ledger.total_approved_credits = (ledger.total_approved_credits || 0) + cost;
  return true;
}

function failedNames(statuses) {
  return Object.entries(statuses).filter(([, status]) => status === "failed" || status === "error").map(([name]) => name);
}

function allAccepted(statuses) {
  return Object.values(statuses).every((status) => status && ACCEPTED.has(status));
}

function allComplete(statuses) {
  return Object.values(statuses).every((status) => status && TERMINAL_OK.has(status));
}

function assertNativeFlowCharacterReady(job) {
  if (job.speech !== true || job.recurring_identity !== true) return;
  const character = job.flow_character || {};
  if (!character.name || character.native_voice !== true || !character.evidence_file || !character.evidence_sha256) {
    throw new Error("recurring_speaking_character_requires_saved_flow_character_native_voice");
  }
  if (!fs.existsSync(character.evidence_file)) throw new Error("flow_character_evidence_missing");
  const currentHash = crypto.createHash("sha256").update(fs.readFileSync(character.evidence_file)).digest("hex");
  if (currentHash !== character.evidence_sha256) throw new Error("flow_character_evidence_changed");
}

async function monitorStage({ page, names, maxCredits, stopAtBalance, timeoutMs, ledger, stage, save }) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const transcriptStart = Number(ledger.stages[stage].assistant_message_count_before_submit || 0);
    const assistantRecent = await assistantTranscript(page, transcriptStart);
    if (await approveIfRequested(page, assistantRecent, maxCredits, stopAtBalance, ledger, stage, save)) {
      save();
      await sleep(1500);
      continue;
    }
    const confirmations = page.getByText(/Confirm and (?:proceed|start (?:.*generation stage|generation))|Confirmar e continuar|Proceed with (?:video )?generation|Yes, proceed(?: with .*generation(?:s)?)?|Prosseguir com a gera[cç][aã]o/i, { exact: true });
    const confirmationCount = await confirmations.count().catch(() => 0);
    const confirmationBaseline = Number(ledger.stages[stage].confirmation_button_count_before_submit || 0);
    const confirmAndProceed = confirmations.nth(Math.max(0, confirmationCount - 1));
    if (confirmationCount > confirmationBaseline && await visible(confirmAndProceed) && !ledger.stages[stage].confirm_and_proceed_clicked_at) {
      const confirmationTarget = await confirmAndProceed.evaluate((element) => element.tagName === "P").catch(() => false)
        ? confirmAndProceed.locator("xpath=../..")
        : confirmAndProceed;
      await confirmationTarget.click({ force: true, timeout: 10000 });
      ledger.stages[stage].confirm_and_proceed_clicked_at = new Date().toISOString();
      save();
      console.log(`[CONFIRM] stage=${stage} confirm_and_proceed_clicked=true`);
      await sleep(1500);
      continue;
    }
    const recent = assistantRecent.slice(-5000);
    const asksTextualGoAhead = /Shall I begin\b|Shall I proceed\b|Should (?:I|we) (?:begin|proceed|go ahead)\b|Would you like me to (?:begin|proceed|go ahead)\b|Ready to (?:start|proceed)\b|please confirm if [^.\n]{0,80}\bproceed\b|please (?:reply with ["“]?(?:confirm|go ahead)|confirm (?:if )?(?:I should|you(?: would|'d) like to) proceed|confirm to proceed)\b|require your confirmation to proceed\b|Posso come[cç]ar\b|Quer que eu (?:comece|inicie)\b|Deseja que eu prossiga\b/i.test(recent);
    if (asksTextualGoAhead && !ledger.stages[stage].approved_credits && !ledger.stages[stage].confirm_and_proceed_clicked_at && !ledger.stages[stage].text_confirmation_sent_at) {
      const quotedCost = extractCost(recent);
      if (quotedCost == null) throw new Error("text_confirmation_without_visible_cost");
      const cost = Math.max(quotedCost, Number(ledger.stages[stage].estimated_credits || 0));
      if (reservedCredits(ledger, stage) + cost > maxCredits) {
        throw new Error(`text_confirmation_credit_cap_exceeded:reserved=${reservedCredits(ledger, stage)}:cost=${cost}:cap=${maxCredits}`);
      }
      await enforceBalanceFloor({ page, floor: stopAtBalance, estimatedCost: cost, ledger, stage: `${stage}:text-confirmation`, save });
      await sendText(page, `Proceed now with the approved ${stage.toUpperCase()} STAGE for job ${ledger.run_id}. Execute exactly the requested assets serially. Retry only failed asset names and report every result.`);
      ledger.stages[stage].text_confirmation_sent_at = new Date().toISOString();
      ledger.stages[stage].approved_credits = cost;
      ledger.stages[stage].quoted_credits = quotedCost;
      ledger.stages[stage].approval_confirmed_at = ledger.stages[stage].text_confirmation_sent_at;
      ledger.total_approved_credits = (ledger.total_approved_credits || 0) + cost;
      save();
      console.log(`[CONFIRM] stage=${stage} textual_go_ahead_sent=true cost=${cost}`);
      await sleep(1500);
      continue;
    }
    const statuses = collectStatuses(assistantRecent, names);
    ledger.stages[stage].statuses = statuses;
    ledger.stages[stage].last_seen_at = new Date().toISOString();
    save();
    const failed = failedNames(statuses);
    if (failed.length) return { state: "failed", statuses, failed };
    if (allComplete(statuses)) return { state: "complete", statuses, failed: [] };
    if (allAccepted(statuses)) return { state: "queued", statuses, failed: [] };
    await sleep(2000);
  }
  return { state: "monitor_timeout", statuses: ledger.stages[stage].statuses || {}, failed: [] };
}

async function runStage({ page, job, ledger, stage, prompt, expected, args, save, deferQueuePolling = false }) {
  const state = ledger.stages[stage];
  const imageStage = stage.startsWith("images");
  const promptHash = sha256(prompt);
  if (state.prompt_sha256 && state.prompt_sha256 !== promptHash) throw new Error(`prompt_changed_after_submission:${stage}`);
  if (state.state === "complete") {
    console.log(`[SKIP] stage=${stage} state=${state.state}`);
    return state;
  }
  // Batched video submissions are reconciled from the project media inventory.
  // Do not block a resumed run re-monitoring an already accepted queued batch;
  // doing so prevents later, not-yet-submitted batches from ever being sent.
  if (deferQueuePolling && state.state === "queued" && state.submitted_at) {
    console.log(`[SKIP] stage=${stage} state=${state.state} submitted_at=${state.submitted_at}`);
    return state;
  }
  if (!state.submitted_at) {
    const perAsset = imageStage
      ? Number(job.estimated_image_credits_per_asset ?? 5)
      : Number(job.estimated_video_credits_per_asset || 15);
    const estimatedStageCost = expected.length * perAsset;
    const approvalCap = Number(args["approve-max-credits"]);
    const reserved = reservedCredits(ledger, stage);
    if (reserved + estimatedStageCost > approvalCap) {
      throw new Error(`preflight_credit_cap_exceeded:reserved=${reserved}:estimated=${estimatedStageCost}:cap=${approvalCap}`);
    }
    state.estimated_credits = estimatedStageCost;
    await enforceBalanceFloor({
      page,
      floor: args["skip-balance-check"] === "true" ? Number.NaN : Number(args["stop-at-balance"]),
      estimatedCost: estimatedStageCost,
      ledger,
      stage: `${stage}:preflight`,
      save
    });
    const hasImageStage = job.expected_assets.some((asset) => asset.type === "image");
    const shouldAttachIdentity = ["attach_once_for_identity", "attach_once_for_stage"].includes(job.reference_media_policy)
      && (imageStage || (stage.startsWith("videos") && !hasImageStage));
    if (shouldAttachIdentity) {
      const receipt = await attachReferenceMedia({
        page,
        files: job.reference_media || [],
        runId: `${job.run_id}-IDENTITY`,
        proofDir: path.join(path.dirname(path.resolve(args.job)), "reference-proof")
      });
      if (!receipt.verified) throw new Error("identity_reference_upload_not_verified");
      state.identity_media_attached = true;
      state.identity_reference_receipt = receipt;
    }
    if (job.reference_media_policy === "saved_flow_character_only") {
      const receipt = await attachSavedFlowCharacter({
        page,
        name: job.flow_character.name,
        runId: `${job.run_id}-${stage}-CHARACTER`,
        proofDir: path.join(path.dirname(path.resolve(args.job)), "character-proof", stage)
      });
      if (!receipt.verified) throw new Error("flow_character_attachment_not_verified");
      state.flow_character_attached = true;
      state.flow_character_receipt = receipt;
    }
    state.assistant_message_count_before_submit = await page.locator("section.layout-g-2").count().catch(() => 0);
    state.approval_button_count_before_submit = await approvalChoices(page).count().catch(() => 0);
    state.confirmation_button_count_before_submit = await page.getByText(/Confirm and (?:proceed|start .*generation stage)|Confirmar e continuar|Proceed with (?:video )?generation|Yes, proceed(?: with .*generation(?:s)?)?|Prosseguir com a gera[cç][aã]o/i, { exact: true }).count().catch(() => 0);
    await sendText(page, prompt);
    state.prompt_sha256 = promptHash;
    state.submitted_at = new Date().toISOString();
    state.state = "submitted";
    save();
    console.log(`[SENT] stage=${stage} expected=${expected.length}`);
  } else {
    console.log(`[RESUME] stage=${stage} submitted_at=${state.submitted_at}`);
  }

  let result = await monitorStage({
    page,
    names: expected,
    maxCredits: Number(args["approve-max-credits"]),
    stopAtBalance: args["skip-balance-check"] === "true" ? Number.NaN : Number(args["stop-at-balance"]),
    timeoutMs: Number(args["timeout-seconds"] || 900) * 1000,
    ledger,
    stage,
    save
  });
  state.state = result.state;
  state.statuses = result.statuses;
  save();

  const maxRetries = Number(job.max_agent_recovery_rounds || 2);
  while (result.failed.length && state.retry_count < maxRetries) {
    state.retry_count += 1;
    const retryPerAsset = imageStage
      ? Number(job.estimated_image_credits_per_asset ?? 5)
      : Number(job.estimated_video_credits_per_asset || 15);
    const retryEstimate = result.failed.length * retryPerAsset;
    if (reservedCredits(ledger) + retryEstimate > Number(args["approve-max-credits"])) {
      throw new Error(`retry_credit_cap_exceeded:reserved=${reservedCredits(ledger)}:estimated=${retryEstimate}:cap=${args["approve-max-credits"]}`);
    }
    state.retry_estimated_credits = Number(state.retry_estimated_credits || 0) + retryEstimate;
    await enforceBalanceFloor({
      page,
      floor: args["skip-balance-check"] === "true" ? Number.NaN : Number(args["stop-at-balance"]),
      estimatedCost: retryEstimate,
      ledger,
      stage: `${stage}:retry-${state.retry_count}:preflight`,
      save
    });
    const retryPrompt = `Continue Flow job ${job.run_id}, stage ${stage}. Retry only these failed assets: ${result.failed.join(", ")}. Do not regenerate successful or queued assets. Follow their original copy, visual direction and timeline exactly. Report each retried asset name with status.`;
    await sendText(page, retryPrompt);
    state.last_retry_at = new Date().toISOString();
    save();
    result = await monitorStage({
      page,
      names: result.failed,
      maxCredits: Number(args["approve-max-credits"]),
      stopAtBalance: args["skip-balance-check"] === "true" ? Number.NaN : Number(args["stop-at-balance"]),
      timeoutMs: Number(args["timeout-seconds"] || 900) * 1000,
      ledger,
      stage,
      save
    });
    Object.assign(state.statuses, result.statuses);
    state.state = failedNames(state.statuses).length ? result.state : (allComplete(state.statuses) ? "complete" : "queued");
    save();
  }
  const queuePollSeconds = Number(args["queue-poll-seconds"] || 30);
  const maxQueueChecks = Number(args["max-queue-checks"] || 30);
  while (!deferQueuePolling && state.state === "queued" && (state.status_check_count || 0) < maxQueueChecks) {
    await sleep(queuePollSeconds * 1000);
    state.status_check_count = (state.status_check_count || 0) + 1;
    const unresolved = Object.entries(state.statuses)
      .filter(([, status]) => !TERMINAL_OK.has(status))
      .map(([name]) => name);
    if (!unresolved.length) {
      state.state = "complete";
      break;
    }
    await sendText(page, `Status check only for Flow job ${job.run_id}, stage ${stage}. Inspect the project library and report the CURRENT status of each asset below as completed, queued, or failed. Do not generate or regenerate anything and do not spend credits. Assets: ${unresolved.join(", ")}.`);
    state.last_status_check_at = new Date().toISOString();
    save();
    result = await monitorStage({
      page,
      names: unresolved,
      maxCredits: Number(args["approve-max-credits"]),
      stopAtBalance: args["skip-balance-check"] === "true" ? Number.NaN : Number(args["stop-at-balance"]),
      timeoutMs: Math.min(Number(args["timeout-seconds"] || 900), 180) * 1000,
      ledger,
      stage,
      save
    });
    Object.assign(state.statuses, result.statuses);
    const failed = failedNames(state.statuses);
    state.state = failed.length ? "failed" : (allComplete(state.statuses) ? "complete" : "queued");
    save();
    console.log(`[QUEUE] stage=${stage} check=${state.status_check_count} state=${state.state}`);
    if (state.state === "failed") break;
  }
  return state;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.job) {
    console.log("Usage: flow-forge agent-run --job agent-job.json --execute --approve-max-credits 400 (--stop-at-balance 8500 | --skip-balance-check) [--face-gate-evidence review.png --confirm-face-gate true] [--timeout-seconds 900]");
    process.exit(1);
  }
  const jobPath = path.resolve(args.job);
  const job = readJson(jobPath);
  const imageExpected = job.expected_assets.filter((asset) => asset.type === "image").map((asset) => asset.name);
  const videoExpected = job.expected_assets.filter((asset) => asset.type === "video").map((asset) => asset.name);
  if (!args.execute) {
    const estimatedCredits = imageExpected.length * Number(job.estimated_image_credits_per_asset ?? 5)
      + videoExpected.length * Number(job.estimated_video_credits_per_asset || 15);
    console.log(`[DRY] run_id=${job.run_id} scenes=${job.scenes.length} images=${imageExpected.length} videos=${videoExpected.length}`);
    console.log(`[DRY] estimated_credits=${estimatedCredits} verify_live_quote_before_approval=true`);
    console.log(`[DRY] duration=${job.duration_seconds || 6}s multishot=${job.multishot !== false} shots=${job.shots_per_video || 3}`);
    if (videoExpected.length) console.log(`[DRY] video_batches=${videoBatches(job, args["video-batch-size"]).length} max_assets_per_batch=4`);
    if (job.ready_to_send === false) console.log(`[BLOCKED] ${job.send_blocked_reason || "job_not_ready_to_send"}`);
    console.log("[SAFE] Nothing sent. Add --execute --approve-max-credits N after reviewing the prompts.");
    return;
  }
  if (job.ready_to_send === false) throw new Error(`job_not_ready_to_send:${job.send_blocked_reason || "unspecified"}`);
  assertMusicVideoFastLaneJob(job);
  assertRecurringIdentityApproved(job, jobPath);
  assertNativeFlowCharacterReady(job);
  const maxCredits = Number(args["approve-max-credits"]);
  if (!Number.isFinite(maxCredits) || maxCredits <= 0) throw new Error("missing_or_invalid_approve_max_credits");
  const skipBalanceCheck = args["skip-balance-check"] === "true";
  const stopAtBalance = Number(args["stop-at-balance"]);
  if (!skipBalanceCheck && (!Number.isFinite(stopAtBalance) || stopAtBalance < 0)) throw new Error("missing_or_invalid_stop_at_balance");
  if (skipBalanceCheck) console.log("[CREDIT] balance check explicitly skipped; approval cap remains active");

  const ledgerPath = path.resolve(args.ledger || path.join(path.dirname(jobPath), "agent-run-ledger.json"));
  const ledger = fs.existsSync(ledgerPath) ? readJson(ledgerPath) : {
    kind: "flow-agent-run-ledger",
    version: 1,
    run_id: job.run_id,
    job_sha256: sha256(fs.readFileSync(jobPath)),
    created_at: new Date().toISOString(),
    total_approved_credits: 0,
    stages: {
      images: { state: "pending", retry_count: 0, statuses: {} },
      videos: { state: "pending", retry_count: 0, statuses: {} }
    }
  };
  if (ledger.run_id !== job.run_id) throw new Error("ledger_run_id_mismatch");
  const save = () => writeJson(ledgerPath, { ...ledger, updated_at: new Date().toISOString() });

  const browser = await chromium.connectOverCDP(args.cdp || DEFAULT_CDP_URL, {
    timeout: Number(args["cdp-timeout-ms"] || 90000)
  });
  const page = await findFlowPage(browser, job.project_url || args["project-url"]);
  const hasSubmittedStage = Object.values(ledger.stages).some((stage) => stage.submitted_at);
  if (!hasSubmittedStage && args["reuse-agent-session"] !== "true") {
    const session = await startNewAgentSession(page);
    ledger.agent_session = { ...session, started_at: new Date().toISOString() };
    save();
    console.log(`[SESSION] fresh=true url=${session.url}`);
  } else {
    console.log(`[SESSION] fresh=false reason=${hasSubmittedStage ? "resume" : "explicit_reuse"}`);
  }

  if (imageExpected.length) {
    const batches = videoBatches(job, args["image-batch-size"] || job.video_batch_size);
    const batchStates = [];
    for (const [index, scenes] of batches.entries()) {
      if (index > 0) {
        const session = await startNewAgentSession(page);
        ledger.agent_sessions ||= [];
        ledger.agent_sessions.push({ ...session, stage: `images_batch_${String(index + 1).padStart(2, "0")}`, started_at: new Date().toISOString() });
        save();
        console.log(`[SESSION] fresh=true stage=images_batch_${String(index + 1).padStart(2, "0")} url=${session.url}`);
      }
      const stage = batches.length === 1 ? "images" : `images_batch_${String(index + 1).padStart(2, "0")}`;
      ledger.stages[stage] ||= { state: "pending", retry_count: 0, statuses: {} };
      const sceneIds = new Set(scenes.map((scene) => scene.id));
      const expected = job.expected_assets
        .filter((asset) => asset.type === "image" && sceneIds.has(asset.scene_id))
        .map((asset) => asset.name);
      const state = await runStage({ page, job, ledger, stage, prompt: buildImagePrompt(job, scenes), expected, args, save });
      batchStates.push(state);
      if (!TERMINAL_OK.has(state.state) && state.state !== "complete") break;
    }
    const statuses = Object.assign({}, ...batchStates.map((state) => state.statuses || {}));
    const allBatchesComplete = batchStates.length === batches.length && batchStates.every((state) => TERMINAL_OK.has(state.state) || state.state === "complete");
    ledger.stages.images = {
      ...ledger.stages.images,
      state: allBatchesComplete ? "complete" : (batchStates.at(-1)?.state || "pending"),
      statuses,
      batches: batches.length,
      last_seen_at: batchStates.at(-1)?.last_seen_at || new Date().toISOString()
    };
    save();
    if (!allBatchesComplete) {
      console.log(`[PAUSE] image_stage=${ledger.stages.images.state}. Re-run the same command to resume without resubmitting.`);
      await browser.close();
      process.exitCode = 2;
      return;
    }
  } else {
    ledger.stages.images.state = "skipped";
    save();
    console.log("[SKIP] stage=images expected=0");
  }
  if (!videoExpected.length) {
    ledger.state = "complete";
    save();
    console.log(`[DONE] run_id=${job.run_id} state=complete mode=image_only approved_credits=${ledger.total_approved_credits}`);
    console.log(`[LEDGER] ${ledgerPath}`);
    await browser.close();
    process.exit(0);
  }
  if (job.recurring_identity === true && imageExpected.length) {
    if (ledger.face_gate?.status !== "APPROVED" &&
        (!args["face-gate-evidence"] || args["confirm-face-gate"] !== "true")) {
      ledger.face_gate = { status: "REQUIRED", requested_at: new Date().toISOString() };
      save();
      console.log("[PAUSE] FACE_GATE required. Review the completed stills, save visual evidence, then rerun with --face-gate-evidence ARQUIVO --confirm-face-gate true.");
      await browser.close();
      process.exitCode = 3;
      return;
    }
    ledger.face_gate = approveFaceGate({
      evidenceFile: args["face-gate-evidence"] ? path.resolve(args["face-gate-evidence"]) : null,
      confirmed: args["confirm-face-gate"] === "true",
      imageCompletedAt: ledger.stages.images.last_seen_at,
      previous: ledger.face_gate
    });
    save();
    console.log(`[GATE] FACE_GATE=${ledger.face_gate.status}`);
  }
  const legacyVideoSubmission = Boolean(ledger.stages.videos.submitted_at);
  const batches = legacyVideoSubmission ? [job.scenes] : videoBatches(job, args["video-batch-size"]);
  const batchStates = [];
  for (const [index, scenes] of batches.entries()) {
    const stage = batches.length === 1 ? "videos" : `videos_batch_${String(index + 1).padStart(2, "0")}`;
    ledger.stages[stage] ||= { state: "pending", retry_count: 0, statuses: {} };
    const sceneIds = new Set(scenes.map((scene) => scene.id));
    const expected = job.expected_assets
      .filter((asset) => asset.type === "video" && sceneIds.has(asset.scene_id))
      .map((asset) => asset.name);
    const state = await runStage({
      page,
      job,
      ledger,
      stage,
      prompt: buildVideoPrompt(job, scenes),
      expected,
      args,
      save,
      deferQueuePolling: batches.length > 1
    });
    batchStates.push(state);
    if (!TERMINAL_OK.has(state.state) && state.state !== "complete" && state.state !== "queued") break;
  }
  const statuses = Object.assign({}, ...batchStates.map((state) => state.statuses || {}));
  const failed = failedNames(statuses);
  const allBatchesAccepted = batchStates.length === batches.length && batchStates.every((state) => state.state === "complete" || state.state === "queued");
  ledger.stages.videos = {
    ...ledger.stages.videos,
    state: failed.length ? "failed" : (allComplete(statuses) ? "complete" : (allBatchesAccepted ? "queued" : "monitor_timeout")),
    statuses,
    batches: batches.length
  };
  ledger.state = ledger.stages.videos.state;
  save();
  console.log(`[DONE] run_id=${job.run_id} state=${ledger.state} approved_credits=${ledger.total_approved_credits}`);
  console.log(`[LEDGER] ${ledgerPath}`);
  await browser.close();
  if (ledger.state !== "complete") process.exitCode = 2;
  else process.exit(0);
}

main().catch((error) => {
  console.error(`[FAIL] ${error.stack || error.message}`);
  process.exit(1);
});
