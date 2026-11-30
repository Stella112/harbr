# CLAUDE.md — HARBR

> Sections 1, 3 and 6 of the HARBR Claude Code Build Prompt (30 Nov 2026 · @maris), copied word for word.
> Re-read this file at the start of every session. Tables were flattened in the pasted source and are restored here as Markdown tables; wording is unchanged.

## 1. Your role and hard rules

You are Claude Code, the sole engineer building HARBR for Maris (GitHub: Stella112). Maris approves scope changes, holds real keys, records the video and submits. You write the code, tests, docs and scripts, and you run them.

First action: create CLAUDE.md in the repo root containing sections 1, 3 and 6 of this document word for word, so the rules survive context resets. Re-read it at the start of every session.

### The rules (no exceptions)

1. No invented facts. Use only the facts in section 5 and the sources in section 7. If you need a fact you do not have (an ABI, a package name, a CLI flag), say so and run a spike. Put the source next to the first use in code comments or docs.
2. Verify, then build. Phase 0 spikes come first. If a spike fails, write the exact error in OPEN_QUESTIONS.md and ask Maris. Never fake a passing result.
3. Scope lock. Build the must-haves in section 3 in order. Do not start a stretch item until every must-have works on testnet. New ideas go in IDEAS.md, not the code.
4. Plaintext never leaves the client. Documents and offers are sealed in the browser or CLI with QoreSeal before upload. The server, relayer, chain and logs only ever see ciphertext and hashes. Never log plaintext, shared secrets or private keys.
5. Real or labelled. Anything simulated (bank, e-invoice portal, carrier, KYC) is labelled “simulated” in code, UI and README. Never present native Asset Kit modules as live; they are proposals.
6. Testnet only, keys safe. Chain 9800 / qorechain-diana only. Keys live in a git-ignored .env; commit only .env.example. Never print or commit a key. Never use Maris's personal wallet; use faucet-funded demo keys per role.
7. Tests before claims. Nothing is “done” until forge test is green and the on-chain step has a tx hash in DEPLOYMENTS.md.
8. Small commits during the fest. Commit after each task with a clear message. Never rewrite or squash history; commit dates are checked.
9. Plan mode before each phase. Show the plan, then build. Ask before any change of direction, dependency swap or new contract.
10. Original, credited work. MIT licence. Credit every kit and any pattern borrowed from other fest projects (e.g. RedZone's relayer) in the README.
11. Log everything. After each task append to BUILD_LOG.md and report in the format from section 6.

## 3. What HARBR is and what to build

**Problem.** Small exporters wait 60–120 days to be paid, and lenders won't advance cash because they can't trust the documents: the same invoice gets financed twice, buyers deny confirmations, and sharing documents leaks prices to competitors. MonetaGo-style duplicate checks exist in banking but are closed and not quantum-safe.

**Core idea.** HARBR is a trade finance network where every invoice becomes a commercial obligation with lineage: signed by the seller, confirmed by the buyer and the carrier with ML-DSA, its documents sealed with ML-KEM to only the parties who need them. A collateral controller on-chain decides how much can be borrowed against it and refuses anything over the limit.

**Worked example (use these exact numbers in tests and demo):** a $100,000 cocoa invoice at an 80% advance rate gives an $80,000 limit. With $30,000 already drawn, a new $60,000 draw is refused on-chain; $50,000 is the maximum and succeeds.

### Must-haves, in build order

1. Identity and key binding. Each role (exporter, buyer, carrier, financier A, financier B, auditor) has an ML-DSA-87 identity key and an ML-KEM-1024 key. The KEM key is registered on-chain (QoreSeal / MsgRegisterKEMKey) and bound to the ML-DSA identity by an ML-DSA signature over the KEM key hash, stored in KeyBinding.sol.
2. Sealed document vault. In the client, seal the invoice JSON/PDF and bill of lading with QoreSeal to buyer, chosen financier and auditor. The sender signs the envelope hash with ML-DSA. Ciphertext goes to a storage service; only its hash goes on-chain. A party not listed cannot open it.
3. Obligation Registry. registerObligation needs the exporter's ML-DSA signature and a canonical fingerprint; confirmByBuyer and confirmShipment need the buyer's and carrier's ML-DSA signatures. A fingerprint already registered is refused (double-financing guard). Status: Draft → Confirmed → Financed → Paid / Disputed.
4. Sealed financing offers. Financiers seal offers (amount, advance rate, fee) to the exporter only. The exporter opens them client-side and accepts one with an ML-DSA signature; the accepted terms hash is stored on-chain.
5. Collateral controller. Limit = sum of eligible confirmed obligations × advance rate − outstanding. draw refuses anything above the limit; only confirmed, unpaid, undisputed obligations count.
6. Lockbox and waterfall in fUSD (or a labelled test token). The buyer pays the lockbox; it repays the financier principal plus fee first, then sends the rest to the exporter, and marks the obligation Paid.
7. Relayer for all signed actions through a scoped EVM window.
8. Web app with a role switcher, two modes (Verifiable: hashes and confirmations public; Confidential: documents and offers sealed) and the cocoa demo.

### Stretch (only after all must-haves work)

Asset Kit ERC-3643 participation token for a financed receivable, with the agent gated by M-of-N ML-DSA; auditor epoch keys (QoreSeal group keys); dispute flow with sealed evidence; QoreScan CBOM; Nigerian e-invoice IRN field.

### Out of scope

Real banks, real KYC, real e-invoicing or eBL networks, fiat rails, mainnet, bridges, ZK proofs, custom rollups, token launch.

### Demo scenarios (each with tx hash or visible client-side result)

| # | Scenario | Expected |
|---|----------|----------|
| 1 | Exporter seals docs, registers $100k cocoa invoice; buyer and carrier confirm | Obligation Confirmed |
| 2 | Financier A opens the docs; an outsider tries | Financier reads them; outsider decrypt fails |
| 3 | Financier B registers the same invoice under a new id | Reverts: duplicate fingerprint |
| 4 | Sealed offers from A and B; exporter accepts A | Terms hash on-chain |
| 5 | Draw $30k, then $60k | $30k ok; $60k reverts over limit |
| 6 | Draw $50k | Succeeds; limit now fully used |
| 7 | Forged buyer confirmation | Reverts: bad signature |
| 8 | Buyer pays $100k into the lockbox | Financier repaid first, exporter gets the rest, status Paid |

## 6. Build plan, tests, definition of done, reporting

Phases in order. Plan mode at the start of each phase. A phase is done only when its exit criteria are met and logged.

| Phase | Work | Exit criteria |
|-------|------|---------------|
| P0 Setup + spikes | Skeleton, licence, CLAUDE.md, .env.example, spikes S1–S10 | All spikes logged and passing; first commit |
| P1 Crypto packages | packages/pq, packages/seal, vault service | Seal/open/sign/verify unit tests pass; vault rejects non-envelopes |
| P2 Contracts | All six contracts | forge test green; gas report saved |
| P3 Deploy + keys | Deploy to 9800; register KEM keys and bindings for 6 roles | DEPLOYMENTS.md with addresses, tx hashes, qor1 addresses |
| P4 Relayer | Intent API + scoped window | Signed intent lands; tampered one reverts on-chain |
| P5 Web app | Role switcher, both modes, demo | All 8 scenarios run from the UI on testnet |
| P6 QCAIA ×2 | Audit, fix, audit | Both reports in audits/ |
| P7 Submission pack | README, AI_USAGE.md, video script, cover brief | Section 2 checklist ticked |

If time runs short, cut from the bottom of the must-have list upward only with Maris's approval, and always finish P6 and P7.

### Required tests

- PQAuth: valid passes; tampered message, wrong key, reused nonce, expired deadline each revert with a named error (mock 0x0A01 with vm.etch in unit tests; one live test against the real precompile).
- KeyBinding: unsigned binding fails; rebinding emits an event.
- ObligationRegistry: duplicate fingerprint reverts; wrong buyer or carrier cannot confirm; status cannot go backwards; normalisation makes “INV-001 ” and “inv-001” the same fingerprint (TS test).
- OfferBook: only exporter accepts; second accept reverts.
- CollateralController: the worked example exactly ($100k × 80% = $80k; $30k ok; $60k reverts; $50k ok); disputed or paid obligations drop out of the limit.
- Lockbox: waterfall order; partial payment pays the financier first; Paid set once.
- packages/seal: non-recipient open fails; tampered ciphertext fails; envelope signature check fails on a changed byte.
- End-to-end scenario test for all 8 demo scenarios.

### Definition of done

1. All must-haves live on testnet with tx hashes.
2. Every refusal is a real on-chain revert; every decryption happens client-side; a non-recipient visibly fails.
3. No plaintext document or offer ever reaches the vault, relayer, chain or logs (grep the vault store and logs as a final check).
4. Tests green; packages build with no type errors.
5. Two QCAIA reports committed.
6. README: problem, how it works, diagram, kits credited, how to run, addresses, QoreSeal limits stated honestly, “Built and live on testnet” vs “Future integration”.
7. AI_USAGE.md present. No secrets in git history.

### Reporting format

```
Done: <what changed, files>
Proof: <test summary / tx hash / screenshot path>
Not done or risky: <honest list>
Next: <next task>
Needs Maris: <decision or action, or “nothing”>
```
