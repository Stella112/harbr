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

## 2026-11-30 — P0 · Demo keys (Step 2)

- `spikes/lab/keys-gen.ts` generates one 24-word BIP-39 mnemonic per role into git-ignored `.env`. Only public data is printed. Derivations (sources in file header):
  eth_secp256k1 `m/44'/60'/0'/0/0` → qor1/0x (`deriveUnifiedAccount`, @qorechain/sdk 0.14.0); ML-DSA-87 identity key = `deriveUnifiedAccount().pqc`; ML-KEM-1024 + X25519 = `deriveSealKeys({mnemonic, index:0})` (@qorechain/qoreseal 0.1.0).
- `.env.example` simplified to one `<ROLE>_MNEMONIC` per role (everything else is derived). Roles: EXPORTER, BUYER, CARRIER, FIN_A, FIN_B, AUDITOR, OUTSIDER (demo scenario 2), RELAYER (P4).
- `git check-ignore -v .env` → `.gitignore:2:.env` ✅

| Role | qor1 | 0x |
|---|---|---|
| EXPORTER | qor1he3e8ka2676fs5rfv40nxv5rxpryraa8wapfku | 0xbE6393dbAaD7B4985069655F333283304641f7a7 |
| BUYER | qor14yqk09nvx07q5ftz9q5g78t37hmhscjtsyqrfv | 0xA90167966c33fc0a256228288f1D71f5F778624b |
| CARRIER | qor16l52a7ezkus9qhnnxms5fq555k2rua5fkyu49w | 0xd7E8aEFB22b720505e7336e1448294A5943E7689 |
| FIN_A | qor140vq6vzsfk0j9gqksjrck5kxre397299svvahr | 0xabD80d30504d9F22A01684878b52C61e625f28A5 |
| FIN_B | qor12ddr8e94k7pkxqd5wc5j6nepnhuzytf4sudvuj | 0x535a33E4B5b7836301B476292d4F219df8222d35 |
| AUDITOR | qor1532a6pxcujklujsmv0whnm95z906wp7st0c9u0 | 0xA455dd04d8E4AdFE4a1b63Dd79ECb4115fA707D0 |
| OUTSIDER | qor1zpz9vvzgxwep2zyptxvd7tu2xhgv06yg63fg08 | 0x104456304833B21508815998df2f8A35d0C7E888 |
| RELAYER | qor1mtt5l9r6wmpsm6j24d5ujkl4dchanlttg5m74l | 0xdad74F947a76C30dEa4aAB69c95BF56E2fd9Fd6B |

## 2026-11-30 — S1 · ML-DSA-87 with @qorechain/pqc · PASS

`cd spikes/lab && npx tsx s1-mldsa.ts`
```
pqcVersion 0.2.3, scheme ml-dsa-87, pk 2592, sk 4896, sig 4627 (SDK const ML_DSA_87_SIGNATURE_LENGTH = 4627)
verifyGood true, verifyTamperedMsg false, verifyTamperedSig false
deterministicByDefault true, sdkRoleKeyVerifies true
```
Package name settled: `@qorechain/pqc` (Q1). Signing is deterministic by default; the d.ts says the chain verifier accepts both deterministic and hedged signatures (to be confirmed on-chain in S2).

## 2026-11-30 — S10 · Byte-identical intent encoding TS ↔ Solidity · PASS

Encoding (becomes packages/pq + PQAuth):
`digest = keccak256(abi.encode(keccak256("HARBR"), chainId, verifyingContract, TYPEHASH, structHash))`, `structHash = keccak256(abi.encode(TYPEHASH, fields…))`. ML-DSA signs the 32-byte digest, so the precompile cost stays at 25,000 + 8/byte.

`npx tsx s10-vectors.ts` → `fixtures/vectors.json` (digest `0x8e590e48…04719`), then `cd contracts && forge test --match-contract S10`:
```
[PASS] test_digest_matches_ts()
[PASS] test_fingerprint_normalised_matches_ts()   (" inv-001 " -> "INV-001")
[PASS] test_typehash_matches_ts()
Suite result: ok. 3 passed; 0 failed
```

## 2026-11-30 — S8 (offline half) · qor1 ↔ 0x · PASS (on-chain check pending funds)

`npx tsx s8-addresses.ts` → EXPORTER `qor1he3e8ka2676fs5rfv40nxv5rxpryraa8wapfku` ↔ `0xbE6393dbAaD7B4985069655F333283304641f7a7`; both are encodings of the 20 bytes `be6393db…41f7a7`; `qorToEvm`/`evmToQor` round-trip true. Still to do: show one balance under both encodings once funded.

## 2026-11-30 — S5 (Node, offline half) · QoreSeal seal/open · PASS (browser + on-chain key lookup pending)

`npx tsx s5-seal-node.ts` (recipients BUYER + FIN_A; OUTSIDER not listed)
```
mode hybrid, entries 2, envelopeBytes 3456 (= envelopeSize(), 56 + 2×1664 + plaintext)
buyerOpens OK, finAOpens OK
outsiderOpens ERR NOT_A_RECIPIENT
tamperedOpens ERR DECRYPTION_FAILED, wrongPurpose ERR DECRYPTION_FAILED
```
API notes (source: qoreseal 0.1.0 `dist/*.d.ts` and README): `seal({chainId, purpose, recipients, plaintext, aad?, mode?})`, `open({chainId, purpose, envelope, keys, aad?})`. `sealToAddresses` is in `@qorechain/qoreseal/network`. **Hybrid mode by address needs each recipient's signed "recipient card"** (X25519 key, signed with QoreSign classical + ML-DSA-87, checked against the ML-DSA key at `/qorechain/pqc/v1/account/{addr}` and the KEM key at `/qorechain/pqc/v1/kem/{addr}`). `mode: "mlkem"` needs only the registered KEM key.
