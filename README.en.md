<div align="center">

<img src="assets/cover.jpg" alt="Flow CLI by Z9" width="100%">

# Flow CLI by Z9

**Drive Google Flow from your terminal and your AI agent.**
Images, UGC avatars, animations, B-roll and full DTC creatives on your own account, with credit caps, QA and a persistent queue.

[![CI](https://github.com/cybertronproductions/flow-cli-by-z9/actions/workflows/ci.yml/badge.svg)](https://github.com/cybertronproductions/flow-cli-by-z9/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/cybertronproductions/flow-cli-by-z9?label=release&color=8F1D3F)](https://github.com/cybertronproductions/flow-cli-by-z9/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-c0c0c0)](LICENSE)
[![Node.js 22+](https://img.shields.io/badge/node-%E2%89%A522-339933?logo=node.js&logoColor=white)](https://nodejs.org)

[Português](README.md) · [Commands](docs/comandos.md) · [How it works](docs/como-funciona.md) · [Troubleshooting](docs/solucao-de-problemas.md)

</div>

---

> The CLI output, the agent skill and the detailed docs are in Brazilian
> Portuguese. Command names and flags are the same in any language.

## What it does

- **Batch generation in direct mode** (Flow's Agent off): Nano Banana images and
  Veo/Omni videos with start/end frames per scene. Originals are downloaded
  byte-exact, with a `manifest.json` per batch.
- **Hard credit cap.** Paid generation requires `--max-credits`. The CLI reads
  the cost Flow shows on screen before clicking and stops if the batch would
  exceed the cap. Ambiguous video submissions are never retried (no double
  charge).
- **Persistent queue** (`fila`) for large batches, plus a cheap supervisor
  sub-agent for Claude Code.
- **Continuity QA** (`continuity-qa`) checks that each video landed on its
  keyframes (SSIM) and regenerates only the misses.
- **Agent skill** that routes any request to the smallest sufficient workflow
  and enforces identity gates (character sheet before Flow, face gate before
  animation, technical and visual QA before "done").

## Requirements

Node.js 22+, Git, Google Chrome (or Edge, Chromium, Brave), a Google account
with Google Flow access, and a desktop session for the first sign-in. Keep the
Flow UI in Portuguese (pt-BR): the dedicated Chrome is launched with
`--lang=pt-BR` and the CLI reads on-screen labels in that language.

## Install

```bash
npm i -g github:cybertronproductions/flow-cli-by-z9#v2.2.0
flow-z9 setup     # installs the skill for Codex/agents and the Claude Code plugin, runs doctor
flow-z9 login     # once: sign in to Google in the dedicated Chrome window
flow-z9 ready     # account and credits, no credit spent
```

No terminal? Download the ZIP from
[Releases](https://github.com/cybertronproductions/flow-cli-by-z9/releases/latest)
and run `INSTALAR.cmd` (Windows) or `bash instalar.sh` (macOS/Linux).

## Use it with your agent

- **Claude Code:** `/flow-z9:ready`, then ask in plain language. Large batches:
  `/flow-z9:fila batch.txt`.
- **Codex:** "Use the flow-cli-by-z9 skill. First identify what I need and pick
  the smallest sufficient workflow."
- **Any other agent** (Gemini CLI, Cursor, …): point it at `AGENTS.md` in the
  installed package (`npm root -g` → `flow-cli-by-z9`). Agents that read skills
  from `~/.agents/skills` pick it up automatically.

## Honest limits

Generation goes through the Flow web UI, because Google requires an interactive
reCAPTCHA minted by the page itself. The CLI drives your own Chrome over CDP and
never tries to bypass sign-in, captcha, plan or credits. When Google changes the
UI, the CLI fails closed (no credits spent) and the error lists what it saw on
screen. Please open an issue with that text.

## Privacy

No server, no telemetry, no token on disk. The session lives only in the
dedicated Chrome profile under `~/.flow-z9`. Never share that folder.

## License

[MIT](LICENSE) © Cyborg Z9. Independent project, not affiliated with Google.
"Google Flow" is a trademark of Google LLC.
