# AI usage

HARBR is built by Claude Code (Anthropic, model Claude Opus 5.5) acting as sole engineer, directed by Maris (Stella112).

## How AI was used
- **Maris** wrote the build brief (scope, rules, worked example, demo scenarios), holds all real keys, funds demo wallets, approves each phase plan, records the demo and submits.
- **Claude Code** writes the code, tests, docs and scripts, runs them, and logs every step in BUILD_LOG.md.

## Guardrails
- Phase-0 verification spikes before any product code. Unverified facts are logged in OPEN_QUESTIONS.md, not guessed.
- Plan mode before each phase, approved by Maris.
- Keys are never shown to the model's output or committed; only placeholders are in `.env.example`.

## Log by phase
- 2026-11-30 · P0: CLAUDE.md, repo skeleton, pre-flight checks of npm packages and testnet endpoints.
- 2026-11-30 · P0 spikes S1–S10: Claude read the QoreSeal / SDK type definitions and the docs (through a web-fetch subagent), wrote and ran each spike, and logged every output and tx hash. Maris funded RELAYER from the faucet and chose the fUSD 1:1000 scale.
- 2026-11-30 · P1: Claude designed and built @harbr/pq, @harbr/seal and @harbr/vault with 45 unit tests, a Solidity vector test and a live testnet smoke test. Maris approved the plan.
- 2026-11-30 · P2: Claude wrote the six contracts and 64 forge tests (including the 8-scenario run) and found the Foundry fork limit. Maris approved the 4 design decisions.
- 2026-11-30 · P4: Claude built @harbr/chain and the relayer (34 tests) and ran the live smoke on Diana. A web-fetch subagent read the RedZone project page so the relayer pattern could be credited accurately.
- 2026-11-30 · P5: Claude built the web app and the demo flows, ran the 8 scenarios headless (22/22) and then from the UI in the browser pane (as each role), captured screenshots, and grep-checked the stores and logs for plaintext.
