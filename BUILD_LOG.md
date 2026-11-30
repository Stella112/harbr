# HARBR build log

Each entry has the date (UTC), the task, the commands run, trimmed output, and the result. Spikes S1–S10 record command, output and date (prompt §5).

## 2026-11-30 — P0 · Pre-flight checks (read-only)

| Check | Command | Result |
|---|---|---|
| Toolchain | `git/node/pnpm/forge --version` | git 2.53.0, node v26.4.0, pnpm 10.34.6, forge/cast 1.8.6, python 3.11.9. Missing: go, docker, qorechaind |
| EVM chain id | `curl -X POST evm-testnet.qore.host eth_chainId` | `"result":"0x2648"` = 9800 ✅ |
| Cosmos network | `curl rpc-testnet.qore.host/status` | `"network":"qorechain-diana"`, CometBFT 0.38.26 ✅ |
| QoreSeal pkg | `npm view @qorechain/qoreseal` | 0.1.0; repo qorechain/qoreseal `packages/ts`; deps `@qorechain/pqc` 0.2.3, `@noble/post-quantum` 0.7.1, `@qorechain/qoresign` 0.1.0 |
| SDK pkg | `npm view @qorechain/sdk` | 0.14.0 |
| PQC pkg | `npm view qorechain-pqc` | **E404 Not Found** → real name is `@qorechain/pqc` 0.2.3 (repo qorechain/qorechain-pqc, dir `js`). See OPEN_QUESTIONS Q1 |
| Scaffold | `npm view create-qorechain-dapp` | 0.14.0 |

## 2026-11-30 — P0 · Skeleton

- `git init -b main`; MIT LICENSE; `.gitignore` (keeps `.env`, `keys/` out of git); `.gitattributes` (LF)
- `contracts/` via `forge init --no-git`; forge-std added as submodule, pinned to v1.17.0; solc 0.8.24, `diana` rpc endpoint
- pnpm workspace, `tsconfig.base.json`, `.env.example` (placeholders only; adds an OUTSIDER role for demo scenario 2 and a RELAYER key for P4)
