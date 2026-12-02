# HARBR — Trade Finance Network

Where global trade meets trusted capital. Full description, **version 4 (2 Dec 2026), matching the live v5 build** on QoreChain Diana testnet (chain 9800). Category: Encrypted Apps, QoreChain Developer Fest "Build Before Q-Day". Builder: Maris (Stella112), with Claude Code as engineer (see AI_USAGE.md). MIT licence.

- Live app: https://harbr-trade-finance.vercel.app (judges start at `/judges`; mirror at https://56.125.248.192.sslip.io)
- Repository: https://github.com/Stella112/harbr
- Demo video: 2:41, voice-over plus footage of a real testnet run (docs/VIDEO_SCRIPT.md)

> **What changed from version 3** (all live on Diana; see LIMITS.md and EVIDENCE.md):
> - **v5 token moves are post-quantum too.** Funding, paying, program funding, pool deposits and redemptions, and plain hUSD transfers are now ML-DSA-signed intents (`fundPQ`, `payPQ`, `depositPQ`, `redeemPQ`, `transferPQ`). Token holders no longer open an EVM window to move tokens.
> - **PQLock.** The settlement token refuses classical `transfer`, `approve` and redemption from any account that has registered an ML-DSA key, so a stolen ECDSA key cannot move tokens even inside an open window.
> - **Q-Day drill.** We attacked our own account with its stolen classical key. The first run (v4) refused 10 of 11 attacks; the window race got through. v5 closed it: the re-run refused **12 of 12, $0 lost** (section 9).
> - **The web app is now a platform:** a landing page, a judges page, overview, trade assets, marketplace, a desk per party, a live test lab, verify and evidence, and more (section 7).
> - **Demo video and cover image** made from the live system (section 12).

## 1. Summary

HARBR turns every export invoice into a commercial obligation with a verified history. The exporter signs it. The carrier confirms that the goods shipped, and the buyer confirms it accepted them. Every signature is post-quantum (ML-DSA-87) and checked on chain. All documents and offers are encrypted in the browser with ML-KEM-1024, to only the parties who need them. An on-chain collateral controller decides how much an exporter can borrow and refuses anything over the limit.

On those rails, HARBR also:
- blocks the same invoice being financed twice, even when it is split into parts;
- builds a portable credit history that can't be gamed with a friendly buyer;
- lets big buyers get their suppliers paid early at the buyer's cheaper rate;
- runs a lender pool on QoreChain's Asset Kit vault, with a first-loss reserve;
- handles credit notes, disputes with sealed evidence and split lending;
- issues an ERC-3643 participation token for a financed receivable.

Since v5, every action that moves value or changes state, including moving the settlement token, needs the right party's ML-DSA signature. A stolen classical key takes nothing; we proved it with a Q-Day drill on testnet.

## 2. The problem

- Exporters wait 60 to 120 days to be paid, and small exporters cannot get affordable loans against those invoices.
- Lenders cannot trust the papers. The same invoice gets financed by two lenders, buyers deny confirmations, and documents are forged.
- Sharing documents leaks business secrets: prices, buyers and margins end up in many inboxes.
- Small exporters have no credit history that lenders accept, especially in markets like Nigeria.
- Trade records live for years, so classical signatures on them are a long-term quantum target ("harvest now, forge later").
- Context from the build brief: duplicate-financing checks run by MonetaGo have covered over $1 trillion in verifications. Nigeria's Senate passed a factoring bill on 10 June 2026, and e-invoicing became mandatory there from 1 July 2026.

## 3. Who uses HARBR

| Role | What they do |
|---|---|
| Exporter (seller or supplier) | Registers invoices, seals documents, accepts offers, borrows, builds credit history, shares it with lenders |
| Buyer (importer) | Accepts goods, pays into the lockbox, runs buyer programs, approves payables, raises disputes, signs credit notes |
| Carrier | Confirms shipment and, separately, delivery (with a sealed proof of delivery) |
| Financier (lender) | Reads sealed documents, makes sealed offers, funds draws, joins syndicates, deposits into the pool |
| Pool committee (2 of 3) | Sets the pool's risk limits, allowed buyers and approved carriers; acts as agent for the participation token |
| Auditor | Receives totals-only views and the full pack on a logged request; holds rotating epoch keys |
| Outsider | Anyone else; used in the demo to show what a non-recipient cannot do |

Demo parties are fictional. Each one has its own faucet-funded testnet keys.

## 4. How it works, end to end

1. **Keys and binding.** Every party has an ML-DSA-87 identity key and an ML-KEM-1024 encryption key. Both are registered on QoreChain. The encryption key is bound to the identity in `KeyBinding` by an ML-DSA signature, with an expiry date. The app refuses to encrypt to an expired or unbound key, and says why.
2. **Sealed documents.** In the exporter's browser, the invoice and bill of lading are encrypted with QoreSeal (hybrid ML-KEM-1024 + X25519) to the buyer, the chosen financier and the auditor. The sealed envelope is wrapped in an ML-DSA-signed `HRBR` container. The vault stores only ciphertext, and only `sha256(container)` goes on chain.
3. **Register the obligation.** The exporter's ML-DSA signature registers it. The chain checks three things:
   - a canonical fingerprint (seller, buyer, invoice number, amount, currency, date, and the e-invoice reference if present, normalised so "INV-001 " and "inv-001" match);
   - an invoice key (seller, buyer and invoice number, without the amount), which catches split invoices;
   - the e-invoice reference on its own.

   A repeat is refused.
4. **Milestones.** The carrier signs shipment, and the exporter can borrow 60%. The buyer signs acceptance, and it rises to 80%. Status only moves forward.
5. **Sealed offers.** Financiers send offers (amount, advance rate, fee) sealed to the exporter only. The exporter opens them in the browser and accepts one with a signature. Only the terms hash goes on chain.
6. **Borrow.** The collateral controller allows draws up to the limit and refuses anything over it with `OverLimit`.
7. **Pay.** The buyer pays into the lockbox with an ML-DSA-signed payment. The lender is repaid principal plus fee first, the exporter gets the rest, the status becomes Paid exactly once, and the credit history updates.
8. **Delivery.** Every action is an ML-DSA-signed intent: single-use (nonce), time-limited (deadline) and checked on chain against the signer's registered key, never against `msg.sender`. The relayer delivers intents through a scoped EVM window and cannot fake one. It cannot block one either: if it is down, the browser delivers the same signed intent from the user's own account (relay-self).

## 5. Features

### 5.1 Core (build brief must-haves)
- Identity and key binding with expiry, on chain.
- Sealed document vault: encryption in the browser, signed envelopes, ciphertext-only storage, and outsiders visibly fail to open.
- Obligation Registry: lineage from the exporter's signature to the carrier's and buyer's confirmations.
- Double-financing guard: normalised fingerprints, plus split-invoice and e-invoice reference checks.
- Sealed competing offers, with the exporter's acceptance on chain.
- Collateral controller. Worked example: a $100,000 invoice at 80% gives an $80,000 limit; with $30,000 drawn, $60,000 is refused and $50,000 succeeds.
- Lockbox waterfall: lender first, exporter second, paid exactly once. On the demo invoice that is $81,600 to the lender and $18,400 to the exporter.
- Relayer through a scoped EVM window.
- Web app with Verifiable and Confidential modes.

### 5.2 Disclosure tiers
One obligation, three envelopes:
- the full pack to the buyer and the accepted lender;
- a summary (amount, due date, status) to the other bidding lenders;
- totals only to the auditor, with the full pack on request, logged on chain in `DisclosureLog`.

### 5.3 Advance rate rises with shipment
- Shipped (carrier signature) gives 60%; Accepted (buyer signature) gives 80%. The lender's offer rate can cap it lower.
- Example: the $100,000 cocoa invoice gives $60,000 at shipment ($65,000 is refused), then $80,000 at acceptance.

### 5.4 Portable credit history
- The chain records, for each exporter and buyer: on-time payments, late payments and days late, defaults, disputes, volume paid, and first and last activity.
- **Tier 1** needs at least 3 on-time payments from at least 2 different committee-approved buyers, and no defaults. It adds 5 points to the advance rate, capped at 85%, so the $100,000 accepted limit becomes $85,000.
- A default drops the party back to Tier 0. Payments from a single friendly buyer don't qualify; that is the wash-trading guard.
- The public record is numbers only. The exporter can share invoice details with a chosen lender as a sealed pack, and that consent is logged on chain.
- The demo history is real testnet transactions, labelled "demo history".

### 5.5 Buyer-backed early payment (reverse factoring)
- A buyer and a lender sign a program (rate, limit, maximum tenor). Its terms are sealed to the buyer, the lender and the auditor.
- The buyer approves a batch of supplier invoices as irrevocable payables in one signed transaction.
- A supplier requests early payment and receives face value minus a discount at the buyer's rate, rounded down to the cent.
- Example: $50,000 due in 60 days at 9% gives **$49,260.28 today** (cost $739.72), against $1,479.45 at the supplier's own 18%.
- At maturity the buyer pays into the lockbox. Late payment counts against the buyer's record. Each supplier sees only its own deals.

### 5.6 Lender pool on the Asset Kit
- Lenders deposit hUSD into an ERC-4626 vault from QoreChain's Asset Kit (`HarbrPoolVault`) and receive shares.
- The pool funds draws and early payments automatically, and repayments and fees raise the share value.
- A 2-of-3 ML-DSA committee (`PoolCommittee`) sets limits per exporter ($100,000), per buyer ($150,000) and per draw ($100,000), plus the allowed buyers and approved carriers. A breach reverts with `ExposureLimit`.
- 10% of fee income goes to a first-loss reserve, which absorbs a defaulted obligation's write-off before lenders lose anything.
- Withdrawals are limited to idle money, as in a real credit pool.
- Example: $100,000 and $50,000 deposited, $1,000 in fees ($100 to the reserve), withdrawals of **$100,599.99 and $50,299.99**.
- Since v5, deposits and redemptions are ML-DSA-signed (`depositPQ`, `redeemPQ`).

### 5.7 Credit notes, disputes, overdue and default
- **Credit note:** signed by both seller and buyer, it reduces face value. The limit recalculates at once, and a shortfall emits `MarginShortfall` and blocks new draws until cured. Example: $10,000 off gives face $90,000 and a shortfall of $8,000.
- **Dispute:** the buyer opens one with evidence sealed to the exporter, the financier and the auditor, and the obligation leaves the limit. Both sides sign the resolution. Example: resume with a $5,000 adjustment gives face $95,000.
- **Overdue and default:** anyone can mark an obligation overdue after its due date plus grace; a default follows. Both are recorded in the credit history, and a default is written off against the pool reserve first.

### 5.8 Split lending (syndicate)
Two lenders can fund one invoice in one ML-DSA-signed acceptance, with shares summing to 100%. Example: a $60,000 draw split 60/40, where A funds $36,000 and B $24,000. On repayment with a 2% fee, A gets $36,720 and B gets $24,480, paid pro rata.

### 5.9 Auditor epoch keys
The auditor's view key rotates by epoch using QoreSeal's `EpochKeyManager`. In the demo, the epoch-1 key is sealed to 2 auditors and the epoch-2 key to 1 after rotation. Epoch totals are published as a signed QoreSeal batch.

### 5.10 ERC-3643 participation token
- A participation token for a financed receivable, built on the T-REX suite (v4.1.6, unmodified, GPL-3.0) deployed through the Asset Kit.
- HARBR's own `MultisigAgent` (MIT) acts as agent with 2-of-3 ML-DSA signatures, and the Asset Kit hybrid-holder compliance module only lets holders with a registered PQ key and identity receive it.
- Demo: A holds 50,000 and B 30,000 after agent actions. A forged second signature is refused, and a transfer to a holder without a PQ key is refused.

### 5.11 Post-quantum token moves and PQLock (v5)
- HarbrTestUSD accepts ML-DSA-authorised moves (`receiveWithPQAuth`, `transferPQ`). The controller, lockbox, buyer program and pool take funds through signed intents: `FundCredit`, `FundProgram`, `PayInvoice`, `PoolDeposit`, `PoolRedeem` and `TokenTransfer`.
- `PQLock` refuses classical `transfer`, `approve` and redemption from any account with a registered ML-DSA key. They revert with `UsePQRoute(account)`.
- Effect: a holder never needs an EVM window to move tokens, and even if one is open, a classically signed token move inside it reverts.

### 5.12 Nigeria e-invoice field and login
- An optional e-invoice reference (IRN) inside the sealed pack. It feeds the duplicate check and must be unique on its own. It is a format placeholder; no government API is called.
- Sign-In-With-QoreChain (QoreSign: hybrid secp256k1 + ML-DSA-87) for login and signed message proofs.
- Connecting a wallet is optional; QoreX is offered first, with official install links. Anyone can browse without a wallet.

### 5.13 Proof and safety
- **Fails closed:** if the post-quantum precompile is inactive or returns empty data, the contracts revert.
- **Naive registry control:** a deliberately weak registry (no fingerprint check) lets the same invoice be financed twice, while HARBR refuses it. Both are live and labelled.
- **Shared duplicate registry:** other lenders can check an invoice before financing it, through a public on-chain check and a hosted read-only MCP endpoint (`check_duplicate`). Invoice fields are hashed before they leave the lender's machine.
- **No single point of failure:** anyone can deliver a signed intent from their own account. The browser does it automatically when the relayer is down, and a tampered intent still reverts `BadSignature`.
- **Always on:**
  - the vault, relayer, MCP endpoint and a 5-hour window-renewal timer run on a VPS under systemd;
  - the app runs on Vercel;
  - it works at phone width (checked at 375 px). The QoreX dApp browser is untested.
- **Judge kit:** `npm run judge` checks the claims against the live chain and vault, with no keys, and prints PASS or FAIL. Every refusal is replayed with a historical `eth_call`.

## 6. Every refusal is a real on-chain revert

| Attempt | Refused with |
|---|---|
| Same invoice registered by a second lender | `DuplicateFingerprint` |
| Same invoice number split into $60k + $40k | `DuplicateInvoiceKey` |
| E-invoice reference reused under a new number | `DuplicateIrn` |
| Draw over the limit ($60k with $50k left; $65k at Shipped) | `OverLimit` |
| Forged buyer acceptance (signed by the exporter) | `BadSignature` |
| Intent changed after signing, any deliverer | `BadSignature` |
| Pool pull over the buyer limit, or with a carrier that isn't approved | `ExposureLimit` |
| New draw while a credit-note shortfall is open | `OverLimit(1, 0)` |
| Forged second signature for the ERC-3643 agent | `BadSignature` |
| Token transfer to a holder without a PQ key or identity | T-REX compliance |
| Classical token move from a keyed account (v5) | `UsePQRoute` |

Each one has its transaction hash in EVIDENCE.md and the demo run records under `deployments/demo-runs/`.

## 7. The web app

Light and dark modes, a remembered toggle, and phone-width layouts. Every figure is read from the contracts. The sidebar is grouped as follows:
- **Start here:** *Judge in 3 minutes* (`/judges`): four things to try, each saying what to press, what you should see and what it proves; plus the judge kit command, real vs simulated vs future, and a glossary.
- **Workspace:**
  - *Overview* (`/dashboard`): live totals (invoices on HARBR, lent out now, can still be borrowed, double financing blocked), the lifecycle of every obligation, recent invoices and exposure.
  - *My desk* (`/desk`): choose a party and see its to-do list and the sealed documents it can open.
  - *Trade assets* (`/assets`): every obligation, with *Verify in this browser* and *Try with one byte changed*.
- **Financing:** *Marketplace*, *Lender pool*, *Buyer programs*, *Credit profile* (record, tier, and *Share history with lender*).
- **Risk and compliance:** *Collateral* (limits recomputed in the browser), *Disputes*, and *Verify & evidence*. The last re-checks the 12 recorded refusals, the collateral limits and the settlement waterfall, and lets a visitor try to open a sealed pack (it fails).
- **Settlement:** *Payments & repayments*.
- **Explore:**
  - *Industries*.
  - *Live test lab* (`/lab`): one $100,000 cocoa invoice in 13 steps, each signed in the browser as the right party, with play-all and a transaction log.
  - *All scenarios* (`/scenarios`): the full guided list.
- **Settings:** *QoreX wallet* (`/try`: your own wallet as the exporter) and *Account*.
- The landing page (`/`) has the headline, an app preview, sections on documents, financing and privacy, and links to the judges page.

## 8. Demo scenarios (all run on Diana)

| # | Scenario | Result |
|---|---|---|
| 1 | Seal documents, register the $100k invoice; the carrier ships and the buyer accepts | Accepted, with tx hashes |
| 2 | Financier A opens the documents; an outsider tries | A reads them; the outsider fails |
| 3 | Financier B registers the same invoice | `DuplicateFingerprint` |
| 4 | Sealed offers from A and B; the exporter accepts A | Terms hash on chain |
| 5–6 | Draw $30k, then $60k, then $50k | $30k ok, $60k refused, $50k ok |
| 7 | Forged buyer confirmation | `BadSignature` |
| 8 | The buyer pays $100k | Lender $81,600 first, exporter $18,400, Paid |
| 9 | $65k at Shipped | Refused; $60k ok |
| 10 | Demo history to Tier 1 | Accepted limit $85k |
| 11 | Buyer program early payment | Supplier receives $49,260.28 |
| 12 | Pool funds a draw, repaid with a fee | A $100,599.99, B $50,299.99 |
| 13 | Pool pull above the buyer limit | `ExposureLimit` |
| 14 | Delivery, then a $10k credit note | Face $90k, shortfall $8k, new draws blocked |
| 15 | Dispute with sealed evidence, then resolved | Face $95k |
| 16 | 60/40 syndicate | A $36,720, B $24,480 |
| 17 | Auditor epoch keys | Rotation, signed batch |
| 18 | ERC-3643 participation token | Agent 2-of-3; forged signature and non-PQ holder refused |
| 19 | Split invoice; IRN reused | `DuplicateInvoiceKey`, `DuplicateIrn` |
| 20 | Wash-trading guard | One-buyer history does not reach Tier 1 |
| 21 | Committee removes the carrier | `ExposureLimit(carrierNotAllowed)` |
| 22 | Live default | Written off against the reserve first |
| 23 | Relayer down | Own account and another account deliver; a tampered intent reverts |

## 9. Q-Day drill (proof, not a claim)

We gave an attacker only the classical (secp256k1) key of a dedicated HARBR account holding 7.55 QOR and 1,000 hUSD. Where a post-quantum signature was needed, it used its own fresh ML-DSA and ML-KEM keys. On v5 (2 Dec 2026, 17:47 UTC) all **12 attacks were refused and $0 was lost**:
- sending QOR with a classical or wrong-key hybrid signature (QoreChain codes 20, 21);
- taking over the account's ML-DSA or ML-KEM key (code 234);
- opening its own EVM window;
- EVM sends and approvals with no window open;
- rebinding the account's encryption key, and an ML-DSA token transfer, both signed with the attacker's key (`BadSignature` on chain);
- racing the owner's legitimate open window (mined, but reverted `UsePQRoute`).

The first run on v4 found that window race (1,000 hUSD lost), and v5 is the fix. Both runs are documented in docs/QDAY_DRILL.md.

## 10. QoreChain integrations

| QoreChain technology | How HARBR uses it |
|---|---|
| QoreSeal (ML-KEM-1024 + X25519) | Documents, offers, summaries, history packs, dispute evidence, program terms, proof of delivery |
| KEM key registry (`MsgRegisterKEMKey`) | Recipient keys looked up on chain before encrypting |
| ML-DSA-87 + `pqcVerify` precompile (0x0A01) | Every confirmation, acceptance, draw, payment, token move, program, approval and committee action |
| `pqcKeyStatus` (0x0A02) | Identity key checks |
| QoreSeal `EpochKeyManager` / `sealBatch` | Auditor rotating group keys and signed totals |
| QoreSign | Login and signed message proofs |
| Asset Kit ERC-4626 vault | Lender pool |
| Asset Kit ERC-3643 path + hybrid-holder module | Participation token |
| Scoped EVM windows | Relayer limited to HARBR contracts; self-delivery windows scoped to one contract |
| `@qorechain/sdk` | Key registration, windows, chain reads |
| QoreX | Wallet connect in the app |
| QoreScan CBOM | Cryptography inventory report (docs/CBOM.md) |
| QCAI Contract Auditor | Run three times; every finding triaged with a regression test |
| Settlement token | hUSD (`HarbrTestUSD`): a labelled testnet token, 6 decimals, 1 hUSD = $1, no value |

## 11. Architecture and code

- **Contracts (Solidity 0.8.28, Foundry):** PQAuth, KeyBinding, ObligationRegistry, OfferBook, CollateralController, Lockbox, CreditHistory, BuyerProgram, HarbrPoolVault, PoolCommittee, PqHolderEligibility, DisclosureLog, HarbrTestUSD and the labelled NaiveInvoiceRegistry control. On top of those, MultisigAgent over T-REX for ERC-3643.
- **Packages (TypeScript):**
  - `@harbr/pq` for ML-DSA;
  - `@harbr/seal`, a QoreSeal wrapper with signed `HRBR` containers;
  - `@harbr/chain` for typed intents, ABIs and addresses;
  - `@harbr/demo`, the shared scenario flows and ledger reads.
- **Services:**
  - `apps/vault`, which accepts only signed envelopes and stores ciphertext;
  - `apps/relayer`, an intent API with scoped windows and window renewal;
  - `apps/mcp`, the read-only duplicate registry;
  - `apps/web`, a Next.js app.
- **Scripts:** deploy (v2 to v5), demo (all scenarios), judge, relay-self, seed-history, qday-drill, publish-cards and the evidence generators.
- **Tests:** `forge test` 191/191 on v5. TypeScript tests: pq 20, chain 22, seal 19, relayer 21 and vault 11 at the last full count. CI runs on every push.
- **Hosting:** VPS (nginx and systemd, restart always, a 5-hour window-renewal timer), with the app on Vercel.
- **Live v5 addresses (Diana):** ObligationRegistry `0x34b43669D54361E0969DCdf0b5A4Bc1fD77086D2`, CollateralController `0x95A5BBf132501DD55f502d484aEcd2322e28846D`, Lockbox `0x2e1D5D4183DCdbEE2102A9c8fe4337996A6C4621`, HarbrTestUSD `0x50575b19565EE9f00c354B0C4d1Dab138d6307Bd`, HarbrPoolVault `0x6d3E3979e9C70BD65b048c80038204400a7E4927`, BuyerProgram `0xc26010D1f1fAe9a47457C95D1cf91652EDB1E0b9`. The full list is in `deployments/diana.json` and DEPLOYMENTS.md.

## 12. Security model and honest limits

- Plaintext never leaves the browser. The vault, relayer, chain and logs see only ciphertext and hashes; this was grep-checked across the stores and logs.
- Every sensitive action needs the right party's post-quantum signature, single-use and time-limited. The relayer can neither fake nor block an action.
- Limits, stated openly in LIMITS.md and THREAT_MODEL.md:
  - QoreSeal hides content, not who sent what to whom or how large it is.
  - EVM transactions themselves are still classically signed today. HARBR's protection is that its contracts and the PQLock token check ML-DSA, not `msg.sender`.
  - The precompiles exist on testnet only.
  - Banks, carriers, KYC and e-invoice portals are simulated and labelled.
  - Approved buyer and carrier lists move trust to the pool committee.
  - There are no ZK proofs.
  - Asset Kit *native* modules are proposals; HARBR uses only the Asset Kit's EVM contracts.

## 13. Proof pack

- `npm run judge` (no keys), EVIDENCE.md (each requirement mapped to a tx hash or file), DEPLOYMENTS.md, `deployments/demo-runs/`.
- docs/QDAY_DRILL.md, docs/AUDIT.md (three QCAI runs), docs/CBOM.md, MESSAGE_FORMAT.md, THREAT_MODEL.md, LIMITS.md.
- A demo video (2:41) with an AI voice-over over real footage, and a cover image (docs/cover.png). The README shows screenshots, each with what it proves.
- AI_USAGE.md: how the build was done with Claude Code, phase by phase, including what the AI did not do.

## 14. Competition and what makes HARBR different

- **Veilbooks Desk** seals invoice and payroll amounts, with auditor views. HARBR is financing: confirmations, the duplicate guard, limits, programs and the pool.
- **QoreGuard and Veil** do sealed invoices with caps or a rollup bond. **CargoDeed** (Cross-VM) transfers cargo title with payment. HARBR finances the invoice; CargoDeed moves the goods' title.
- No other entry combines all of the following:
  - obligation lineage;
  - double-financing protection, including split invoices;
  - credit history that resists wash trading;
  - reverse factoring and a pooled lender market;
  - post-quantum token moves, tested by a Q-Day drill.

## 15. Category fit

- **Encrypted Apps requirements met:** ML-KEM-1024, registered recipient keys, ML-DSA key binding, and encryption and decryption only in the client.
- **Side awards it fits:** Best AI-Native Build, Q-Day Survivor (the drill), Top-Quality, Middle East & Africa (Nigeria e-invoicing and factoring context), People's Choice.

## 16. Future integration (not in this build)

Real e-invoicing portals (Nigeria and others), electronic bills of lading, bank and KYC integrations, mainnet, bridges, and privacy-preserving proofs of credit history.

## 17. Glossary

- **Obligation:** an invoice together with its confirmation history.
- **Advance rate:** the share of the invoice a lender will lend.
- **Reverse factoring:** suppliers paid early based on the buyer's credit.
- **Waterfall:** the order in which a payment is shared out.
- **ERC-4626:** the standard for vaults that issue shares.
- **ERC-3643:** the standard for permissioned tokens, where only verified holders can receive them.
- **First-loss reserve:** money set aside from fees that absorbs defaults before lenders do.
- **Relay-self:** delivering your own signed action to the chain without the relayer.
- **PQLock:** the token rule that keyed accounts can move tokens only with an ML-DSA signature.
- **Q-Day:** the day a quantum computer can break classical signatures such as ECDSA.
