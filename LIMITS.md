# HARBR: limits, stated honestly

## What is real
- **QoreChain Diana testnet only** (chain 9800 / `qorechain-diana`). There is no mainnet deployment; QoreSeal reaches mainnet only from v3.2.5.
- **Live on chain** with transaction hashes in `DEPLOYMENTS.md` and `deployments/demo-runs/`:
  - every ML-DSA-87 signature check (the `pqcVerify` precompile);
  - every ML-KEM-1024 key registration (MsgRegisterKEMKey);
  - every refusal (on-chain revert);
  - every payment.
- **Encryption and decryption happen in the client** (browser or CLI). The vault, relayer, chain and logs see only ciphertext and hashes. The final check greps the vault store and logs for plaintext.

## Labelled simulations (never presented as live)
| Item | Status |
|---|---|
| hUSD (`HarbrTestUSD`) | **Simulated test token**, 6 decimals, 1 hUSD = $1. Faucet fUSD could not be converted to an ERC-20 on Diana (`MsgConvertCoin` fails, OPEN_QUESTIONS Q7). |
| Parties, invoices, cocoa, vessel | **Fictional.** |
| Bill of lading PDF | **Simulated** (no eBL network). |
| Nigerian e-invoice IRN | **Format placeholder.** No government API is called and the IRN is not validated. |
| KYC, banks, fiat rails | Out of scope. Not simulated, not present. |
| Demo credit history | **Labelled demo history**: three small invoices paid on testnet to reach Tier 1. |
| Pool committee, pool manager | **Demo keys**: AUDITOR, FIN_A and FIN_B as the committee, FIN_A as manager. |
| Asset Kit native modules | **Proposals only.** HARBR uses the Asset Kit's **EVM** contracts, which work today: the ERC-4626 vault adapter (`QoreChainRwaVault`) and the ERC-3643 (T-REX) deployment with the hybrid-holder guard and module. |
| ERC-3643 participation token | **Demo receivable token** on testnet. The ONCHAINID identities and claim topics are demo set-up (no real KYC); the 2-of-3 agent committee uses demo keys. |
| AUDITOR_B, SUPPLIER_B | **Demo roles** (fictional second auditor and supplier). |

## QoreSeal limits
- **It hides contents, not metadata.** Who sent to whom, envelope sizes and timing are visible. In HARBR, recipient lists and disclosure hand-overs (DisclosureLog) are public by design.
- **No computing on encrypted data.** Limits and waterfalls run on public amounts. The *documents* and *offer terms* are sealed; the face amount registered on chain is public.
- **Envelopes are not signed by QoreSeal**, so HARBR signs every envelope with ML-DSA-87 (`MESSAGE_FORMAT.md` §3).
- **Epoch keys stop future reads only.** A member removed from the auditor group cannot open later epochs, but keeps whatever it already opened (QoreSeal group keys are forward-only).
- **Recipients are fixed at seal time.** Disclosing to a new party means sealing a new envelope, as the full pack after acceptance does.

## Post-quantum coverage
- **App-level authorisation is post-quantum** (ML-DSA-87). EVM transactions themselves are classically signed (secp256k1), as on every EVM lane today. HARBR never uses `msg.sender` to authorise intents.
- **Token holder transactions use `msg.sender`** because the token must move from the holder's account: fund, pay, deposit, redeem. On QoreChain each one still needs a window opened by the holder's hybrid ML-DSA-signed Cosmos transaction. **Q-Day limit (drill W1):** while that window is open, QoreChain accepts any transaction signed with the holder's classical key, so an attacker who has that key can race the window and move the holder's tokens. A stolen classical key alone opens nothing: see `docs/QDAY_DRILL.md` (10 of 11 attacks refused).
- The relayer is a liveness dependency, not a trust dependency. It cannot forge or alter an intent; tampered intents revert on chain.

## Business-logic limits and the v4 fixes
These fixes are **live on Diana in v4** (deployed 2 Dec 2026; addresses in DEPLOYMENTS.md, demo scenarios 19–22 in EVIDENCE.md) and tested (`contracts/test/V4Fixes.t.sol`, 13 tests; 167 Foundry tests green). The v3 contracts, which had these limits, are recorded as superseded in `deployments/diana.json`.

| Limit in v3 | v4 fix (live) | What it can't fix |
|---|---|---|
| **Split-invoice duplicates.** The fingerprint includes the amount, so one invoice registered as $60k + $40k gets two fingerprints. | A second uniqueness check on `invoiceKey` = (seller, buyer, invoice number) without the amount (`DuplicateInvoiceKey`), and one on the IRN by itself (`DuplicateIrn`). Both are inside the exporter's ML-DSA signature. | An exporter who issues a genuinely new invoice number for the same goods. That needs the buyer's confirmation, which HARBR already requires. |
| **Credit-history wash trading.** Three on-time payments from a buyer the exporter controls reached Tier 1. | Tier 1 counts only on-time payments from buyers on the committee's allowed list, and needs at least 2 distinct counterparties. The raw record still shows every payment. | Two colluding allowed buyers. The allow list moves the trust to the committee, and real credit bureaus have the same problem. |
| **Fake carrier or buyer.** Anyone with a bound key can play the carrier. | The pool lends only when the obligation's carrier is on a committee-approved list (`SetCarriers`, 2-of-3 ML-DSA), the same way buyers are approved. Every lender sees both checks on the obligation card in the app, so a direct lender (outside the pool) also knows whether the carrier and buyer are approved. | It narrows the risk but can't remove it. Real trade finance relies on known carriers and eBL networks too. |
| **Cross-platform duplicates.** Other lenders can't easily check HARBR. | A public `checkDuplicate(fingerprint, invoiceKey, irnHash)` view, and a read-only MCP server (`apps/mcp`, tool `check_duplicate`), **hosted** at `https://56.125.248.192.sslip.io/mcp` (Streamable HTTP; `claude mcp add --transport http harbr <url>`) or run locally over stdio. Invoice fields are hashed locally and only the hashes reach the chain. This is the MonetaGo shared-registry model. | Lenders that never check. A shared registry only helps the lenders who use it. |
| **No default handling in the pool.** A default hit lenders in full. | 10% of pool income (fees) goes to a first-loss reserve that can't be lent or withdrawn. `writeOff` (permissionless, defaulted obligations only) draws on the reserve first. Demo numbers with the reserve: A redeems $100,599.99 and B $50,299.99, instead of $100,666.66 and $50,333.33. | A loss larger than the reserve. The remainder lowers the share price, as in any credit pool. |
| **Relayer as single sender.** One server delivered every signed action; if it was down or refused, nobody could act. | **relay-self** (the same fix as BRONT): the contracts check the ML-DSA signature and nonce, never `msg.sender`, so anyone can deliver a signed intent from their own account through their own scoped EVM window. The browser does it **automatically** when the relayer is unreachable, rate-limited or failing (`relay()` → `submitDirect`), the dashboard has a "My account" switch to bypass the relayer on purpose, and `scripts/relay-self.ts` does it by hand. Demo scenario 23: relayer down → the exporter's own account registers; a tampered intent sent the same way reverts `BadSignature`; another account delivers the exporter's intent. | Self-delivery costs the sender a little QOR and needs a registered PQC key (Diana admits EVM transactions only from such accounts with an open window). |

## Engineering limits
- `MAX_OBLIGATIONS_PER_EXPORTER = 32` bounds the limit loop (worst case ≈ 1.43M gas in v2, 849,638 gas in v3; audits S1-4, S2-5). Clean-up payments in the demo keep later runs exact.
- **Pool redemption amounts are exact on a fresh pool.** After earlier runs, up to one cent of rounding dust remains in the vault, so later runs can differ by ±$0.01. This is checked and reported.
- **Foundry cannot execute QoreChain precompiles**, so unit tests mock them (`vm.etch`). The real precompile path is proven by the live tests and demo runs on Diana.
- **Grace and default windows are 10 minutes each in v4** (`GRACE_SECONDS` / `DEFAULT_AFTER_SECONDS`), so overdue, default and the pool write-off can be shown live on testnet. A real deployment would use days.
- **The relayer window** lasts at most 17,280 blocks (about 6 h) and 100 transactions. A timer renews it every 5 h on the VPS.
- **The hosted demo is open to everyone and serves the testnet demo keys to the browser** (`/api/demo-keys`) so that signing and decryption stay client-side. They are never in the static bundle or in git. Anyone can act as any demo role and read every demo document; the relayer's rate limit and testnet-only, valueless funds bound the impact. The keys can be rotated after judging.
- **The Contract Auditor is an AI tool.** Its reports are an aid, not a formal audit. Stages 1 and 2 ran on v2; Stage 3 ran on the live v4 contracts (`docs/audit/HARBR-v4-audit.sol`, 7 findings, none needing a code change).
- **On-chain amounts are public.** In the buyer program each supplier's *app view* shows only its own invoices and rate, but amounts, rates and approvals are readable on chain by anyone.
- **Dispute resolution `resume` moves status backwards** (to the pre-dispute state). It is the one documented exception to forward-only status and needs both seller and buyer ML-DSA signatures.
- **`/try` uses a test identity.** HARBR needs ML-DSA-87 signatures and QoreChain needs a registered post-quantum key before an account can send EVM transactions, but browser wallets sign with secp256k1 only. So the wallet signs one fixed message and the browser derives the visitor's keys from that signature (SHA-256 → BIP-39 mnemonic). The identity's root is therefore a classical signature: fine for trying HARBR, not a quantum-safe key ceremony. The derived mnemonic is kept in that browser's localStorage. Buyer, carrier and financier on `/try` are the fictional demo parties. QoreX is found first (EIP-6963 rdns `network.qore.qorex`, or `window.qorex.evm`). Tested with stand-in providers in the browser pane, not with a real wallet extension or the QoreX app.
- **QoreX dApp browser: untested by us.** The web app is checked at phone width (375 px) in a standard browser.
- **BuyerProgram `programId` is chosen by the caller** (audit S2-2): someone can register a program under a pending id first, so the genuine one must retry with a new id. Denial of service only; the squatter gains no authority over the real buyer's payables.
- **"Conflicting claims blocked" counts recorded refusals, not every refusal ever.** Reverted transactions emit no events, so without an indexer HARBR cannot count chain-wide refusals. The Overview counts the duplicate-invoice, split-invoice and reused-IRN refusals recorded by the published demo run (`apps/web/public/evidence.json`), and the browser re-checks each receipt (status reverted) and replays it to decode the reason.
- **Platform pages show on-chain records, not invoice contents.** Overview, Trade assets, Marketplace, Collateral, Disputes and Settlement read the v5 contracts live (`packages/demo/src/ledger.ts`). Invoices and offer terms stay sealed, so an obligation appears as its id, fictional parties, face amount, milestone and hashes; offer terms are public only once accepted.
- **Industries are potential applications.** HARBR has no commercial integrations; the insurer workspace is a future idea (IDEAS.md).
