# HARBR — Trade Finance Network

Where global trade meets trusted capital. Full description, version 3 (2 Dec 2026): version 2 (30 Nov) updated to match the live v4 build. Category: Encrypted Apps, QoreChain Developer Fest "Build Before Q-Day". Builder: Maris (Stella112).

> **What changed from version 2** (each item is live on Diana testnet; see LIMITS.md and EVIDENCE.md):
> - Duplicate check: also by seller + buyer + invoice number (split invoices), and by the e-invoice reference (IRN) on its own (4.3, 5.1, 5.7).
> - Credit history: Tier 1 needs on-time payments from at least 2 committee-approved buyers (5.4).
> - Pool: approved carriers, a 10% first-loss reserve, and new withdrawal numbers ($100,599.99 / $50,299.99) (5.6).
> - Relayer: anyone can deliver a signed action from their own account; the browser does it automatically if the relayer is down (4.8, 5.8, 8).
> - Shared duplicate registry: a public on-chain check and a hosted read-only MCP endpoint for other lenders (5.8).
> - QCAI audit: a third run on the live v4 contracts (7 findings, none needing a code change, 15 regression tests).
> - The "optional extras" are all built (5.9). The settlement token is hUSD, a labelled test token (5.6, 6).

## 1. Summary

HARBR turns every export invoice into a commercial obligation with a verified history: signed by the exporter, confirmed by the carrier when goods ship and by the buyer when goods are accepted, each with post-quantum ML-DSA signatures. All documents and offers are encrypted in the browser with ML-KEM-1024 to only the parties who need them. An on-chain collateral controller decides how much an exporter can borrow and refuses anything over the limit. HARBR blocks the same invoice being financed twice (even when it is split into parts), builds a portable credit history that can't be gamed with a friendly buyer, lets big buyers get their suppliers paid early at the buyer's cheaper rate, and runs a lender pool on QoreChain's Asset Kit vault with a first-loss reserve.

## 2. The problem

- Exporters wait 60 to 120 days to be paid, and small exporters cannot get affordable loans against those invoices.
- Lenders cannot trust the papers. The same invoice gets financed by two lenders; buyers deny confirmations; documents are forged.
- Sharing documents leaks business secrets. Prices, buyers and margins end up in many inboxes.
- Small exporters have no credit history lenders accept, especially in markets like Nigeria.
- Trade records live for years, so classical signatures on them are a long-term quantum target.
- Real-world context: duplicate-financing checks run by MonetaGo have covered over $1 trillion in verifications; Nigeria's Senate passed a factoring bill on 10 June 2026, and e-invoicing became mandatory there from 1 July 2026.

## 3. Who uses HARBR

| Role | What they do |
|---|---|
| Exporter (seller/supplier) | Registers invoices, seals documents, accepts offers, borrows, builds credit history |
| Buyer (importer) | Confirms acceptance, pays into the lockbox, runs buyer programs, raises disputes |
| Carrier | Confirms shipment and delivery |
| Financier (lender) | Reads sealed documents, makes sealed offers, funds draws, deposits into the pool |
| Pool committee | Sets the pool's risk limits, allowed buyers and approved carriers with 2-of-3 signatures |
| Auditor | Receives totals-only views, full pack on logged request |

## 4. How it works, end to end

1. **Keys and binding.** Every party has an ML-DSA-87 identity key and an ML-KEM-1024 encryption key. The encryption key is registered on QoreChain and bound to the identity with a signature and an expiry date.
2. **Sealed documents.** In the exporter's browser, the invoice and bill of lading are encrypted with QoreSeal to the buyer, chosen financier and auditor, and the envelope is signed. Only ciphertext goes to storage; only its hash goes on-chain.
3. **Register the obligation.** A canonical fingerprint of the invoice (seller, buyer, invoice number, amount, currency, date, and the e-invoice reference if present) is checked on-chain, together with an invoice key (seller, buyer and invoice number, without the amount) and the e-invoice reference on its own. The same invoice registered twice, or split into parts, is refused.
4. **Milestones.** The carrier signs shipment: the exporter can borrow 60%. The buyer signs acceptance: 80%.
5. **Sealed offers.** Financiers send offers sealed to the exporter only; the exporter accepts one with a signature.
6. **Borrow.** The collateral controller allows draws up to the limit and refuses the rest.
7. **Pay.** The buyer pays into a lockbox. The lender is repaid principal plus fee first, the exporter gets the rest, the credit history updates.
8. **Relayer.** A relayer submits signed actions through a scoped EVM window; it cannot fake any of them, and it cannot block them either: the contracts check the signature, not the sender, so if the relayer is down the user's browser delivers the same signed action from the user's own account.

## 5. Features

### 5.1 Core
- Identity and key binding with expiry; the app refuses to encrypt to an expired or unbound key.
- Sealed document vault: browser-side encryption, signed envelopes, ciphertext-only storage, outsiders cannot open.
- Obligation Registry: lineage from exporter signature to carrier and buyer confirmations; status only moves forward.
- Double-financing guard with normalised fingerprints ("INV-001 " and "inv-001" are the same), plus split-invoice and e-invoice-reference checks.
- Sealed competing offers with exporter acceptance on-chain.
- Collateral controller with the worked example: $100,000 invoice at 80% gives $80,000; with $30,000 drawn, $60,000 is refused and $50,000 succeeds.
- Lockbox waterfall: lender first, exporter second, paid exactly once.

### 5.2 Disclosure tiers
- Full pack to the buyer and the accepted lender.
- Summary (amount, due date, status) to other bidding lenders.
- Totals-only to the auditor, with the full pack on request, logged on-chain.

### 5.3 Advance rate rises with shipment
- Shipped (carrier signature): 60%. Accepted (buyer signature): 80%. The lender's offer rate can cap it lower.
- Example: $100,000 cocoa invoice gives $60,000 at shipment ($65,000 refused), then $80,000 at acceptance.

### 5.4 Portable credit history
- The chain records for each exporter and buyer: on-time payments, late payments and days late, defaults, disputes, volume paid, first and last activity.
- Tier 1 (at least 3 on-time payments from at least 2 different committee-approved buyers, no defaults) adds 5 points to the advance rate, capped at 85%. A default drops back to Tier 0. Payments from a buyer the exporter controls don't count, so the history can't be faked.
- Public record is numbers only. The exporter can share invoice details with a chosen lender as a sealed pack; that sharing is logged as consent.
- Demo history is made of real testnet transactions, clearly labelled.

### 5.5 Buyer-backed early payment (reverse factoring)
- A big buyer and a lender sign a program (rate, limit, maximum tenor); terms sealed to buyer, lender, auditor.
- The buyer approves a batch of supplier invoices as irrevocable payables in one signed transaction.
- Suppliers request early payment and are paid face value minus a discount at the buyer's rate.
- Example: $50,000 due in 60 days at 9% gives $49,260.28 today (cost $739.72), against $1,479.45 at the supplier's own 18%.
- At maturity the buyer pays into the lockbox; late payment counts against the buyer's record. Each supplier sees only its own deals in the app.

### 5.6 Lender pool on Asset Kit
- Lenders deposit hUSD (a labelled test token; faucet fUSD could not be converted to a token on Diana) into an ERC-4626 vault from QoreChain's Asset Kit and receive shares.
- The pool funds draws and early payments automatically; repayments and fees raise the share value.
- A 2-of-3 ML-DSA committee sets limits per exporter, per buyer, per draw, the allowed buyers and the approved carriers. Breaches revert.
- 10% of fee income goes to a first-loss reserve; when an obligation defaults, its write-off takes the reserve first, then lenders.
- Withdrawals are limited to idle money, as in a real credit pool.
- Example: $100,000 and $50,000 deposited, $1,000 in fees earned ($100 to the reserve), withdrawals of $100,599.99 and $50,299.99.

### 5.7 Nigeria e-invoice field and login
- Optional e-invoice reference (IRN) inside the sealed pack, included in the duplicate check and unique on its own; a format placeholder, no government API.
- Sign-In-With-QoreChain (QoreSign) for login.

### 5.8 Proof and safety
- Fails closed if the post-quantum check is inactive.
- Naive registry control: a deliberately weak registry lets the same invoice be financed twice; HARBR refuses it. Both live.
- Shared duplicate registry for other lenders: a public on-chain check and a hosted read-only MCP endpoint (`check_duplicate`); invoice fields are hashed before they leave the lender's machine.
- No single point of failure in the relayer: anyone can deliver a signed action from their own account (relay-self), automatically in the browser when the relayer is down.
- Always on: vault, relayer, MCP endpoint and window renewal on a VPS; app on Vercel; works on phones (checked at 375 px; the QoreX dApp browser is untested).
- Judge kit: npm run judge PASS/FAIL against the live chain, EVIDENCE.md, "Try it in 5 minutes".
- Docs and CI: threat model, honest limits, signed message format; tests on every push; QCAI audit run three times (two stages on v2, a third on the live v4 contracts), every finding triaged with a regression test.

### 5.9 Also built
- Credit notes reduce face value; shortfalls block new draws. Disputes with sealed evidence remove the invoice from the limit until both sides resolve. Overdue and default marking with history updates.
- Two lenders splitting one invoice, for example 60/40, with pro-rata repayment ($60,000 draw, 2% fee: $36,720 and $24,480 back).
- Auditor rotating group keys, then an Asset Kit ERC-3643 participation token with a 2-of-3 controlled agent.

## 6. QoreChain integrations

| QoreChain technology | How HARBR uses it |
|---|---|
| QoreSeal (ML-KEM-1024 + X25519) | Documents, offers, summaries, history packs, dispute evidence, buyer program terms |
| KEM key registry (MsgRegisterKEMKey) | Recipient keys looked up on-chain before encrypting |
| ML-DSA-87 + pqcVerify (0x0A01) | Every confirmation, acceptance, draw, program, approval and committee action |
| pqcKeyStatus (0x0A02) | Identity key checks |
| Key binding contract | Encryption key tied to identity, with expiry |
| QoreSign | Login and message proofs |
| Asset Kit ERC-4626 vault | Lender pool |
| Asset Kit ERC-3643 | Participation token for a financed receivable |
| Scoped EVM windows | Relayer limited to HARBR contracts; self-delivery windows scoped to one contract |
| @qorechain/sdk | Key registration, chain reads |
| QoreScan CBOM | Cryptography inventory report |
| QCAI audit (three runs) | Run, fix, run again; a third run on the live v4 contracts needed no code change |
| Test token | hUSD, a labelled simulated test token (6 decimals, 1 hUSD = $1) |

## 7. Architecture

- **Contracts:** PQAuth, KeyBinding, ObligationRegistry, OfferBook, CollateralController, Lockbox, CreditHistory, BuyerProgram, HarbrPoolVault with PoolCommittee, DisclosureLog, labelled NaiveInvoiceRegistry control.
- **Off-chain:** ML-DSA package, QoreSeal wrapper, ciphertext vault (envelopes only, signature checked), relayer with an own-account fallback and a relay-self CLI, read-only MCP duplicate registry, Next.js app with landing page, role switcher, pool, program and profile pages, judge script.
- **Hosting:** VPS with systemd, app on Vercel.

## 8. Security model and honest limits

- Plaintext never leaves the browser; servers, relayer, chain and logs see only ciphertext and hashes.
- Every sensitive action needs the right party's post-quantum signature, single-use and time-limited. The relayer can neither fake nor block an action.
- Limits stated openly: QoreSeal hides content, not who sent what to whom or sizes; EVM transactions are classically signed today; precompiles are testnet-only; banks, carriers, KYC and e-invoice portals are simulated and labelled; approved buyer and carrier lists move trust to the pool committee; no ZK.

## 9. Demo (3 minutes)

1. Exporters wait 90 days; lenders can't trust the papers.
2. Sealed docs; buyer and carrier sign; an outsider can't open them.
3. Double financing blocked (also when split); naive registry fooled.
4. Limit rises from shipment to acceptance; over-limit refused.
5. Credit history unlocks a better rate.
6. Buyer program pays a supplier early at the buyer's rate.
7. Pool funds it; repayment raises share value.
8. npm run judge all PASS.

Every refusal shows its tx hash.

## 10. Competition and what makes HARBR different

- Veilbooks Desk seals invoice and payroll amounts with auditor views. HARBR is financing: confirmations, duplicate guard, limits, programs, pool.
- QoreGuard and Veil do sealed invoices with caps or a rollup bond; CargoDeed (Cross-VM) transfers cargo title with payment. HARBR finances the invoice; CargoDeed moves the goods' title.
- No other entry combines obligation lineage, double-financing protection, credit history, reverse factoring and a pooled lender market.

## 11. Category fit and prizes

- Encrypted Apps requirements met: ML-KEM-1024, registered recipient keys, ML-DSA key binding, client-side encryption and decryption. Prizes $1,500 and $750.
- Side awards: Best AI-Native Build ($500), Top-Quality ($250 each), Middle East & Africa ($200), People's Choice (up to $500).
- Submission: public MIT repo with fest-period commits and the Build GitHub App, kits credited, deployments with tx hashes, qor1 addresses, video up to 3 minutes, 16:9 cover.

## 12. Future integration (not in this build)

Real e-invoicing portals (Nigeria and others), electronic bills of lading, bank and KYC integrations, mainnet, bridges, privacy-preserving proofs of credit history.

## 13. Glossary

- **Obligation:** an invoice with its confirmation history.
- **Advance rate:** share of the invoice a lender will lend.
- **Reverse factoring:** suppliers paid early based on the buyer's credit.
- **Waterfall:** order in which a payment is shared out.
- **ERC-4626:** standard for vaults that issue shares.
- **First-loss reserve:** money set aside from fees that absorbs defaults before lenders do.
- **Relay-self:** delivering your own signed action to the chain without the relayer.
