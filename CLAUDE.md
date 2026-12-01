# CLAUDE.md — HARBR

> Sections 1, 3 and 6 of the HARBR Claude Code Build Prompt (30 Nov 2026 · @maris), copied word for word, plus sections 8 (Change order 1) and 9 (Change order 2), added 1 Dec 2026 as those sections instruct; they override earlier sections where they conflict.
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

## 8. Change order 1 (30 Nov): upgrades from reviewing other entries

Paste this section into Claude Code. It overrides anything earlier that conflicts. Add it to CLAUDE.md.

### 8.1 Stand apart from the closest rival

Veilbooks Desk (Encrypted Apps) seals invoice and payroll amounts to each recipient, with full or total-only auditor views. HARBR must clearly be trade finance, not sealed invoicing. Add a README table, “How HARBR differs”: buyer and carrier ML-DSA confirmations, double-financing guard, sealed competing offers, on-chain collateral limit, lockbox waterfall. Never describe HARBR as “sealed invoices” alone.

### 8.2 Must-have additions

1. Disclosure tiers. One obligation, three envelopes: the full pack to the buyer and the accepted financier; a summary envelope (amount, due date, status) to other financiers who bid; a totals-only envelope to the auditor, plus the full pack on request (logged on-chain).
2. Key expiry. KeyBinding stores validUntil; the client refuses to seal to an expired or unbound key and shows why. Test it.
3. Fail closed. If 0x0A01 returns empty data or is inactive, revert. Test it.
4. Naive registry control. Deploy NaiveInvoiceRegistry (no fingerprint check, trusts msg.sender). Show the same invoice financed twice there, and refused by HARBR. Both on testnet with tx hashes, side by side in the app, clearly labelled as a weak control.
5. Nigeria e-invoice field. Obligations carry an optional e-invoice reference (IRN) inside the sealed pack, and its hash feeds the fingerprint when present. Label the field as a format placeholder; do not call any government API. Nigeria's e-invoicing is mandatory from 1 July 2026 and the factoring bill passed the Senate on 10 June 2026 (README context; supports the Middle East & Africa regional award).
6. Sign-In-With-QoreChain (QoreSign) for login to the web app.

### 8.3 Always on for judges

Run the vault and relayer on a VPS with systemd (Restart=always) plus a timer that renews the EVM window every 5 hours. Host the web app on Vercel. Make sure it works in a phone browser and the QoreX dApp browser.

### 8.4 Judge kit and docs

- npm run judge: checks every claim against the live chain and vault (contracts, bindings, the duplicate refusal, over-limit refusal, waterfall result, and that a non-recipient key fails to open a sample envelope) and prints PASS/FAIL.
- EVIDENCE.md: each category requirement → tx hash or file.
- “Try it in 5 minutes” at the top of the README.
- THREAT_MODEL.md, LIMITS.md (QoreSeal does not hide metadata; classical EVM lane; simulated parties), MESSAGE_FORMAT.md.
- GitHub Actions CI on every push; badge in README.
- QoreScan CBOM: npx @qorechain/qorescan scan --network testnet --out cbom.json (VERIFY), committed and summarised.
- QCAIA two-stage audit even though Encrypted Apps may not require it; it helps the Top-Quality score.

### 8.5 Stretch, in this order

Auditor epoch keys (QoreSeal group keys) → dispute with sealed evidence → Asset Kit ERC-3643 participation token with an M-of-N ML-DSA agent.

### 8.6 Order of work

Finish the must-haves in section 3, folding in 8.2 items 2 and 3 as you build the contracts → 8.2 items 1, 4, 5, 6 → 8.3 → 8.4 → QCAIA ×2 → submission pack → 8.5 if time remains. Section 9 below changes this order; follow 9.9.

## 9. Change order 2 (30 Nov): product features

Paste this section into Claude Code. It adds features to the product itself. It overrides earlier sections where they conflict. Add it to CLAUDE.md. Every feature follows the section 1 rules: ML-DSA signatures checked on-chain via PQAuth, client-side sealing only, named errors, a Foundry test per invariant, tx hashes in DEPLOYMENTS.md, and a row in EVIDENCE.md. All money maths uses integer cents (6-decimal token units) and rounds down in the payer's favour; tests use the exact numbers below.

Tier A (9.1–9.4) is required. Tier B (9.5–9.6) only after Tier A works on testnet and QCAIA ×2 and the submission pack are safe. Ask Maris before starting Tier B.

### 9.1 Advance rate rises with shipment milestones (Tier A, small; do first)

What it is. Lenders advance more as risk falls: 60% once the carrier confirms shipment, 80% once the buyer confirms delivery and acceptance.

Changes:
- ObligationRegistry status: Draft → Shipped (carrier ML-DSA confirmShipment) → Accepted (buyer ML-DSA confirmByBuyer, meaning goods received and invoice accepted) → Financed → Paid / Disputed / Overdue.
- CollateralController eligible value per obligation = face × min(milestoneRate, offerRate). Milestone rates: Shipped 6000 bps, Accepted 8000 bps (constants set at deploy, shown in the UI).
- Worked example (replaces the old one in tests and demo): $100,000 cocoa invoice. Shipped gives a $60,000 limit, so a $65,000 draw reverts OverLimit and a $60,000 draw is fine. Use the original sequence after acceptance: Accepted gives $80,000; with $30,000 drawn, $60,000 reverts and $50,000 succeeds.
- Tests: the limit changes at each milestone; the buyer cannot accept before shipment; the carrier cannot confirm twice; offerRate below the milestone rate caps the limit.

### 9.2 Portable credit history (Tier A)

What it is. Every paid obligation builds an on-chain repayment record for the exporter and the buyer. A small exporter carries a verified history to any lender, and a good history earns a better advance rate.

New contract CreditHistory (written only by Lockbox and ObligationRegistry):
- Per party: paidOnTime, paidLate, totalDaysLate, defaulted, disputed, volumePaid (cents), firstActivityAt, lastActivityAt.
- Lockbox records on full payment: on time if paidAt <= dueDate + GRACE (GRACE in .env, short for the demo); otherwise late with days counted. ObligationRegistry records disputes and defaults (9.5).
- getRecord(party) and tier(party): Tier 1 = at least 3 on-time and 0 defaults → +500 bps advance bonus, capped at 8500 bps total. Tier 0 = everything else, no bonus. CollateralController applies the bonus to the Accepted milestone rate only.
- Sharing details: the record is public numbers only. For a lender to see the underlying invoices, the exporter seals a summary pack (buyer names, amounts, dates) to that lender with QoreSeal. The pack hash is logged on-chain as historyShared(exporter, lender, packHash), so consent is recorded.

Demo history: scripts/seed-history.ts creates and pays 3 small obligations for the demo exporter on testnet. They're real transactions, labelled “demo history” in the UI and README. The exporter then reaches Tier 1, and its $100,000 accepted limit becomes $85,000.

UI: an exporter profile shows the record, tier, and a “Share history with lender” button (sealed pack).

Tests: on-time vs late classification at the grace boundary; days-late counting; tier changes exactly at the 3rd on-time payment; a default drops to Tier 0; the bonus never exceeds the cap; only authorised contracts write.

### 9.3 Buyer-backed early payment: reverse factoring (Tier A)

What it is. A large, creditworthy buyer approves its suppliers' invoices as irrevocable payables. Suppliers can then get paid early at the buyer's cheaper rate, because the lender is relying on the buyer, not the small supplier. This is the largest real trade finance market; HARBR makes it quantum-safe and private.

New contract BuyerProgram:
- createProgram(programId, buyer, financier, rateBpsPerYear, programLimit, maxTenorDays, buyerSig, financierSig): needs ML-DSA signatures from both buyer and financier over the same terms. Terms are sealed to buyer, financier and auditor; the terms hash is stored.
- approvePayables(programId, obligationIds[], nonce, deadline, buyerPubkey, sig): each obligation must name this buyer, be Accepted, unpaid and undisputed, and due within maxTenorDays. It's marked buyerApproved and counts against programLimit. Approval is irrevocable, except via a credit note (9.5).
- requestEarlyPayment(obligationId, nonce, deadline, supplierPubkey, sig): the financier pays the supplier face − discount now, where discount = face × rateBpsPerYear × daysToDue / (10000 × 365), rounded down. The obligation moves to Financed (program).
- At maturity the buyer pays face value into Lockbox, which repays the financier in full (face = principal + discount earned). If the buyer is late, CreditHistory records it against the buyer.
- A supplier sees only its own rate and invoices; it never sees other suppliers in the program.

Exact demo numbers (use in tests): buyer program at 9.00% (900 bps) per year. Supplier A has a $50,000 invoice due in 60 days, so discount = 50,000 × 0.09 × 60/365 = $739.72 (rounded down to the cent) and it receives $49,260.28 now. Show beside it the supplier's standalone offer at 18% from 9.x (the old offer flow) to make the saving visible: $1,479.45 vs $739.72.

Demo: the buyer creates a program with Financier A → approves 3 invoices from 2 suppliers in one signed transaction → Supplier A takes early payment → the buyer pays at maturity → the financier is repaid and the buyer's record updates.

Tests: the program needs both signatures; approval rejects another buyer's invoice, unaccepted, disputed or over-tenor invoices; the program limit holds across batches; discount maths is exact to the cent for 3 vectors (30, 60, 90 days); there's no double early payment; only the named supplier can request.

### 9.4 Lender pool on an Asset Kit ERC-4626 vault (Tier A)

What it is. Instead of one financier funding each invoice, financiers deposit fUSD into a pool vault and receive shares. The pool funds draws and early payments automatically within risk limits, and repayments plus fees raise the share price.

Build:
- Spike first: deploy the Asset Kit ERC-4626 vault on chain 9800 with fUSD (or HarbrTestUSD) as the asset. If the Asset Kit vault cannot deploy, use OpenZeppelin ERC4626, name it HarbrPoolVault, label it, log why, and credit OpenZeppelin.
- HarbrPool (vault + strategy): CollateralController and BuyerProgram can pull funds from the pool when the accepted offer or program financier is the pool. Repayments from Lockbox return to the pool.
- Risk limits, set only by a 2-of-3 ML-DSA pool committee (PoolCommittee): max exposure per exporter (e.g. $100,000), per buyer (e.g. $150,000), max single draw, and allowed buyers list. A pull that would breach a limit reverts ExposureLimit(kind).
- Withdrawals are limited to idle liquidity; anything above that reverts InsufficientLiquidity. This is the honest behaviour of a credit pool.
- Exact demo numbers: Financier A deposits $100,000 and Financier B $50,000 (shares 2:1). The pool funds a $50,000 draw with a $1,000 fee. After repayment the pool holds $151,000 and share value is up 0.67%; A can redeem $100,666.66 and B $50,333.33 (rounded down; dust stays in the vault).
- UI: a pool page with TVL, idle liquidity, outstanding by exporter and buyer, limits, share price, and deposit/withdraw.
- Tests: share accounting matches the numbers above; exposure limits per exporter and per buyer; only the committee changes limits (2 distinct signatures); withdrawals limited by liquidity; pool funds only Accepted (or buyer-approved) obligations.

### 9.5 Credit notes, disputes and overdue (Tier B)

- Credit note: issueCreditNote(obligationId, amount, reasonHash, sellerSig, buyerSig) reduces face value (for example damaged goods). The limit recalculates at once; if outstanding now exceeds the limit, emit MarginShortfall(exporter, amount) and block new draws until it's cured.
- Dispute: the buyer calls openDispute(obligationId, evidenceEnvelopeHash, sig), with evidence sealed to the exporter, financier and auditor. The obligation leaves the limit and counts in CreditHistory.disputed. resolveDispute(obligationId, outcome, amountAdjust, sellerSig, buyerSig) needs both signatures.
- Overdue: after dueDate + GRACE without full payment, anyone can call markOverdue(obligationId). It's excluded from the limit and recorded. After DEFAULT_AFTER more blocks, markDefault records a default (Tier 0).
- Tests: each transition, each limit effect, and that only the correct parties can sign.

### 9.6 Two lenders split one invoice (Tier B)

- acceptSyndicate(obligationId, offerIds[], sharesBps[], sig): the shares must sum to 10000; each lender funds its share of the draw.
- The Lockbox waterfall pays principal plus fee pro rata by share. Rounding dust goes to the largest share.
- Exact numbers: a $60,000 draw split 60/40: A funds $36,000 and B $24,000. On repayment with a 2% fee, A gets $36,720 and B $24,480.
- Tests: shares must sum to 100%; pro-rata payout is exact; a partial buyer payment is split pro rata.

### 9.7 Updated demo scenarios (add to the section 3 table)

| # | Scenario | Expected |
|---|----------|----------|
| 9 | Draw $65k at Shipped | Reverts OverLimit; $60k succeeds |
| 10 | Exporter reaches Tier 1 after demo history | Accepted limit becomes $85k |
| 11 | Buyer program: early payment on the $50k invoice | Supplier receives $49,260.28 |
| 12 | Pool funds a draw and is repaid with a fee | Share value up; A and B redeem the exact amounts |
| 13 | Pool pull above the buyer exposure limit | Reverts ExposureLimit |

### 9.8 Updated demo video outline (3 minutes)

1. 0:00 Problem: exporters wait 90 days; lenders can't trust the papers.
2. 0:20 Sealed docs, buyer and carrier sign; an outsider can't open them.
3. 0:45 Double financing blocked; naive registry fooled.
4. 1:05 Limit rises Shipped → Accepted; over-limit refused.
5. 1:25 Credit history unlocks a better rate.
6. 1:45 Buyer program: supplier paid early at the buyer's rate.
7. 2:15 Pool funds it automatically; repayment raises share value.
8. 2:35 npm run judge all PASS.
9. 2:50 Close.

Every refusal shown must have its tx hash on screen.

### 9.9 Order of work from now

Finish section 3 must-haves 1–7 → 9.1 milestones (change the controller before building on it) → 9.2 credit history → 9.3 buyer program → 9.4 pool (spike the Asset Kit vault early, in parallel with 9.2) → web app (section 3 item 8, plus pool, program and profile pages) → 8.2 items 1, 4, 5, 6 → 8.3 always-on → 8.4 judge kit and docs → QCAIA ×2 → submission pack → ask Maris → Tier B (9.5, then 9.6) → 8.5 stretch.

If time is short: keep 9.1 and 9.2, then 9.3, and cut 9.4 last, but only with Maris's approval. Never skip QCAIA or the submission pack.
