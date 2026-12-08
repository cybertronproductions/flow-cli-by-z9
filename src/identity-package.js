"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { readJson } = require("./common");

const EXTERNAL_SHEET_ORIGINS = new Set([
  "codex_chatgpt_native_image",
  "codex_chatgpt_outside_flow",
  "prepared_and_approved_outside_flow"
]);

function sha256File(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

function resolveFrom(base, value) {
  if (!value) return null;
  return path.isAbsolute(value) ? value : path.resolve(base, value);
}

function validateRecurringIdentityReferences(references, origin) {
  if (references.length !== 2) {
    throw new Error("consistent_avatar_requires_exactly_two_references:selfie_then_character_sheet");
  }
  for (const file of references) {
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
      throw new Error(`identity_reference_not_found:${file}`);
    }
  }
  const hashes = references.map(sha256File);
  if (hashes[0] === hashes[1]) throw new Error("identity_references_are_duplicate_files");
  if (!EXTERNAL_SHEET_ORIGINS.has(String(origin || ""))) {
    throw new Error("character_sheet_origin_must_be_codex_chatgpt_outside_flow");
  }
  return hashes;
}

function prepareIdentityPackage({ references, origin, approval, gateFile, baseDir }) {
  const hashes = validateRecurringIdentityReferences(references, origin);
  const prepared = {
    required: true,
    status: "PENDING_APPROVAL",
    origin,
    references: references.map((file, index) => ({
      order: index + 1,
      role: index === 0 ? "master_selfie" : "character_sheet",
      file,
      sha256: hashes[index]
    })),
    gate_file: resolveFrom(baseDir, gateFile)
  };

  if (approval?.approved === true) {
    const evidence = resolveFrom(baseDir, approval.evidence_file);
    if (!evidence || !fs.existsSync(evidence) || !fs.statSync(evidence).isFile()) {
      throw new Error(`identity_approval_evidence_not_found:${evidence || "missing"}`);
    }
    prepared.status = "APPROVED";
    prepared.approval = {
      operator_confirmation: true,
      evidence_file: evidence,
      evidence_sha256: sha256File(evidence)
    };
  }
  return prepared;
}

function assertEvidenceUnchanged(approval) {
  if (!approval?.evidence_file || !approval?.evidence_sha256) {
    throw new Error("identity_approval_evidence_required");
  }
  if (!fs.existsSync(approval.evidence_file)) {
    throw new Error(`identity_approval_evidence_not_found:${approval.evidence_file}`);
  }
  if (sha256File(approval.evidence_file) !== approval.evidence_sha256) {
    throw new Error("identity_approval_evidence_changed");
  }
}

function approveFaceGate({ evidenceFile, confirmed, imageCompletedAt, previous }) {
  if (previous?.status === "APPROVED") {
    assertEvidenceUnchanged(previous);
    return previous;
  }
  if (confirmed !== true || !evidenceFile) {
    throw new Error("face_gate_evidence_required_before_video_stage");
  }
  if (!fs.existsSync(evidenceFile) || !fs.statSync(evidenceFile).isFile()) {
    throw new Error(`face_gate_evidence_not_found:${evidenceFile}`);
  }
  const completedAt = Date.parse(imageCompletedAt || "");
  if (Number.isFinite(completedAt) && fs.statSync(evidenceFile).mtimeMs + 2000 < completedAt) {
    throw new Error("face_gate_evidence_predates_completed_stills");
  }
  return {
    status: "APPROVED",
    approved_at: new Date().toISOString(),
    operator_confirmation: true,
    evidence_file: evidenceFile,
    evidence_sha256: sha256File(evidenceFile)
  };
}

function assertGateMatchesIdentity(gate, identityPackage) {
  if (gate.gates?.identity_visual_review !== "APPROVED") {
    throw new Error("consistent_avatar_identity_not_approved");
  }
  const gateHashes = (gate.identity || []).slice(0, 2).map((item) => item.sha256);
  const expected = identityPackage.references.map((item) => item.sha256);
  if (gateHashes.length !== 2 || gateHashes.some((hash, index) => hash !== expected[index])) {
    throw new Error("identity_gate_references_do_not_match_job");
  }
  const approval = [...(gate.approval_log || [])].reverse().find((item) => item.gate === "identity");
  if (!approval?.operator_confirmation) throw new Error("identity_operator_confirmation_missing");
  assertEvidenceUnchanged(approval);
}

function assertRecurringIdentityApproved(job, jobPath) {
  if (job.recurring_identity !== true) return;
  const identityPackage = job.identity_package;
  if (!identityPackage?.required || identityPackage.references?.length !== 2) {
    throw new Error("consistent_avatar_identity_package_missing");
  }
  validateRecurringIdentityReferences(
    identityPackage.references.map((item) => item.file),
    identityPackage.origin
  );

  if (identityPackage.status === "APPROVED") {
    assertEvidenceUnchanged(identityPackage.approval);
    return;
  }
  const gateFile = resolveFrom(path.dirname(jobPath), identityPackage.gate_file);
  if (!gateFile || !fs.existsSync(gateFile)) {
    throw new Error("consistent_avatar_identity_approval_required_before_flow");
  }
  assertGateMatchesIdentity(readJson(gateFile), identityPackage);
}

module.exports = {
  sha256File,
  approveFaceGate,
  prepareIdentityPackage,
  assertRecurringIdentityApproved,
  validateRecurringIdentityReferences
};
