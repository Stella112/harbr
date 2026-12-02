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
- **Token holder transactions use `msg.sender`** because the token must move from the holder's account: fund, pay, deposit, redeem. On QoreChain each one still needs a window opened by the holder's hybrid ML-DSA-signed Cosmos transaction.
- The relayer is a liveness dependency, not a trust dependency. It cannot forge or alter an intent; tampered intents revert on chain.

## Engineering limits
- `MAX_OBLIGATIONS_PER_EXPORTER = 32` bounds the limit loop (worst case ≈ 1.43M gas in v2, 849,638 gas in v3; audits S1-4, S2-5). Clean-up payments in the demo keep later runs exact.
- **Pool redemption amounts are exact on a fresh pool.** After earlier runs, up to one cent of rounding dust remains in the vault, so later runs can differ by ±$0.01. This is checked and reported.
- **Foundry cannot execute QoreChain precompiles**, so unit tests mock them (`vm.etch`). The real precompile path is proven by the live tests and demo runs on Diana.
- **The relayer window** lasts at most 17,280 blocks (about 6 h) and 100 transactions. A timer renews it every 5 h on the VPS.
- **The hosted demo is open to everyone and serves the testnet demo keys to the browser** (`/api/demo-keys`) so that signing and decryption stay client-side. They are never in the static bundle or in git. Anyone can act as any demo role and read every demo document; the relayer's rate limit and testnet-only, valueless funds bound the impact. The keys can be rotated after judging.
- **The Contract Auditor is an AI tool.** Its reports are an aid, not a formal audit. Stages 1 and 2 ran on v2; the v3 contracts await a third run.
- **On-chain amounts are public.** In the buyer program each supplier's *app view* shows only its own invoices and rate, but amounts, rates and approvals are readable on chain by anyone.
- **Dispute resolution `resume` moves status backwards** (to the pre-dispute state). It is the one documented exception to forward-only status and needs both seller and buyer ML-DSA signatures.
- **`/try` uses a test identity.** HARBR needs ML-DSA-87 signatures and QoreChain needs a registered post-quantum key before an account can send EVM transactions, but browser wallets sign with secp256k1 only. So the wallet signs one fixed message and the browser derives the visitor's keys from that signature (SHA-256 → BIP-39 mnemonic). The identity's root is therefore a classical signature: fine for trying HARBR, not a quantum-safe key ceremony. The derived mnemonic is kept in that browser's localStorage. Buyer, carrier and financier on `/try` are the fictional demo parties. QoreX is found first (EIP-6963 rdns `network.qore.qorex`, or `window.qorex.evm`). Tested with stand-in providers in the browser pane, not with a real wallet extension or the QoreX app.
- **QoreX dApp browser: untested by us.** The web app is checked at phone width (375 px) in a standard browser.
- **BuyerProgram `programId` is chosen by the caller** (audit S2-2): someone can register a program under a pending id first, so the genuine one must retry with a new id. Denial of service only; the squatter gains no authority over the real buyer's payables.
