# ⚓ HARBR: quantum-safe trade finance

[![ci](https://github.com/Stella112/harbr/actions/workflows/ci.yml/badge.svg)](https://github.com/Stella112/harbr/actions/workflows/ci.yml)

![HARBR: quantum-safe trade finance](docs/cover.png)

**Judges: open https://harbr-trade-finance.vercel.app/judges.** It takes 3 minutes in a browser, needs no keys or sign-up, and says what to press, what you should see and what it proves.

Small exporters wait 60–120 days to be paid. Lenders won't advance against their invoices because they can't trust the papers:
- the same invoice gets financed twice;
- buyers deny confirmations;
- sharing documents leaks prices to competitors.

**HARBR turns every invoice into a commercial obligation with lineage.**
- The seller signs it, and the carrier and buyer confirm it, all with **ML-DSA-87**, checked on chain.
- Its documents are sealed with **ML-KEM-1024** (QoreSeal) to only the parties who need them.
- An on-chain **collateral controller** decides how much can be borrowed against it and refuses anything over the limit.

The same rails also carry:
- buyer-backed early payment;
- a lender pool;
- a portable credit history;
- credit notes, disputes with sealed evidence and 60/40 split lending;
- auditor rotating group (epoch) keys;
- an ERC-3643 participation token for a financed receivable, with a 2-of-3 ML-DSA agent.

Built for the QoreChain Developer Fest "Build Before Q-Day" (Encrypted Apps). **QoreChain Diana testnet only** (chain 9800). MIT licence.

## What it looks like

Screenshots taken on 2 Dec 2026 from the live site and the QoreChain explorer (Diana testnet). Every transaction shown is real; the parties are fictional.

| | |
|---|---|
| ![Landing page](docs/screenshots/10-landing.jpg) | ![Live test lab, story complete](docs/screenshots/11-lab-story-complete.jpg) |
| **[The live site](https://harbr-trade-finance.vercel.app).** No sign-up: open it and press *Test it in 3 minutes*. | **Live test lab.** One $100,000 cocoa invoice is sealed, shipped, accepted, financed and paid. Each step is a transaction signed in your browser as that party. The lender is repaid $81,600 first and the exporter gets $18,400. |
| ![Duplicate refused on the explorer](docs/screenshots/12-explorer-duplicate-refused.jpg) | ![Outsider cannot open the sealed pack](docs/screenshots/13-outsider-cannot-open.jpg) |
| **Double financing refused on chain.** A second lender registers the same invoice and the contract reverts `DuplicateFingerprint`: [`0xf32006df…399685`](https://dashboard.qorechain.io/explorer/tx/0xf32006df3fbae078f6ae179925940e5e7eac45be171ceaee3e52aff468399685) (explorer: switch to Testnet). | **Sealed documents stay sealed.** Your browser makes its own ML-KEM key and tries to open a pack sealed to the financier. Result: `OPEN_FAILED / NOT_A_RECIPIENT`. The vault holds only ciphertext. |
| ![Verify in the browser](docs/screenshots/14-verify-in-browser.jpg) | ![Q-Day window race refused](docs/screenshots/15-qday-window-race-refused.jpg) |
| **Verify it yourself.** On *Trade assets*, the browser re-checks each ML-DSA signature and sealed document against the chain. *Try with one byte changed* makes every check fail. | **Q-Day drill, 12 of 12 attacks refused.** With only an account's stolen classical key, the attacker raced the owner's open window; the transfer reverted `UsePQRoute`: [`0x88609cf6…861481b`](https://dashboard.qorechain.io/explorer/tx/0x88609cf6177271d493cbceed06146fd7e20472711e2b3b7fa0165cb12861481b). Details: [docs/QDAY_DRILL.md](docs/QDAY_DRILL.md). |

## Try it in 5 minutes

**1. Check every claim against the live chain, with no keys:**

```bash
git clone --recurse-submodules https://github.com/Stella112/harbr && cd harbr
pnpm install && pnpm --filter "./packages/*" build
VAULT_URL=https://56.125.248.192.sslip.io/vault npm run judge   # prints PASS or FAIL for each claim
```

It re-proves each on-chain refusal by replaying the recorded transaction with `eth_call` at the block before it was mined. It also shows that a freshly generated key cannot open the sealed packs in the vault.

**2. Open the public evidence page:** `https://56.125.248.192.sslip.io/evidence`.
- Every scenario links to its transaction on the explorer.
- Press **"Try to open it in this browser"**: your browser makes its own ML-KEM key and fails to decrypt a sealed pack.

**3. Open the platform:** open **https://harbr-trade-finance.vercel.app** and press **Open the platform** (direct: `/dashboard`; mirror: `https://56.125.248.192.sslip.io/dashboard`; open to everyone, no login). The Overview shows figures read live from the v5 contracts: registered trade assets, outstanding and available financing, conflicting claims blocked, and the lifecycle of every obligation. From the sidebar:
- **Trade assets** lists every obligation; open one and press **Verify in this browser** to check its ML-DSA signatures and sealed documents yourself (or **Try with one byte changed** to watch every check fail);
- **Marketplace**, **Lender pool**, **Buyer programs**, **Credit profile**, **Collateral**, **Disputes** and **Payments & repayments** each show one part of the network from contract events;
- **Live test lab** (`/lab`) is the guided cocoa invoice story: pick a role, which signs you in with QoreSign, then press the step buttons 1 → 16. Each click signs in *your* browser and lands on Diana. All scenarios are at `/scenarios`.

**4. Try it as yourself (test):** open **/try**. Connect a browser wallet (any EIP-1193 wallet, via `@qorechain/evm`) or generate a test identity. Your wallet signs one message, and your browser derives your own ML-DSA-87 and ML-KEM-1024 keys from it. Claim testnet QOR to the qor1 address it shows (about 0.3 QOR covers the fees), then:
- register and bind your keys;
- seal and register your own $100k invoice;
- the demo carrier ships, Financier A offers and you accept, and the demo buyer accepts (your limit goes $60k → $80k);
- try to register the same invoice again and watch it revert `DuplicateFingerprint`.

It is labelled a **test identity**: browser wallets sign with classical secp256k1 only, so the identity's root is a classical signature (see [LIMITS.md](LIMITS.md)).

**Run it locally instead:**

```bash
cp .env.example .env   # add testnet demo mnemonics; never commit .env
pnpm --filter @harbr/vault start & pnpm --filter @harbr/relayer start &
npx tsx scripts/web-env.ts && pnpm --filter @harbr/web dev   # http://localhost:3210
npm run demo:diana                                           # headless: scenarios 1–18 on Diana
```

## How HARBR differs

HARBR is trade finance, not "sealed invoices".

| | HARBR |
|---|---|
| **Confirmations with lineage** | The carrier confirms shipment, then the buyer confirms delivery and acceptance. Both sign with ML-DSA-87 keys registered on chain. A forged acceptance reverts `BadSignature`. |
| **Double-financing guard** | A canonical, normalised invoice fingerprint (including the e-invoice IRN hash) can be registered once. A second registration reverts `DuplicateFingerprint`. A deliberately weak "naive registry" runs beside it and gets fooled. |
| **Sealed competing offers** | Financiers seal their terms to the exporter only and commit a hash on chain. The exporter opens them in its browser and accepts one. Losing offers stay sealed. |
| **On-chain collateral limit** | limit = Σ face × min(milestone rate 60% → 80% (+5% for Tier 1, ≤85%), offer rate) − outstanding. A draw above it reverts `OverLimit`. |
| **Lockbox waterfall** | The buyer pays the lockbox. The financier gets principal + fee first, then the exporter gets the rest, and the obligation is marked Paid once. |
| **Reverse factoring** | A buyer program at the buyer's rate: an irrevocable batch approval, then supplier early payment. |
| **Lender pool** | QoreChain Asset Kit ERC-4626 vault. Limits are set by a 2-of-3 ML-DSA committee. |
| **Portable credit history** | On-chain repayment record. Tier 1 earns a better advance rate. Details are shared by sealing a pack to a lender, with consent logged on chain. |
| **Credit notes and disputes** | A credit note (seller + buyer ML-DSA) cuts face value; the limit recalculates at once and a shortfall blocks new draws (`MarginShortfall`). The buyer opens a dispute with sealed evidence; only both parties together can resolve it. |
| **Split lending** | Two lenders share one invoice 60/40; the lockbox repays them pro rata. |
| **Participation token** | An ERC-3643 (T-REX) token for a financed receivable. Its agent is a 2-of-3 ML-DSA multisig, and only PQ-keyed holders are eligible. |
| **Disclosure tiers** | Full pack to the buyer and the accepted financier, a summary to bidders, totals to the auditor. The auditor's full-pack request is logged and fulfilled once. |

## How it works

```
 Exporter browser            Buyer / Carrier browsers         Financier browsers          Auditor
 ─────────────────           ────────────────────────         ──────────────────          ───────
 seal invoice (ML-KEM-1024)  open + verify (client)           seal offer → exporter       totals; full pack
 sign intents (ML-DSA-87)    sign Ship / Accept (ML-DSA-87)   sign PostOffer / fund        on logged request
        │                              │                              │
        ▼ ciphertext only              ▼ signed intents               ▼
   ┌──────────┐               ┌─────────────────┐   scoped EVM window (hybrid ML-DSA-signed)
   │  Vault   │ sha256 ids ─▶ │    Relayer      │ ───────────────────────────────────────────┐
   │ (HRBR    │               │ (allow-listed   │                                            ▼
   │ envelopes│               │  intents only)  │   QoreChain Diana · chain 9800
   │  only)   │               └─────────────────┘   ┌──────────────────────────────────────────────┐
   └──────────┘                                     │ PQAuth: pqcKeyStatus 0x0A02 + pqcVerify 0x0A01│
                                                    │ KeyBinding · ObligationRegistry · OfferBook   │
                                                    │ CollateralController · Lockbox · CreditHistory│
                                                    │ BuyerProgram · HarbrPoolVault (Asset Kit 4626)│
                                                    │ PoolCommittee (2-of-3) · DisclosureLog        │
                                                    │ NaiveInvoiceRegistry (weak) · ERC-3643 + agent│
                                                    └──────────────────────────────────────────────┘
```

1. **Identity.** Each party has an ML-DSA-87 identity key and an ML-KEM-1024 key. Both are registered on QoreChain (MsgRegisterPQCKeyV2, MsgRegisterKEMKey). `KeyBinding` stores the party's ML-DSA signature over the KEM key hash, with an expiry. Clients refuse to seal to a missing, expired or stale binding.
2. **Documents.** They are sealed in the browser with QoreSeal (hybrid ML-KEM-1024 + X25519) and wrapped in an ML-DSA-signed `HRBR` container. The vault stores the ciphertext; only `sha256(container)` goes on chain.
3. **Every action is an ML-DSA-87-signed intent**, relayed through an EVM window scoped to HARBR's contracts. Contracts read the signer's key from the chain (`pqcKeyStatus`) and verify with `pqcVerify`. `msg.sender` is never used for authorisation, and an inactive precompile fails closed.
4. **Money moves in hUSD**, a testnet token with no value that stands in for fUSD (6 decimals, 1 hUSD = $1), with exact integer-cent maths.

Formats: [MESSAGE_FORMAT.md](MESSAGE_FORMAT.md) · threats: [THREAT_MODEL.md](THREAT_MODEL.md) · limits: [LIMITS.md](LIMITS.md) · evidence: [EVIDENCE.md](EVIDENCE.md) · crypto inventory: [docs/CBOM.md](docs/CBOM.md).

## Demo scenarios (all live on Diana)

| # | Scenario | Result on chain |
|---|---|---|
| 1 | Exporter seals docs, registers the $100k cocoa invoice; carrier ships, buyer accepts | Shipped (60%) → Accepted (80%) |
| 2 | Financier A opens the docs; an outsider tries | A decrypts in the browser; outsider `NOT_A_RECIPIENT` |
| 3 | Financier B registers the same invoice | **reverts** `DuplicateFingerprint`; the naive registry finances it twice |
| 4 | Sealed offers from A and B; exporter accepts A | terms hash on chain |
| 5 | Draw $30k, then $60k | $30k ok; $60k **reverts** `OverLimit(60000, 50000)` |
| 6 | Draw $50k | ok; limit fully used |
| 7 | Forged buyer acceptance | **reverts** `BadSignature` |
| 8 | Buyer pays $100k into the lockbox | financier $81,600 first, exporter $18,400, Paid |
| 9 | Draw $65k at Shipped | **reverts** `OverLimit(65000, 60000)`; $60k ok |
| 10 | Exporter reaches Tier 1 after labelled demo history | Accepted limit $85,000 |
| 11 | Buyer program at 9%: early payment on a $50k invoice due in 60 days | supplier receives **$49,260.28** (its own 18% offer would cost $1,479.45 vs $739.72) |
| 12 | Pool (A $100k, B $50k) funds a $50k draw at a 2% fee | $100 of the fee to the first-loss reserve (v4); A redeems **$100,599.99**, B **$50,299.99** |
| 13 | Pool pull above the buyer exposure limit | **reverts** `ExposureLimit("buyer", 50000, 40000)` |
| 14 | Carrier confirms delivery; $10k credit note on a $100k invoice with $80k drawn | face $90k; `MarginShortfall` $8k; new draws refused until cured |
| 15 | Buyer opens a dispute with sealed evidence; seller and buyer resolve it together | obligation leaves the limit; resumes with a $5k adjustment |
| 16 | $60k draw split 60/40, repaid at a 2% fee | A funds $36,000, B $24,000; A gets **$36,720**, B **$24,480** |
| 17 | Auditor group keys: AUDITOR_B removed at rotation | B reads epoch-1 totals, fails on epoch 2 (client-side) |
| 18 | ERC-3643 participation token, 2-of-3 ML-DSA agent | mint with 2 signatures; forged signature **reverts** `BadSignature`; non-eligible holder refused |
| 19 | v4: the same invoice number split into $60k + $40k; an IRN reused under a new number | **reverts** `DuplicateInvoiceKey`; **reverts** `DuplicateIrn` |
| 20 | v4: credit-history wash trading | Tier 1 needs ≥2 distinct allowed buyers; a supplier paid only by one buyer stays Tier 0 |
| 21 | v4: the committee removes a carrier | a pool draw for its shipment **reverts** `ExposureLimit("carrierNotAllowed")`; restored → ok |
| 22 | v4: a pool-financed invoice is never paid | Overdue → Defaulted (anyone can mark); `writeOff` takes the first-loss reserve first |
| 23 | v4: the relayer is down | the exporter's own account delivers its signed registration; a tampered intent sent that way **reverts** `BadSignature`; another account delivers the exporter's intent (relay-self) |

All transaction hashes: [EVIDENCE.md](EVIDENCE.md) and [DEPLOYMENTS.md](DEPLOYMENTS.md).

## Built and live on testnet
- **Contracts on Diana** (addresses in [DEPLOYMENTS.md](DEPLOYMENTS.md)): KeyBinding (with expiry), ObligationRegistry (milestones, delivery, credit notes, disputes, overdue/default), OfferBook (single and syndicated), CollateralController, Lockbox, CreditHistory, BuyerProgram, HarbrPoolVault (Asset Kit ERC-4626), PoolCommittee (2-of-3 ML-DSA), PqHolderEligibility, DisclosureLog, NaiveInvoiceRegistry (weak control), HarbrTestUSD (testnet token, no value; v5 adds ML-DSA-authorised transfers and refuses classical moves from keyed accounts).
- **v4 limitation fixes (live):** split-invoice and IRN uniqueness, Tier 1 only from ≥2 committee-allowed buyers, committee-approved carriers for pool lending, a first-loss reserve (10% of pool income) that absorbs defaults first, and no single point of failure in the relayer (relay-self). Scenarios 19–23; details in [LIMITS.md](LIMITS.md).
- **The relayer can't block anyone (relay-self, as in BRONT):** contracts check the ML-DSA signature, never the sender, so if the relayer is down the browser delivers the same signed intent from the signer's own account (own scoped window). The dashboard's "My account" switch does it on purpose; [`scripts/relay-self.ts`](scripts/relay-self.ts) does it from the command line (`submit <intent.json> --as=ROLE`).
- **Shared duplicate registry for other lenders:** the public `checkDuplicate` view and a read-only MCP server ([apps/mcp](apps/mcp/src/server.ts), tool `check_duplicate`), hosted at **`https://56.125.248.192.sslip.io/mcp`** (`claude mcp add --transport http harbr https://56.125.248.192.sslip.io/mcp`) or local (`claude mcp add harbr -- node apps/mcp/dist/server.js`). Invoice fields are hashed locally; only hashes reach the chain.
- **ERC-3643 participation token:** the T-REX suite (unmodified, GPL-3.0) deployed on Diana through the Asset Kit, with HARBR's MIT `MultisigAgent` (2-of-3 ML-DSA) as agent and the Asset Kit hybrid-holder compliance module.
- **Platform web app:** Overview, per-role workspaces (`/desk?as=ROLE`), trade asset registry, marketplace, collateral, disputes, settlement, industries and account pages. Every figure is a contract read or event; nothing is example data. Signature, document, refusal, collateral and waterfall checks run in the visitor's browser against the public chain and vault.
- **9 parties** with on-chain ML-DSA-87 and ML-KEM-1024 keys, bound in KeyBinding.
- **Client-side** sealing, opening, signing, auditor epoch keys, QoreSign login and QoreSign message proofs.
- **Try it as yourself (`/try`, test):** a visitor's own identity, derived in the browser from a wallet signature (or generated), registers its keys on chain, binds them, registers its own invoice and sees the double-financing refusal. Tested end to end on Diana from the browser.
- **Services:** relayer with a scoped window and vault storing ciphertext only, on a VPS with systemd units and a 5-hour window-renewal timer ([deploy/vps](deploy/vps)). Web app on Vercel with the VPS as mirror.
- **Tests and checks:**
  - `forge test` 182 green (contracts) and 7 (erc3643);
  - TypeScript 93 tests: pq 20, seal 19, chain 22, vault 11, relayer 21;
  - judge kit: PASS or FAIL per claim against the live chain;
  - CI on every push;
  - QoreScan CBOM ([cbom.json](cbom.json)).
- **Contract Auditor runs** ([docs/AUDIT.md](docs/AUDIT.md), [docs/audit](docs/audit)).

## Future integration (not live; proposals or out of scope)
- **Asset Kit *native* modules** (asset, identity, compliance, settlement): proposals only, not on any QoreChain network. HARBR uses the Asset Kit's **EVM** contracts (ERC-4626 vault adapter, ERC-3643 deployment, hybrid-holder guard and module), which work today.
- Real e-invoicing (the IRN is a **format placeholder**), eBL networks, banks, KYC and fiat rails: out of scope.
- Mainnet: QoreSeal reaches mainnet only from v3.2.5.
- **Insurer workspace:** HARBR has no insurer party or contract. Trade credit insurance appears on the Industries page only as a potential application ([IDEAS.md](IDEAS.md)).
- **Industries page:** lists sectors where HARBR's features would apply. There are no commercial integrations; every party on testnet is fictional.

## QoreSeal limits, stated honestly
- **It hides contents, not metadata.** Who sealed to whom, sizes and timing are visible, and HARBR's disclosure log is public by design.
- **It cannot compute on encrypted data.** Limits use the public face amount; documents and offer terms stay sealed.
- **QoreSeal does not sign envelopes**, so HARBR signs each one with ML-DSA-87 and checks it against the sender's on-chain key before decrypting.
- **EVM transactions themselves are classically signed** (secp256k1). HARBR's authorisation is ML-DSA-87 at the app level. See [LIMITS.md](LIMITS.md).

## Why now (context from the build brief)
- MonetaGo-style duplicate-financing checks exist in banking (over $1 trillion in verifications), but they are closed and not quantum-safe.
- Nigeria made e-invoicing mandatory from 1 July 2026, and its Senate passed a factoring bill on 10 June 2026. HARBR's optional IRN field (a format placeholder) and the fictional Nigerian supplier in the demo show where it fits.

## Kits and credits
| Kit / project | Used for |
|---|---|
| `@qorechain/qoreseal` 0.1.0 | ML-KEM-1024 (+X25519 hybrid) sealing and opening, recipient cards, KEM key lookups, `EpochKeyManager` / `sealBatch` for auditor group keys |
| `@qorechain/pqc` 0.2.3 | ML-DSA-87 signing and verification in the client |
| `@qorechain/sdk` 0.14.0 | Unified accounts, PQC and KEM key registration, EVM authorisation windows |
| `@qorechain/evm` 0.14.0 | Browser-wallet connection on `/try` (EIP-1193 / EIP-6963 discovery, add the Diana network, sign the identity message) |
| `@qorechain/qoresign` 0.2.0 | Sign-In-With-QoreChain (hybrid secp256k1 + ML-DSA-87) for the web app, and signed message proofs on the profile page |
| QoreChain Asset Kit (`qorechain-asset-kit`, Apache-2.0) | `QoreChainRwaVault` ERC-4626 adapter, vendored unchanged and subclassed by `HarbrPoolVault` |
| QoreChain Asset Kit ERC-3643 path (`erc3643/lib/qorechain-asset-kit` @7b12e4d) | T-REX v4.1.6 and ONCHAINID (Tokeny, **GPL-3.0**, unmodified, kept in their own submodule) plus `QoreChainHybridHolderGuard` / `Module` (Apache-2.0). HARBR's `MultisigAgent` (MIT) talks to them only through a minimal interface. See [erc3643/LICENSE-NOTICE.md](erc3643/LICENSE-NOTICE.md). |
| OpenZeppelin Contracts v5.5.0 (MIT) | ERC-20 / ERC-4626 base of the Asset Kit vault |
| `@qorechain/qorescan` 0.1.0 | CycloneDX 1.6 CBOM |
| QoreChain Contract Auditor | Two-stage AI security audit |
| QoreChain EVM precompiles `pqcVerify` (0x0A01), `pqcKeyStatus` (0x0A02) | On-chain ML-DSA-87 checks |
| **RedZone** by @ponram06 ([project](https://build.qorechain.io/p/redzone), [repo](https://github.com/ponram06/redzone)) | The *pattern* of a relayer that submits ML-DSA-signed actions through a scoped window without trusting `msg.sender`. Pattern only, no code copied. |
| Foundry, viem, Next.js, vitest | Tooling |

## Audit
[docs/AUDIT.md](docs/AUDIT.md):
- **Stage 1** (1 Dec, [PDF](docs/audit/2026-12-01-stage1.pdf), 72/100, 5 findings): every finding triaged, with 8 regression tests; no code change was needed.
- **Stage 2** (1 Dec, [PDF](docs/audit/2026-12-01-stage2.pdf), 72/100, 6 findings, run on the v2 contracts): 4 handled in code or false positives, with 6 regression tests; 1 denial-of-service nuance documented as an accepted risk (programId squatting); no code change needed.

- **Stage 3** (2 Dec, [PDF](docs/audit/2026-12-02-stage3-v4.pdf), 65/100, 7 findings, run on the live v4 contracts): 2 by design (signature-authorised draws, no admin key), 4 not applicable or already handled, 1 false positive, with 15 regression tests; no code change needed.

The Contract Auditor is an AI tool, so these reports are an aid, not a formal audit.

## Repository
`contracts/` (Foundry) · `erc3643/` (participation token, Foundry) · `packages/{pq,seal,chain,demo}` · `apps/{vault,relayer,web}` · `scripts/` (deploy, keys, demo runner, judge) · `deploy/vps` · `fixtures/` (fictional cocoa invoice, simulated bill of lading) · `docs/`.

Build log: [BUILD_LOG.md](BUILD_LOG.md) · AI usage: [AI_USAGE.md](AI_USAGE.md) · open questions: [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md).

*All parties, invoices and goods are fictional. hUSD is a testnet token with no value. Testnet demo keys only.*
