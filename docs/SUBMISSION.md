# Submission form — ready to paste

Fields for https://build.qorechain.io (New project). Maris submits; nothing here is sent automatically.

## Name
HARBR

## Tagline
Quantum-safe trade finance: sealed trade documents, post-quantum confirmations and on-chain credit limits, so no invoice is financed twice.

## Category
Encrypted Apps

## Description
Small exporters wait 60–120 days to be paid, and lenders won't advance cash against their invoices because they can't trust the papers: the same invoice gets financed twice, buyers deny confirmations, and sharing documents leaks prices to competitors. Trade records also live for years, which makes classical signatures on them a long-term quantum target.

HARBR turns every export invoice into a commercial obligation with a verified history. The exporter signs it, the carrier confirms shipment and delivery, and the buyer confirms acceptance, each with ML-DSA-87 signatures checked on chain. Invoices, bills of lading, offers, dispute evidence and history packs are encrypted in the browser with QoreSeal (ML-KEM-1024 + X25519) to only the parties who need them; servers and the chain see only ciphertext and hashes.

On chain, HARBR:
- refuses an invoice that is already registered: by normalised fingerprint, by seller + buyer + invoice number (so splitting one invoice into $60k + $40k fails), and by Nigerian e-invoice IRN; any lender can query the same check through a public view and a read-only MCP server;
- raises the advance rate with milestones (60% at shipment, 80% at acceptance, 85% for exporters with on-time payments from at least two approved buyers) and refuses any draw over the limit;
- repays the lender first and the exporter second through a lockbox, and builds a portable credit history;
- lets a large buyer get its suppliers paid early at the buyer's cheaper rate (reverse factoring: $50,000 due in 60 days at 9% pays $49,260.28 today);
- runs a lender pool on QoreChain's Asset Kit ERC-4626 vault, with risk limits, approved buyers and approved carriers set by a 2-of-3 ML-DSA committee, and a first-loss reserve (10% of fees) that absorbs a default before lenders do;
- never depends on one server: if the relayer is down, the browser delivers the same signed action from the user's own account;
- handles credit notes, disputes with sealed evidence, two lenders splitting one invoice, rotating auditor group keys, and an ERC-3643 participation token whose agent needs 2 of 3 ML-DSA signatures.

Everything runs on QoreChain Diana testnet. Every refusal shown is a real on-chain revert, and `npm run judge` re-checks every claim against the live chain (34/34 PASS). Try it as any fictional party on the demo, or as yourself on /try by connecting QoreX or another browser wallet.

Honest limits: QoreSeal hides content, not who sent what to whom; amounts registered on chain are public; EVM transactions are classically signed (HARBR's authorisation is ML-DSA-87 at the app level); banks, carriers, KYC and e-invoice portals are simulated and labelled; hUSD is a labelled test token.

## How it's made
**Architecture.** Solidity contracts (Foundry): PQAuth, KeyBinding, ObligationRegistry, OfferBook, CollateralController, Lockbox, CreditHistory, BuyerProgram, HarbrPoolVault (Asset Kit ERC-4626), PoolCommittee, DisclosureLog, a deliberately weak NaiveInvoiceRegistry as a control, and an ERC-3643 MultisigAgent over the Asset Kit's T-REX deployment. TypeScript packages for ML-DSA intents, the QoreSeal wrapper and chain calls; a ciphertext-only vault; a relayer; a Next.js app with demo, pool, program, profile, evidence and "try with your wallet" pages. The vault and relayer run on a VPS under systemd with a timer that renews the EVM window every 5 hours; the app is on Vercel.

**Kits and network features.**
- `@qorechain/qoreseal`: client-side sealing, recipient cards, the KEM key registry, epoch (group) keys and batches.
- `@qorechain/pqc`: ML-DSA-87 in the browser.
- `@qorechain/sdk`: unified accounts, hybrid-signed Cosmos transactions, PQC key registration with proof of possession, ML-KEM key registration, EVM windows.
- `@qorechain/qoresign`: Sign-In-With-QoreChain and signed message proofs.
- `@qorechain/evm`: browser-wallet connection (EIP-6963; QoreX listed first).
- Asset Kit (Solidity): the ERC-4626 vault adapter and the ERC-3643 path with the hybrid-holder compliance module.
- QoreScan: CycloneDX CBOM.
- The `pqcVerify` (0x0A01) and `pqcKeyStatus` (0x0A02) precompiles check every signature on chain, failing closed. A relayer submits signed intents through an EVM window scoped to HARBR's contracts and cannot forge any of them.

**What was hard.**
- Foundry cannot run QoreChain's precompiles, so unit tests mock them and live tests prove the real path on Diana.
- Every EVM sender needs a registered post-quantum key and a window, scoped windows refuse contract creation, and the chain bills at least half the gas limit, so the relayer estimates gas tightly and deploys use separate unscoped windows.
- Faucet fUSD could not be converted to an ERC-20 on Diana, so HARBR settles in a labelled test token (hUSD).
- The gas estimator failed on the T-REX factory deployment; explicit gas worked.
- Browser wallets sign only secp256k1, so /try derives the visitor's ML-DSA and ML-KEM keys from one wallet signature and labels it a test identity.
- Testing against a live testnet meant handling RPC limits (10,000-block log queries) and transient errors safely: every intent carries a nonce, so retries can't double-spend.

**Quality.** 182 + 7 Foundry tests, 93 TypeScript tests, CI on every push, three QoreChain Contract Auditor runs with every finding triaged, a threat model, an honest LIMITS.md, a signed message-format spec, and EVIDENCE.md mapping every claim to a transaction. Built with Claude Code; see AI_USAGE.md.

## Links and addresses
- **Public GitHub repository:** https://github.com/Stella112/harbr
- **Video:** *(Maris: your link, 3 minutes or less)*
- **Demo:** https://harbr-trade-finance.vercel.app
- **Testnet addresses** (up to 5; chosen to cover the most on-chain features):
  ```
  qor1mtt5l9r6wmpsm6j24d5ujkl4dchanlttg5m74l
  qor1he3e8ka2676fs5rfv40nxv5rxpryraa8wapfku
  qor14yqk09nvx07q5ftz9q5g78t37hmhscjtsyqrfv
  qor140vq6vzsfk0j9gqksjrck5kxre397299svvahr
  qor16l52a7ezkus9qhnnxms5fq555k2rua5fkyu49w
  ```
  These are RELAYER (deployer, relayer, scoped and unscoped windows), EXPORTER, BUYER (holder windows, lockbox payments), FIN_A (offers, pool, ERC-3643 committee) and CARRIER. All are registered with ML-DSA-87 (proof of possession) and ML-KEM-1024.

## Kits and SDKs used — tick
- **QoreChain SDK: TypeScript** (`@qorechain/sdk` 0.14.0)
- **qorechain-pqc: TypeScript** (`@qorechain/pqc` 0.2.3)
- **QoreSign: TypeScript** (`@qorechain/qoresign` 0.2.0)
- **QoreSeal: TypeScript** (`@qorechain/qoreseal` 0.1.0)
- **Asset Kit: Solidity** (git submodule `erc3643/lib/qorechain-asset-kit` and vendored `contracts/src/vendor/asset-kit`)
- **QoreScan: CLI (npm wrapper)** (run with `npx @qorechain/qorescan`; output `cbom.json`. Not in a dependency file, so it may not show as verified.)
- **QoreX integrations / Wallet adapter: only if one of them is `@qorechain/evm`.** The /try page uses `@qorechain/evm` 0.14.0. Tick the entry the form maps to that package; if neither matches, leave both unticked.
- Do **not** tick: create-qorechain-dapp, RDK, MCP + qore CLI, Custody kit, Chain bridge, Handles, PQ light client.

## Network features used — tick
- Hybrid ML-DSA-87 transactions (checked on chain: `PQCHybridSignature` on MsgSend and MsgOpenEVMWindow)
- PQC key registration with proof of possession
- EVM window (incl. scoped)
- Solidity PQC signature check (`pqcVerify` 0x0A01)
- Solidity PQC key status (`pqcKeyStatus` 0x0A02)
- QoreSeal and the encryption key registry
- Sign In With QoreChain
- Asset Kit
- QoreScan
- Do **not** tick: Test tokens fUSD/fETH/fBTC (HARBR uses hUSD), smart accounts, staking, AMM, IBC, Cross-VM, RDK, sidechain, light node, MCP, approved native contracts.

## Special awards
- **AI-Native: tick.** AI_USAGE.md is in the repo.
- **Regional:** your team's country (Maris to choose). The description targets the Middle East & Africa award (Nigeria e-invoice context).
- **Quantum Campus:** only if every team member is a student.

## Cover image
16:9, at least 1200 × 675, up to 5 MB. Brief: [docs/COVER_BRIEF.md](COVER_BRIEF.md).
