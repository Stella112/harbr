# HARBR security audit (two stages)

Process required by the QoreChain Developer Fest: run the audit, work through every finding, run it again.
Tool: QoreChain **Contract Auditor** (https://dashboard.qorechain.io/audit), the official audit tool per
https://docs.qorechain.io/dashboard/contract-auditor. "QCAIA" in the build brief is QoreChain's Q&A assistant, not an
auditor (OPEN_QUESTIONS Q2). Reports go in `docs/audit/` as dated PDFs, per https://build.qorechain.io/faq.

## Scope

| Item | Value |
|---|---|
| Source audited (Stage 1) | `docs/audit/HARBR-contracts-flattened.sol` (repo commit `d25da2bfdf87`) |
| Contracts | PQAuth (abstract), KeyBinding, ObligationRegistry, OfferBook, CollateralController, Lockbox, SafeToken (library), HarbrTestUSD (simulated test token) |
| Out of scope | `contracts/src/spikes/PQProbe.sol` (Phase 0 evidence, not product), tests and mocks, off-chain services (vault, relayer, web) |
| Compiler | solc 0.8.24, optimizer 200 runs, `via_ir = true`, EVM cancun |
| Network | QoreChain Diana testnet (chain 9800). Addresses in DEPLOYMENTS.md |
| Auditor setting | Blockchain: "Ethereum (EVM/Solidity)" (fest FAQ) |

## Stage 1 — findings and decisions

Report: `docs/audit/<date>-stage1.pdf` (pending, Maris runs it)

| ID | Severity | Finding (auditor's words, shortened) | Decision | Fix / regression test / reason | Commit |
|---|---|---|---|---|---|
| | | | | | |

Decision values: **Fixed** (code change + forge regression test), **Test added** (behaviour already correct, test proves it), **False positive** (reason given), **Accepted risk** (testnet-only reason given).

## Stage 2 — re-run after fixes

Report: `docs/audit/<date>-stage2.pdf` (pending)

Summary: _to be filled after Stage 2._

## Known design points a reviewer should know

- **Authorisation is by ML-DSA-87, not msg.sender.** Signed intents are submitted by a relayer. `PQAuth` reads the signer's key from the chain's `pqcKeyStatus` precompile (requires `registered`, `algorithmId == 1`, `possessionProven`) and verifies with `pqcVerify` over `keccak256(abi.encode(keccak256("HARBR"), chainid, address(this), TYPEHASH, structHash))`. Nonces are sequential per signer per contract; deadlines are checked.
- **Precompiles fail closed.** An inactive precompile returns empty data with success (QoreChain docs); PQAuth treats that as `BadSignature` / `KeyNotRegistered` (tests `test_inactive_*`).
- **Token holders act directly.** `CollateralController.fund/withdraw` and `Lockbox.pay` use msg.sender, because tokens must move from the holder's own account. On QoreChain those EVM txs still need a window opened with the holder's hybrid ML-DSA signature.
- **No admin after deploy.** `wire()` runs once, by the deployer only. Nothing is upgradeable.
- **Bounded loop.** `limitOf`/`draw` iterate an exporter's obligations, capped at 32 by `MAX_OBLIGATIONS_PER_EXPORTER`.
- **Simulated token.** HarbrTestUSD has a single minter (the deployer demo key). It is testnet-only and has no value; that is intentional.
- **Unit tests mock the precompiles** (`vm.etch`), because Foundry cannot execute QoreChain precompiles (P2 fork check). The real precompile path is proven on chain: BUILD_LOG P3 live PQAuth test and the P5 demo runs.
