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
- 2026-11-30 · P6 prep: Claude flattened the contracts for QoreChain's Contract Auditor. Maris ran Stage 1 (needs Maris's login).
- 2026-12-01 · P6 Stage 1: Claude read the auditor's PDF and triaged its 5 findings. 3 were already handled in code, 1 was a false positive and 1 was accepted. Claude wrote 8 regression tests and recorded every decision in docs/AUDIT.md.
- 2026-12-01 · Change orders 8 and 9: Maris pasted two change orders and chose "try everything" plus hosting on a VPS. Claude:
  - added them to CLAUDE.md;
  - planned the work (approved by Maris), spiked the Asset Kit vault, QoreSign, QoreScan and historical eth_call;
  - wrote the v2 contracts and 131 forge tests;
  - deployed v2 on Diana and ran all 13 scenarios headless (52/52);
  - built the judge kit (16/16), the QoreSign login, the public evidence page, the VPS deployment files, the docs, CI and the CBOM.
  Claude found and fixed its own gaps along the way: the vector test did not compare against the contract constants, and the relayer read the wrong field for two-signer intents.
- 2026-12-01/02 · v3: Maris compared HARBR with the full product description and asked to "build what is left" (keeping hUSD). Claude planned it (approved by Maris), then:
  - built the pool, program and profile pages, QoreSign message proofs and the Vercel deployment;
  - wrote the v3 contracts (carrier delivery, credit notes, disputes, 60/40 syndication, PoolCommittee) and the ERC-3643 `MultisigAgent` over unmodified T-REX via the Asset Kit (153 + 7 forge tests);
  - added auditor epoch keys with QoreSeal's `EpochKeyManager`;
  - redeployed v3 on Diana and re-ran every scenario; extended the judge kit and the docs.
  A v3 run failed (Lockbox payments ran out of gas at a 300k cap Claude had set for holder transactions); Claude diagnosed it from the receipts, raised the cap, cleaned up the open obligations and re-ran.
- 2026-12-02 · v4: Claude added the split-invoice key and IRN hash to the fingerprint, a second allowed buyer, approved carriers, the wash-trading guard and a 10% pool reserve, then redeployed on Diana (35/35 deploy checks) and ran scenarios 19–22. It also built the relayer fallback, so a signer's own account can submit its signed intent if the relayer is down, plus a read-only MCP duplicate registry. Claude triaged the third Contract Auditor run on the live v4 contracts: no code change, 15 regression tests.
- 2026-12-02 · Q-Day drill and v5: Claude wrote `scripts/qday-drill.ts`, which gives an attacker only an account's classical key. The first run showed one attack getting through: racing the owner's open EVM window. Claude closed it in v5 with ML-DSA-authorised token moves and `PQLock`, redeployed and re-ran the drill. Result: 12 of 12 attacks refused, $0 lost (docs/qday-drill.json).
- 2026-12-02 · Web platform: Claude rebuilt the web app as a platform: landing page, overview, trade assets, marketplace, desk per party, live test lab, verify and evidence, the judges start page, QoreX "Connect wallet", and light and dark modes. Every page was checked in the browser pane, including at phone width.
- 2026-12-02 · Demo video: Claude wrote the script and generated the voice-over. The voice is AI text-to-speech: Microsoft Edge neural voice `en-US-AndrewMultilingualNeural` via `edge-tts`. Claude also built the motion graphics in Remotion (`video/`) and recorded the footage headless from the live site and the QoreChain explorer. That footage is a real testnet run, not a mock-up, and its tx hashes are listed in docs/VIDEO_SCRIPT.md. Maris approved which caches to delete when the disk was full.

## What the AI did not do
- It did not hold or see real funds. Testnet demo keys live only in a git-ignored `.env` and are never printed.
- It did not sign in to dashboards, run the Contract Auditor, create the GitHub repository or submit. Maris did those.
- It did not invent facts. Package names, ABIs, precompile behaviour and CLI flags were verified by spikes or read from the published packages, and logged with sources in BUILD_LOG.md. Unknowns went to OPEN_QUESTIONS.md.

## Model and tools
- **Model:** Claude Opus 5.5 in Claude Code (desktop app).
- **Tools:** shell, file edit, the built-in browser pane (to check the UI as each role), and a web-fetch subagent for reading docs.
- **Video:** Remotion for the motion graphics, Playwright for the headless screen capture, `edge-tts` for the AI voice-over, ffmpeg for encoding.
- **Commits:** authored as Stella112. Claude Code wrote most of the code; that is disclosed here and in BUILD_LOG.md rather than as a commit co-author line (Maris's choice, 1 Dec 2026, made before the first push).
