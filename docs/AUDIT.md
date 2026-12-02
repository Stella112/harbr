# HARBR security audit (two stages)

Process required by the QoreChain Developer Fest: run the audit, work through every finding, run it again.
Tool: QoreChain **Contract Auditor** (https://dashboard.qorechain.io/audit), the official audit tool per
https://docs.qorechain.io/dashboard/contract-auditor. "QCAIA" in the build brief is QoreChain's Q&A assistant, not an
auditor (OPEN_QUESTIONS Q2). Reports go in `docs/audit/` as dated PDFs, per https://build.qorechain.io/faq.

## Scope

| Item | Value |
|---|---|
| Source audited (Stage 1) | `docs/audit/HARBR-contracts-flattened.sol` (repo commit `daab1ea00e01`) |
| Contracts | PQAuth (abstract), KeyBinding, ObligationRegistry, OfferBook, CollateralController, Lockbox, SafeToken (library), HarbrTestUSD (simulated test token) |
| Out of scope | `contracts/src/spikes/PQProbe.sol` (Phase 0 evidence, not product), tests and mocks, off-chain services (vault, relayer, web) |
| Compiler | solc 0.8.24, optimizer 200 runs, `via_ir = true`, EVM cancun |
| Network | QoreChain Diana testnet (chain 9800). Addresses in DEPLOYMENTS.md |
| Auditor setting | Blockchain: "Ethereum (EVM/Solidity)" (fest FAQ) |

## Stage 1 — findings and decisions

Report: [`docs/audit/2026-12-01-stage1.pdf`](audit/2026-12-01-stage1.pdf), run 01 Dec 2026 09:19. Score 72/100, risk MEDIUM, 5 findings.
Regression tests: `contracts/test/AuditStage1.t.sol` (8 tests, including a 256-run fuzz). Full suite: 76/76 green.

The auditor's line numbers refer to its own view of the pasted file. Each finding was mapped to the code by its function name.

| ID | Severity | Finding (auditor's words, shortened) | Decision | Fix / regression test / reason | Commit |
|---|---|---|---|---|---|
| S1-1 | HIGH | Missing access control on critical setup functions (`ObligationRegistry.wire`, `CollateralController.wire`); restrict to deployer and prevent re-entry after setup | **Test added** (already correct) | Both `wire()` functions already start with `if (msg.sender != deployer) revert NotAuthorized` (`deployer` is `immutable`, set in the constructor) and `if (… != address(0)) revert AlreadyWired`, so the deployer can call each once and nobody else can call it at all. On Diana both were wired in the deploy run (DEPLOYMENTS.md), so they are now permanently closed. The privileged callbacks (`markFinanced`, `markPaid`, `repay`) are contract-only. Tests: `test_S1_1_controller_wire_is_deployer_only_and_one_time`, `test_S1_1_registry_wire_is_deployer_only_and_one_time`, `test_S1_1_markFinanced_markPaid_repay_are_contract_only` | this commit |
| S1-2 | MEDIUM | Potential overflow in `capOf` (`amount * rateBps`); validate inputs | **Test added** (already correct) | Inputs are bounded: `amount` ≤ `type(uint128).max` (registry reverts `InvalidAmount`), `rateBps` is `uint16` and ≤ 10,000 (OfferBook reverts `InvalidTerms`). Worst case 2¹²⁸ × 10⁴ < 2¹⁴², far below 2²⁵⁶, and Solidity 0.8 checked arithmetic would revert anyway. Tests: `test_S1_2_inputs_are_bounded`, `testFuzz_S1_2_capOf_never_overflows` (256 runs up to uint128 max at 100%) | this commit |
| S1-3 | MEDIUM | Front-running in offer acceptance; use a commitment scheme or delay | **False positive** (the commitment scheme exists) | Offers are a commit-reveal: `postOffer` stores only `termsHash = keccak256(obligationId, financier, maxAmount, rateBps, feeBps, salt)` (terms stay sealed to the exporter with QoreSeal), and `acceptOffer` reveals and checks them (`TermsMismatch`). The exporter's ML-DSA signature covers `obligationId, offerId, termsHash, rateBps, feeBps, nonce, deadline`, so whoever submits the transaction can only carry out exactly the exporter's choice, once. Redirecting it to another offer gives `BadSignature`, and replaying it gives `AlreadyAccepted` or a nonce error. A time delay adds nothing. Test: `test_S1_3_signed_accept_cannot_be_redirected_or_replayed` | this commit |
| S1-4 | LOW | Unbounded loop in `limitOf`; cap obligations per exporter | **Test added** (already capped) | `MAX_OBLIGATIONS_PER_EXPORTER = 32` is enforced at registration (`TooManyObligations`). Measured worst case: `limitOf` with 32 financed obligations costs **1,153,571 gas**, well inside a block. Tests: `test_S1_4_obligations_per_exporter_are_capped`, `test_S1_4_limitOf_gas_at_the_cap_is_bounded` | this commit |
| S1-5 | INFO | HarbrTestUSD lacks ERC-20 extensions such as `permit()` | **Accepted** (out of scope) | hUSD is a labelled **simulated** test token (`SIMULATED = true`) standing in for fUSD (OPEN_QUESTIONS Q7). HARBR's flows use exact `approve` + `transferFrom`, which hUSD implements and tests. `permit` would add an ECDSA (secp256k1) signature path, which is not quantum-safe and runs against the project's ML-DSA-only authorisation. Not added | — |

**Outcome:** no contract code changed, so nothing was redeployed. The Diana addresses in DEPLOYMENTS.md and the P5 demo runs stay valid. Stage 2 runs on the same flattened source.

Decision values: **Fixed** (code change + forge regression test), **Test added** (behaviour already correct, test proves it), **False positive** (reason given), **Accepted risk** (testnet-only reason given).

## Stage 2 — re-run after fixes

**What changed between the stages.**
- No Stage 1 finding needed a code change.
- Change orders 8 and 9 (CLAUDE.md) then added features, so Stage 2 audits the **v2** contracts deployed on Diana on 1 Dec 2026 (DEPLOYMENTS.md). Stage 1's regression tests still pass on v2.
- **New in v2:**
  - CreditHistory, BuyerProgram, HarbrPoolVault (subclass of the Asset Kit `QoreChainRwaVault` ERC-4626), PqHolderEligibility, DisclosureLog, NaiveInvoiceRegistry (a deliberate weak control);
  - milestones and Overdue/default in ObligationRegistry;
  - `validUntil` expiry in KeyBinding;
  - pool and program paths in CollateralController and Lockbox.

**Source to paste:** `docs/audit/HARBR-v2-audit.sol` (108 KB). It holds every HARBR source, the vendored Asset Kit vault and OpenZeppelin ERC4626. The other unchanged OpenZeppelin v5.5.0 library files are marked as omitted for size. The complete file that compiles on its own (242 KB, checked with `forge build --force`: "Compiler run successful!") is `docs/audit/HARBR-v2-flattened.sol`.

Report: [`docs/audit/2026-12-01-stage2.pdf`](audit/2026-12-01-stage2.pdf), run 1 Dec 2026 at 14:42 on `HARBR-v2-audit.sol`. Score 72/100, risk HIGH, 6 findings.
Regression tests: `contracts/test/AuditStage2.t.sol` (6 tests, including a 256-run fuzz). Full suite: **137/137 green**.

| ID | Severity | Finding (auditor's words, shortened) | Decision | Fix / regression test / reason | Commit |
|---|---|---|---|---|---|
| S2-1 | HIGH | Potential overflow in `capOf`; add overflow checks | **Test added** (already correct) | Same arithmetic as S1-2, now with v2 rates. The rate is min(milestone 6000/8000, +500 for Tier 1, capped at 8500; offer ≤ 10000) and `amount` ≤ uint128, so the worst product is 2¹²⁸ × 10⁴ < 2¹⁴². Solidity 0.8 checked arithmetic would revert regardless. Test: `testFuzz_S2_1_capOf_never_overflows_at_any_milestone` (256 runs, both milestones) | this commit |
| S2-2 | HIGH | Missing authorisation in BuyerProgram; only authorised parties should create programs | **Test added** (authorisation exists) + **accepted residual risk** | `createProgram` requires the named buyer's **and** the named financier's ML-DSA-87 signatures over the same terms, with keys read from 0x0A02; `release`/`wire` are contract- or deployer-only. **Residual (found during triage):** `programId` is chosen by the caller, so an attacker with its own keys can register a program under someone else's pending `programId` first, and the genuine creation then reverts `ProgramExists`. This is denial of service only: the squatted program has no authority over the real buyer's payables (approval must be signed by the program's buyer and each payable must name that buyer, so it reverts `WrongBuyer`), and no funds move. Accepted for testnet; the remedy is to retry with a new id. A future version derives `programId` from (buyer, financier, termsHash); see IDEAS.md. Tests: `test_S2_2_createProgram_needs_buyer_and_financier_signatures`, `test_S2_2_squatted_programId_gives_no_authority_over_the_real_buyer`, `test_S2_2_module_hooks_are_contract_only` | this commit |
| S2-3 | MEDIUM | Front-running in OfferBook; use commitment or delays | **False positive** (as S1-3) | Offers are commit-reveal (`termsHash` posted, terms sealed to the exporter); the exporter's signature binds offerId + termsHash + nonce. Test: `test_S1_3_signed_accept_cannot_be_redirected_or_replayed` | — |
| S2-4 | MEDIUM | Unchecked delegatecall in PQAuth | **False positive** | HARBR contains **no `delegatecall`**. PQAuth makes `staticcall`s to the precompiles and treats a failed call, empty return data (an inactive precompile) or `false` as `BadSignature` / `KeyNotRegistered`. Tests: `test_S2_4_precompile_responses_fail_closed` (empty-success and reverting precompile), plus `test_inactive_*` in PQAuth.t.sol | this commit |
| S2-5 | LOW | Unbounded loop in CollateralController | **Already capped** (as S1-4) | `MAX_OBLIGATIONS_PER_EXPORTER = 32`. Re-measured on v2 (credit-history lookups added): `limitOf` at 32 financed obligations costs **1,428,657 gas**. Tests: `test_S1_4_*` | — |
| S2-6 | INFO | Review ERC-4626 compliance of HarbrPoolVault | **Test added** | Built on OpenZeppelin ERC4626 via the Asset Kit vault. `maxWithdraw`/`maxRedeem` reflect the real limit (idle liquidity); `previewRedeem` equals what `redeem` pays (both round down to the cent, in the vault's favour); deposits mint at `convertToShares`. Test: `test_S2_6_previews_match_actions_and_max_reflects_idle` | this commit |

**Outcome of the two-stage process:**
- No finding in either stage required a contract code change. Every finding has a regression test or a documented reason.
- The v2 contracts on Diana are the audited code (DEPLOYMENTS.md), so nothing was redeployed.
- The one real nuance, programId squatting, is denial of service only and is documented above and in LIMITS.md.

## Stage 3 — the live v4 contracts (2 Dec)

**Source pasted:** `docs/audit/HARBR-v4-audit.sol` (the v4 contracts as deployed on Diana, DEPLOYMENTS.md).

Report: [`docs/audit/2026-12-02-stage3-v4.pdf`](audit/2026-12-02-stage3-v4.pdf), run 2 Dec 2026 at 11:36. Score 65/100, risk HIGH, 7 findings.
Regression tests: `contracts/test/AuditStage3.t.sol` (15 tests, including a 256-run fuzz). Full suite: **182/182 green**.

| ID | Severity | Finding (auditor's words, shortened) | Decision | Fix / regression test / reason | Commit |
|---|---|---|---|---|---|
| S3-1 | HIGH | `CollateralController.draw` has no access control on `msg.sender` | **By design** | A draw is authorised by the exporter's ML-DSA-87 signature over (exporter, amount, to, nonce, deadline), checked on chain through 0x0A01 against the key in 0x0A02. A `msg.sender` check would add nothing and would break the relayer and relay-self. Tests: `test_S3_1_draw_signed_by_anyone_but_the_exporter_is_refused`, `test_S3_1_exporter_signed_draw_works_from_any_sender_and_pays_the_signed_recipient`, `test_S3_1_changing_the_recipient_after_signing_is_refused` | this commit |
| S3-2 | HIGH | Integer overflow in `HarbrPoolVault.lend` | **Not applicable** | Solidity 0.8.28 checked arithmetic, no `unchecked` blocks in `contracts/src`; `lend` is callable only by the controller or the buyer program; every amount is bounded by the committee's limits before it is added. Tests: `test_S3_2_lend_is_callable_only_by_the_controller_or_the_buyer_program`, `testFuzz_S3_2_lend_amount_above_the_single_limit_reverts_before_any_addition` | this commit |
| S3-3 | MEDIUM | Race condition between concurrent draws | **Not applicable** | EVM transactions execute one at a time; each draw consumes the exporter's next nonce and re-reads the limit. Tests: `test_S3_3_the_same_signed_draw_cannot_land_twice`, `test_S3_3_sequential_draws_cannot_exceed_the_limit_together` | this commit |
| S3-4 | MEDIUM | `SafeToken` may not handle non-standard return values | **False positive** | It checks the call succeeded, that the token has code, and that any returned data decodes to `true`. Tests: false, reverting and code-less tokens refused (`TokenTransferFailed`); a token that returns nothing is accepted. (The library's comment still names fUSD; the deployed source is left unchanged.) | this commit |
| S3-5 | MEDIUM | Unbounded loop in `draw` | **Already fixed** | The loop runs over `obligationsOf(exporter)`, capped at 32 by the registry since S1-4. Test: `test_S3_5_draw_loop_is_bounded_by_the_registry_cap` | this commit |
| S3-6 | LOW | Possible reentrancy in `Lockbox.pay` | **Already safe** | Checks-effects-interactions: `paidOf` and `paidToFinancier` are written before any transfer; hUSD has no transfer hooks. Tests: `test_S3_6_pay_updates_state_before_transfers_and_settles_once`, `test_S3_6_waterfall_moves_exactly_the_paid_amount` | this commit |
| S3-7 | LOW | No emergency pause or admin functions | **By design** | No owner and no pause key: nothing is upgradeable and no single key can freeze users' money. Pool parameters change only through the 2-of-3 ML-DSA PoolCommittee. Test: `test_S3_7_pool_parameters_change_only_through_the_committee` | this commit |

**Outcome:** no Stage 3 finding needed a contract change, so the live v4 contracts are the audited code and nothing was redeployed.

## v4 (2 Dec) — limitation fixes, live
v4 changes four contracts (ObligationRegistry, CreditHistory, HarbrPoolVault, PoolCommittee; see LIMITS.md "Business-logic
limits and the v4 fixes") and redeploys the nine that reference them. Every Stage 1 and Stage 2 regression test still passes
(`forge test` 167/167). The third run (Stage 3 above) used `docs/audit/HARBR-v4-audit.sol` (built by `scripts/make-audit-v4.ts`
from the v3 bundle with the four changed contracts replaced).

## v3 (2 Dec) — contracts changed after both stages

Maris asked for the remaining description features, which changed audited code: carrier delivery, credit notes with
margin shortfall, sealed-evidence disputes with two-party resolution, 60/40 syndication, a separate `PoolCommittee`
contract, and the ERC-3643 `MultisigAgent`. **Stages 1 and 2 therefore cover v2, not the live v3 contracts.**

- Every Stage 1 and Stage 2 regression test still passes on v3 (`forge test` 153/153, plus 7 erc3643 tests).
- The `limitOf` worst case at 32 obligations is 849,638 gas on v3 (1,428,657 on v2).
- Flattened v3 source for a third run: `docs/audit/HARBR-v3-audit.sol` (HARBR contracts plus `MultisigAgent`; T-REX and
  ONCHAINID are unmodified upstream code and out of scope) and `docs/audit/HARBR-v3-flattened.sol` (compiles stand-alone).
- Third run: **pending** (Maris runs the Contract Auditor on 2 Dec). Its triage will be added here.

## Known design points a reviewer should know

- **Authorisation is by ML-DSA-87, not msg.sender.** Signed intents are submitted by a relayer. `PQAuth` reads the signer's key from the chain's `pqcKeyStatus` precompile (requires `registered`, `algorithmId == 1`, `possessionProven`) and verifies with `pqcVerify` over `keccak256(abi.encode(keccak256("HARBR"), chainid, address(this), TYPEHASH, structHash))`. Nonces are sequential per signer per contract; deadlines are checked.
- **Precompiles fail closed.** An inactive precompile returns empty data with success (QoreChain docs); PQAuth treats that as `BadSignature` / `KeyNotRegistered` (tests `test_inactive_*`).
- **Token holders act directly.** `CollateralController.fund/withdraw` and `Lockbox.pay` use msg.sender, because tokens must move from the holder's own account. On QoreChain those EVM txs still need a window opened with the holder's hybrid ML-DSA signature.
- **No admin after deploy.** `wire()` runs once, by the deployer only. Nothing is upgradeable.
- **Bounded loop.** `limitOf`/`draw` iterate an exporter's obligations, capped at 32 by `MAX_OBLIGATIONS_PER_EXPORTER`.
- **Simulated token.** HarbrTestUSD has a single minter (the deployer demo key). It is testnet-only and has no value; that is intentional.
- **Unit tests mock the precompiles** (`vm.etch`), because Foundry cannot execute QoreChain precompiles (P2 fork check). The real precompile path is proven on chain: BUILD_LOG P3 live PQAuth test and the P5 demo runs.
