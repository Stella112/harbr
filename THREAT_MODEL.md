# HARBR threat model

**Scope:** trade-finance obligations on QoreChain Diana testnet.
- **Assets protected:** the integrity of who agreed to what (obligations, confirmations, offers, draws, risk limits), the confidentiality of documents and offer terms, and money flows (advances, the waterfall, the pool).
- **Adversaries:**
  - a **quantum-capable** attacker able to break secp256k1/ECDH-era cryptography, including harvest-now-decrypt-later;
  - **dishonest parties**: an exporter double-financing, a buyer denying confirmation, a financier peeking at rival offers;
  - an **untrusted relayer and vault**;
  - **outsiders**.

| # | Threat | Mitigation | Evidence |
|---|---|---|---|
| T1 | Same invoice financed twice (by re-registering it or at another lender using HARBR) | Canonical, normalised fingerprint (incl. IRN hash); `DuplicateFingerprint` revert | Scenario 3 revert; `test_duplicate_fingerprint_reverts`; naive-registry contrast (3b) |
| T2 | Buyer later denies confirming; forged confirmations | Buyer and carrier sign with ML-DSA-87 keys registered on chain; contract verifies via `pqcVerify` | Scenario 7 `BadSignature`; registry tests |
| T3 | Quantum forgery of an authorisation | All app authorisation is ML-DSA-87 (FIPS 204); keys from the chain registry with proof of possession; `msg.sender` never trusted for intents | `PQAuth.sol`; live PQAuth test (BUILD_LOG P3) |
| T4 | Harvest-now-decrypt-later of documents | QoreSeal ML-KEM-1024 (+X25519 hybrid) to recipients' on-chain keys; sealing in the client | packages/seal tests; outsider decrypt fails (scenario 2, /evidence) |
| T5 | Substituted recipient key (sealing to an attacker's KEM key) | KEM key read from chain and its hash must equal the ML-DSA-signed binding in KeyBinding; expired or stale bindings refused (contract `KeyExpired` / `StaleBinding`, client refuses to seal) | KeyBinding tests; run check K1 |
| T6 | Vault tampers with or swaps a document | Content-addressed (`sha256` id = on-chain hash); ML-DSA envelope signature checked against the sender's on-chain key before decrypting | seal tests (changed byte fails); vault refuses non-envelopes |
| T7 | Relayer forges, alters, replays or censors | Relayer cannot sign; contracts verify the signer's ML-DSA signature, nonce and deadline; allow-listed calls only, scoped window; censorship is not possible for long: anyone can deliver the same signed intent from their own account (browser fallback, `scripts/relay-self.ts`) | P4 smoke: tampered intent reverts on chain; demo scenario 23 (relayer down → own account; tampered → `BadSignature`; another account delivers) |
| T8 | Borrowing above collateral | `limitOf` on chain: milestone rate (60/80%, Tier 1 +5% capped 85%) × face, capped by the accepted offer; `OverLimit` | Scenarios 5, 9; worked-example tests |
| T9 | Collateral that went bad still counts | Only `Financed` obligations count; Disputed / Overdue / Paid drop out | controller tests |
| T10 | Financier peeks at rival offers or terms change after selection | Offers sealed to the exporter only; on-chain commit (`termsHash`) revealed only for the accepted offer; signature binds offerId + termsHash | Scenario 4c; audit S1-3 test |
| T11 | Waterfall skipped (exporter paid before financier) | Lockbox pays the financier (principal + fee, or full face for a program) first; Paid set once | Scenario 8; Lockbox tests |
| T12 | Over-disclosure to bidders and auditors | Disclosure tiers (FULL / SUMMARY / TOTALS); auditor's full-pack request logged and fulfilled once (DisclosureLog) | Run checks T1–T3, 2a/2b |
| T13 | Pool over-concentration or a single key changing risk limits | Exposure limits per exporter, per buyer, single pull, allowed buyers; changes need 2 distinct ML-DSA committee signatures | Scenario 13; pool tests |
| T14 | Pool run (withdrawals beyond cash) | Withdrawals capped at idle liquidity (`InsufficientLiquidity`) | pool tests |
| T15 | Admin takeover after deploy | `wire()` deployer-only and one-time; no upgradeability, no owner | audit S1-1 tests |
| T17 | Face value cut after funding (damaged goods) leaves a lender under-collateralised | Credit note needs seller **and** buyer ML-DSA; limit recalculates at once; `MarginShortfall` event and new draws blocked until cured | Scenario 14; V3Features tests |
| T18 | One party unilaterally ends a dispute | Disputes open with sealed evidence (exporter, financier, auditor); resolution needs both seller and buyer signatures | Scenario 15; V3Features tests |
| T19 | Syndicate member short-changed on repayment | Shares sum to 10000; pro-rata waterfall with dust to the largest share; per-member paid amounts on chain | Scenario 16 ($36,720 / $24,480); V3Features tests |
| T20 | Removed auditor keeps reading new totals | QoreSeal epoch keys: rotation seals a fresh key to remaining members only | Scenario 17 (client-side) |
| T21 | Participation token minted or moved by one key | Token agent is a 2-of-3 ML-DSA `MultisigAgent`; distinct signers, nonce, deadline; holders must pass the Asset Kit hybrid-holder module | Scenario 18; erc3643 tests |
| T22 | Q-Day: an attacker recovers an account's classical ECDSA key | QoreChain refuses that account's classical-only and wrong-key hybrid transactions, key replacement and window opening; HARBR intents need the account's own ML-DSA-87 signature | `docs/QDAY_DRILL.md`: 10 of 11 attacks refused (H1 `BadSignature` on chain). **Open:** W1, the attacker can race the holder's own open window for token moves (fund, pay, pool) |
| T16 | Plaintext or key leak via server or logs | Plaintext never leaves the client; logs hold intent names and tx hashes only; keys in git-ignored `.env` and server-only env | final plaintext grep of the vault store and logs (BUILD_LOG) |

**Residual risks (accepted for a testnet demo):**
- Metadata is visible (LIMITS.md).
- EVM transaction signatures are classical. While a token holder's own EVM window is open (fund, pay, pool deposit or redeem), an attacker with that account's classical key can use the window first (Q-Day drill W1, `docs/QDAY_DRILL.md`).
- The hosted demo is open: it hands the testnet demo keys to any visitor's browser, so anyone can act as a demo role (bounded by the relayer rate limit and valueless testnet funds).
- Single relayer instance, but not a single point of failure: when it is down, the browser delivers the signed intent from the signer's own account (it then pays its own QOR gas).
- AI-generated audit, not a formal one.
