#!/usr/bin/env node
"use strict";

const { parseArgs } = require("../src/common");
const { loadSession, listAgentSessions, getAgentSession } = require("../src/flow-http-contract");

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args["project-id"]) {
    throw new Error("Usage: flow-forge agent-status-http --project-id <uuid> [--session-id <uuid>]");
  }
  const session = loadSession(args.session);
  if (args["session-id"]) {
    const detail = await getAgentSession({ session, sessionId: args["session-id"] });
    console.log(JSON.stringify({
      session_id: detail.sessionInfo?.agentSessionId || args["session-id"],
      title: detail.sessionInfo?.sessionContext?.sessionTitle || null,
      updated_at: detail.sessionInfo?.sessionContext?.lastUpdatedTime || null,
      turns: (detail.turns || []).length,
      token_persisted: false
    }, null, 2));
    return;
  }
  const sessions = await listAgentSessions({ session, projectId: args["project-id"] });
  console.log(JSON.stringify({
    project_id: args["project-id"],
    count: sessions.length,
    sessions: sessions.map((item) => ({
      session_id: item.agentSessionId,
      title: item.sessionContext?.sessionTitle || null,
      updated_at: item.sessionContext?.lastUpdatedTime || null
    })),
    token_persisted: false
  }, null, 2));
}

main().catch((error) => {
  console.error(JSON.stringify({ ok: false, code: error.code || "UNEXPECTED", message: error.message }));
  process.exit(1);
});
