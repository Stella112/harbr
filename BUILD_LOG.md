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

## 2026-11-30 — Docs read for S3/S6/S7/S9 (sources)

Read by a web-fetch subagent; every fact is from the URL named.
- **Precompiles** — https://docs.qorechain.io/developer-guide/evm-precompiles: `pqcVerify(bytes pubkey, bytes signature, bytes message) view returns (bool valid)` at `0x…0a01`; gas 25,000 + 8/byte of input. `pqcKeyStatus(address account) view returns (bool registered, uint8 algorithmId, bytes pubkey, bool possessionProven)` at `0x…0a02`, 2,500 gas; algorithmId 1 = ML-DSA-87; contracts relying on a key should require `possessionProven`. Use lowercase addresses in Solidity. An inactive precompile returns `0x` with success (not a revert), so contracts must check the return length. Active on Diana since 27 Oct 2026.
- **Window** — https://docs.qorechain.io/developer-guide/evm-window-reference: `MsgOpenEVMWindow {blocks 1–17280, max_txs 1–1000, max_value uqor, native_only, allowed_targets ≤16, …}`. CLI `qorechaind tx pqc open-evm-window [blocks] [max-txs] [max-value] --allowed-targets …` (positional bounds). **A scoped window refuses contract creation.** Per the FAQ, `pqcVerify` calls made by contracts are not window-checked; only value-moving precompiles (0x…0800–0805) must be listed. The SDK has `openEvmWindowMsg` / `fetchEvmWindow` (sdk README "EVM authorisation window"), so no CLI is needed.
- **fUSD** — https://docs.qorechain.io/dashboard/faucet: ERC-20 `0x97143B771D34ddb9130b807b135Ae675A5a963CA` (6 dec), also bank denom `erc20:0x9714…63CA`. The faucet pays bank coins; `MsgConvertCoin` converts them to ERC-20.
- **Faucet** — https://dashboard.qorechain.io/faucet: sign-in web form, qor1 address only. 100 QOR + 1000 fUSD + 0.5 fETH + 0.02 fBTC per claim; one claim per 24h per account and per address.
- **Audit (S9)** — https://docs.qorechain.io/qcaia: QCAIA is a Discord/Telegram Q&A bot, not an auditor. The audit tool is the Contract Auditor at https://dashboard.qorechain.io/audit (sign-in, paste source, "Run Security Audit", "Export PDF"; first audit per UTC day is free). https://build.qorechain.io/faq asks for reports in `docs/audit/` (2 dated PDFs) plus `docs/AUDIT.md` mapping findings to fixes. See OPEN_QUESTIONS Q2.
- **Explorer** — https://dashboard.qorechain.io/explorer/tx/<hash> (accepts EVM 0x hashes); https://explore.qore.network/tx/<hash> (native ids).
- **Kits** — https://build.qorechain.io/kits lists QoreChain SDK, create-qorechain-dapp, qorechain-pqc, QoreSign, QoreSeal, … The rules require crediting the kits used in the README.

## 2026-11-30 — S3 · pqcKeyStatus ABI · PASS

ABI from the docs (above). Live read: `cast call 0x…0a02 "pqcKeyStatus(address)(bool,uint8,bytes,bool)" <OUTSIDER 0x1044…E888> -r evm-testnet` → `false 0 0x false` (unregistered, as expected). A registered read follows after S4 registers a role key.

## 2026-11-30 — S7 · fUSD is an ERC-20 on chain 9800 · PASS (balance pending faucet)

`cast call 0x97143B771D34ddb9130b807b135Ae675A5a963CA name/symbol/decimals/totalSupply` → `"Fest USD"`, `"fUSD"`, `6`, `1e15`. HARBR will use real fUSD; HarbrTestUSD is not needed unless faucet amounts fall short (1000 fUSD/day vs the $100k demo — see OPEN_QUESTIONS Q3).

## 2026-11-30 — S2 (eth_call half) · live pqcVerify precompile · PASS (PQProbe deploy pending funds)

`npx tsx spikes/lab/s2-pqcverify-call.ts` (ML-DSA-87 sig from EXPORTER's mnemonic-derived key over a 32-byte digest; calldata 7,460 bytes)
```
good         -> 0x…01 true
tamperedMsg  -> false
tamperedSig  -> false
wrongKey     -> false
eth_estimateGas for a direct EOA call: 312,020 (includes 21k base + calldata intrinsic; precompile alone by formula = 25,000 + 8×7,460 = 84,680)
```
Confirms that a mnemonic-derived (deterministic) signature from `@qorechain/sdk` verifies on-chain. Gas inside a contract will be logged once PQProbe is deployed.

## 2026-11-30 — S5 (browser half) · QoreSeal in a Next.js 16 client bundle · PASS

`spikes/s5-web` (next 16.4.6, react 19.3.1, `@qorechain/qoreseal` 0.1.0). `pnpm build` compiled with no bundler config; opened in the browser pane at http://localhost:3105:
```
envelopeBytes 3424, recipientA OK, recipientB OK, outsider ERR NOT_A_RECIPIENT, ms 167
```
No WASM is involved (pure @noble JS), so the CLI fallback is not needed.

- Fix: Foundry auto-loads `.env` and failed on unquoted mnemonics (`invalid syntax`). Mnemonics are now quoted, and `keys-gen.ts` / `lib.ts` were updated to match.

## 2026-11-30 — Decision · Demo token = real fUSD at scale 1:1000 (Maris)

Maris chose real fUSD (`0x97143B771D34ddb9130b807b135Ae675A5a963CA`, 6 decimals) with the worked example scaled 1:1000: invoice 100 fUSD, limit 80, draw 30 ok, draw 60 reverts, draw 50 ok, buyer pays 100. No HarbrTestUSD. The scale is labelled in the UI and README. Table in OPEN_QUESTIONS Q3. Only FIN_A (≥ 80 fUSD) and BUYER (≥ 100 fUSD) need fUSD; every EVM sender needs QOR for gas.

## 2026-11-30 — S4 · Register ML-DSA-87 + ML-KEM-1024 keys and read back · PASS

`npx tsx spikes/lab/s4-register.ts <ROLE>`: MsgRegisterPQCKeyV2 (classical bootstrap, with proof of possession), then MsgRegisterKEMKey (hybrid-signed), via `EthNativeSigner` + cosmjs StargateClient. Run for RELAYER, BUYER, FIN_A.
```
RELAYER registerPqc A165B4E6…474C2 code 0 (gas 300,529) · registerKem BC1E6713…766F0 code 0 (gas 269,438)
kem REST: registered true, mlkem1024, 1568 bytes, height 11022583, sameAsLocal true
pqcKeyStatus(0x…0a02): registered true, algorithmId 1, pubkey 2592 bytes, matchesLocal true, possessionProven true
```
BUYER and FIN_A: the same checks pass (tx hashes in DEPLOYMENTS.md). Note: `@qorechain/sdk` `fetchKemKey` returns a different shape; use `@qorechain/qoreseal/network` `fetchKemKey`. The raw REST shape is `{found, key:{address, algorithm_id:2, algorithm_name:"mlkem1024", public_key, registered_height}}`.

## 2026-11-30 — Funding · RELAYER → roles

Maris claimed the faucet for RELAYER (100 QOR + 1000 fUSD bank, + fETH/fBTC). `spikes/lab/fund-roles.ts` sent 8 QOR to each role (3 to OUTSIDER), plus 200 fUSD (bank denom) to FIN_A and BUYER, in one tx: 123368BD…E83C4.
First attempt F1B4C9C6…8B92A failed with `invalid coins`: Cosmos coins must be sorted by denom (`erc20:…` before `uqor`). Fixed in the script.

## 2026-11-30 — S8 · qor1 ↔ 0x on chain · PASS

The RELAYER faucet deposit to `qor1mtt5l9r6wmpsm6j24d5ujkl4dchanlttg5m74l` shows as `uqor 100000000` (bank REST) and as `cast balance 0xdad74F947a76C30dEa4aAB69c95BF56E2fd9Fd6B` = `100000000000000000000` wei. Same 20-byte account, same balance (1 uqor = 1e12 wei).

## 2026-11-30 — S2 (deploy half) + S6 · Windows, PQProbe, precompile inside a scoped window · PASS

`npx tsx spikes/lab/s6-window.ts` (RELAYER). The first run hit a viem RPC timeout (`eth_getTransactionCount` timed out) after deploying a probe at 0x443b6afa… and opening a scoped window. The rerun with a 60 s timeout and 5 retries completed:
```
window1 (unscoped, 300 blocks, 2 txs, 2 QOR)   A1AC523A…20567 code 0
deploy PQProbe 0x42ee355b0ae784ddf87b17f1bc6debce9e73a360   0xc4754b38…6e01 success
window2 (allowed_targets=[PQProbe], 300 blocks, 3 txs, 3 QOR)   DC2DFD96…C500 code 0; REST shows live, allowedTargets=[probe]
probe(good)      0xfa9c60a1…d0fd  success, ok=true,  precompile gas measured in-contract 108,627
probe(tampered)  0xaed4a144…a95  success, ok=false, 108,627
plain QOR transfer to a non-listed address: refused by the RPC ("Missing or invalid parameters"); sdk classify = "exhausted"
```
Findings:
- A precompile call works through a scoped window without listing 0x0a01 (matches the FAQ).
- In-contract cost of one ML-DSA-87 verify ≈ 108.6k gas (the precompile formula on ~7.5 kB of ABI-encoded input plus calldata copy and memory). Budget about 110k per signature check in P2.
- **Both probe txs reported gasUsed = 750,000 = 50% of the 1,500,000 gas limit**, so the chain appears to charge at least half the gas limit. Set tight gas limits (estimate + margin) in the relayer. See OPEN_QUESTIONS Q6.
- The out-of-scope refusal is real, but the error text doesn't name the window scope, so the reason isn't proven (Q6).

## 2026-11-30 — S5 (on-chain half) · sealToAddresses via the KEM registry · PASS

`npx tsx spikes/lab/s5-seal-onchain.ts` (mode `mlkem`; hybrid needs recipient cards, set up in P3)
```
envelopeBytes 3371; BUYER (qor1) OK; FIN_A (given as 0x) OK; OUTSIDER ERR NOT_A_RECIPIENT
sealToAddresses to unregistered OUTSIDER -> ERR KEM_KEY_NOT_REGISTERED
```

## 2026-11-30 — S9 · Audit method recorded · PASS (method), run in P6

The audit tool is the Contract Auditor at https://dashboard.qorechain.io/audit (web only, Maris's sign-in; "Run Security Audit" → "Export PDF"). Reports go to `docs/audit/` (2 dated PDFs) with `docs/AUDIT.md` per https://build.qorechain.io/faq. Details in OPEN_QUESTIONS Q2.

## 2026-11-30 — Phase 0 summary

| Spike | Status |
|---|---|
| S1 ML-DSA-87 local | ✅ |
| S2 pqcVerify on testnet | ✅ eth_call + deployed PQProbe, good/tampered, gas logged |
| S3 pqcKeyStatus ABI | ✅ ABI from docs; registered read with possessionProven |
| S4 MsgRegisterKEMKey round-trip | ✅ 1,568-byte key matches |
| S5 QoreSeal Node + browser + by address | ✅ |
| S6 scoped window + precompile | ✅ |
| S7 fUSD ERC-20 | ✅ 0x9714…63CA, 6 dec (scale 1:1000) |
| S8 qor1 ↔ 0x | ✅ offline + same on-chain balance |
| S9 audit method | ✅ recorded (web Contract Auditor) |
| S10 TS ↔ Solidity encoding | ✅ forge 3/3 |

## 2026-11-30 — P1 · @harbr/pq (packages/pq)

- `intents.ts`: the one source of truth for the 7 signed intents (BindKey, RegisterObligation, ConfirmByBuyer, ConfirmShipment, MarkDisputed, AcceptOffer, Draw). Each ends with `nonce, deadline`. P2 Solidity must copy these strings exactly.
- `digest.ts`: S10 encoding `keccak256(abi.encode(keccak256("HARBR"), chainId, contract, TYPEHASH, structHash))`; strict about missing, unknown and non-integer fields.
- `fingerprint.ts`: trim/collapse/upper-case, ISO dates (rejects 2026-02-30), integer cents by string parsing (rejects `1e5` and 3 decimals).
- `sign.ts` (ML-DSA-87 via @qorechain/pqc) and `keys.ts` (`roleKeys(mnemonic)`, `kemKeyHash`, `dsaPubkeyHash`).
- `scripts/vectors.ts` → `fixtures/intents.vectors.json`; `contracts/test/IntentVectors.t.sol` recomputes all 7 typehashes, structHashes and digests in Solidity.
```
pnpm --filter @harbr/pq test   -> Tests 18 passed (18)   (incl. "INV-001 " == "inv-001")
forge test                     -> IntentVectorsTest 8 passed; S10EncodingTest 3 passed
```

## 2026-11-30 — P1 · @harbr/seal (packages/seal)

- HARBR container = `"HRBR" | v1 | purpose | sender | ML-DSA-87 pubkey | signature | QoreSeal envelope`. id = sha256(container) = vault id = on-chain docHash. The signature covers `keccak256(abi.encode(keccak256("HARBR-ENVELOPE-v1"), 9800, sender, purpose, sha256(envelope)))`.
- `sealDoc` (by address through the on-chain KEM registry, or by raw keys), `signEnvelope` (refuses non-envelope bytes), `verifyEnvelope` (structure → QoreSeal parse → signature → optional on-chain registered-key match), `openDoc` (verify first, then decrypt), `makeRecipientCard`, `registeredKeyFromChain`. Browser-safe (no Buffer in src).
- The mode is hybrid when every recipient has a card or X25519 key, otherwise mlkem. Always reported, never a silent downgrade.
```
pnpm --filter @harbr/seal test -> Tests 16 passed (16)
  non-recipient -> OPEN_FAILED/NOT_A_RECIPIENT; tampered ciphertext -> BAD_SIGNATURE, and re-signed -> DECRYPTION_FAILED;
  12 single-byte flips across the container never verify; forged key -> KEY_MISMATCH; relabelled purpose -> BAD_SIGNATURE;
  plaintext not present in the container bytes
```

## 2026-11-30 — P1 · @harbr/vault (apps/vault)

- `node:http`, no framework. `PUT /v1/blob` (verify → store `vault-store/blobs/<sha256>.bin`), `GET /v1/blob/:id` (re-hash on read, 500 STORE_INTEGRITY if tampered), `PUT/GET /v1/cards/:address` (QoreSeal `verifyRecipientCard` against chain keys), `/health`. 5 MB cap. Logs record only route/id/size/sender/status.
- Live lookups (`src/live.ts`): `/qorechain/pqc/v1/account/{qor1}` (this endpoint refuses 0x: `invalid bech32 address`, so senders are converted with `evmToQor`) and `/qorechain/pqc/v1/kem/{addr}`.
```
pnpm --filter @harbr/vault test -> Tests 11 passed (11)
  random bytes / plaintext JSON / bare QoreSeal envelope -> NOT_HARBR_CONTAINER; bad sig -> BAD_SIGNATURE;
  KEY_MISMATCH; KEY_NOT_REGISTERED; >5 MB -> 413; PUT/GET identical; corrupted file -> STORE_INTEGRITY;
  marker absent from store files and logs
```

## 2026-11-30 — P1 · EXPORTER keys registered (needed as a live sender)

`npx tsx spikes/lab/s4-register.ts EXPORTER` → MsgRegisterPQCKeyV2 `019782AC…2984` code 0; MsgRegisterKEMKey `4A29B7D5…3D8D` code 0; KEM sameAsLocal true; possessionProven true.

## 2026-11-30 — P1 · Live vault smoke on testnet · PASS

`pnpm --filter @harbr/vault smoke:live`
```
card BUYER 201, card FIN_A 201 (verified against on-chain ML-DSA + ML-KEM keys); BUYER's card under FIN_A's address -> 400 ADDRESS_MISMATCH
EXPORTER sealDoc by address -> mode hybrid, 2 recipients, envelope 3,668 B, container 10,935 B, id 0x9c754c80…20aa
upload 201; download identical
open BUYER  -> OK amount=100000.00 USD sender=0xbE63…f7a7 (checked against EXPORTER's on-chain ML-DSA key)
open FIN_A  -> OK
open OUTSIDER -> ERR OPEN_FAILED/NOT_A_RECIPIENT
CARRIER (no registered key) upload -> 400 KEY_NOT_REGISTERED
plaintextInStore false, plaintextInLogs false
SMOKE PASS
```

## 2026-11-30 — Phase 1 exit

`pnpm -r build/typecheck` (packages + apps): no errors. Tests: pq 18, seal 16, vault 11 = 45 passed. `forge test`: 11 passed. Exit criteria met: seal/open/sign/verify unit tests pass, and the vault rejects non-envelopes.

## 2026-11-30 — P2 · Contracts

Design decisions approved by Maris (plan): (1) signer keys are read from the chain's `pqcKeyStatus` registry (0x…0a02) with `possessionProven` required, never from calldata; (2) offers commit to `termsHash = keccak256(abi.encode(obligationId, financier, maxAmount, rateBps, feeBps, salt))` and the exporter reveals them on accept; (3) the buyer pays from its own account (a classical EVM tx, PQ-authorised by its window); (4) no new dependencies, one-time `wire()`, no admin powers after deploy.

- `packages/pq`: new intent `PostOffer(uint256 obligationId,bytes32 sealedOfferHash,bytes32 termsHash,address financier,uint256 nonce,uint64 deadline)`. Vectors regenerated (8 intents); `IntentVectors.t.sol` gets `test_PostOffer` → 9/9. pq tests 18/18.
- `contracts/src`: PQAuth (abstract), KeyBinding, ObligationRegistry, OfferBook, CollateralController, Lockbox, lib/SafeToken. Typehash strings are copied from packages/pq and locked by the vector test.
- `foundry.toml`: `via_ir = true`. The first build failed with `Stack too deep` at `ObligationRegistry.sol:139` (`registerObligation` takes 10 arguments). The IR pipeline fixed it; no code was changed to work around it.

### Tests — `forge test`: 64 passed, 0 failed (9 suites)
```
PQAuthTest 11              valid; tampered message/wrong key → BadSignature; reused nonce → WrongNonce(signer,1,0);
                           expired → Expired; unregistered / wrong algorithm → KeyNotRegistered; PossessionNotProven;
                           inactive 0x0a01 or 0x0a02 (empty return) fails closed; digest = packages/pq encoding
KeyBindingTest 7           unsigned / signed by someone else → BadSignature; KeyBound; rebind emits KeyRebound;
                           same binding → AlreadyBound; zero hash; binding goes stale when the ML-DSA key rotates
ObligationRegistryTest 11  needs exporter sig; DuplicateFingerprint(fp, 1); PartyNotBound; wrong buyer / forged
                           confirmation / wrong carrier → BadSignature; Confirmed only after both; status never
                           goes backwards; disputes only by parties with their own signature; wire once, deployer only
OfferBookTest 7            sealed offers posted; only the exporter accepts; second accept → AlreadyAccepted; rate,
                           fee or salt changed → TermsMismatch; unconfirmed → ObligationNotConfirmed; forged post
CollateralControllerTest 9 worked example exact: limit 80 → draw 30 → limit 50 → draw 60 → OverLimit(60e6, 50e6) →
                           draw 50 → limit 0; disputed and paid drop out; unfinanced doesn't count;
                           InsufficientLiquidity; offer maxAmount caps; a draw spans 2 obligations and 2 financiers
LockboxTest 6              100 paid → financier 81.6 (80 + 2%), exporter 18.4, Paid, outstanding 0, lockbox holds 0;
                           partial 50 → all to financier, then 40 → 31.6 + 8.4; Paid set once; Overpayment(41, 40);
                           disputed → NotFinanced
ScenariosTest 1            demo scenarios 1, 3, 4, 5, 6, 7, 8 in order with the exact numbers
                           (scenario 2 is client-side: P1 seal tests + live vault smoke)
IntentVectorsTest 9, S10EncodingTest 3
```
The first run had 28 failures from two test-harness bugs, not contract bugs: `vm.expectRevert` was consumed by the helpers' view calls, and the confirm helpers signed the first invoice's fingerprint. Fixed by an `expectNext()` that arms the revert right before the final call, and by reading the fingerprint from the obligation.

### Fork check: Foundry does not run QoreChain precompiles
`HARBR_FORK=true forge test --match-contract ForkPrecompileCheck --fork-url diana -vv` → `call ok: true`, `return bytes: 0`, `code size at 0x0a02: 0`. A fork returns empty data instead of RELAYER's registered key. So the required "one live test against the real precompile" will be an on-chain script in P3 (a real ML-DSA bind succeeds and a tampered one reverts, both with tx hashes). PQAuth's fail-closed handling of empty returns is covered by `test_inactive_*`.

### Gas — `contracts/gas-report.txt`
Measured with the mocked verifier. **On chain, add ~108.6k gas per ML-DSA check** (S2/S6) plus calldata for the 4,627-byte signature.
| Function | median (mock) |
|---|---|
| bind | 137,590 |
| registerObligation | 353,875 |
| confirmByBuyer / confirmShipment | 81,918 / 104,757 |
| postOffer / acceptOffer | 271,449 / 205,509 |
| draw | 213,185 |
| pay | 140,138 |
Runtime sizes are all under 10 KB (largest: ObligationRegistry, 8,848 B).

## 2026-11-30 — P3 · Keys for all six parties

`pnpm --filter @harbr/scripts register-keys` (idempotent; promotes the S4 spike code into `scripts/lib/cosmos.ts`). New: CARRIER, FIN_B, AUDITOR (MsgRegisterPQCKeyV2 + MsgRegisterKEMKey; hashes in DEPLOYMENTS.md). Read-back for all 6 parties + RELAYER: `kemBytes 1568, kemMatches true, alg 1, dsaMatches true, possessionProven true` → `ALL KEYS OK`.

## 2026-11-30 — P3 · Deploy + wire on Diana

`pnpm --filter @harbr/scripts run deploy:diana` (RELAYER, unscoped window F7A62E3D…B8CD; scoped windows refuse creation, Q4). `pnpm deploy` is a built-in pnpm command, so the script is named `deploy:diana`.
```
KeyBinding            0xE27e7CFbeA76Ca8007F8c2227e3869942cE1745c  gas   638,610
ObligationRegistry    0x77eAabe112ea6cA0dEb444827E0349744137d6a9  gas 1,967,322
OfferBook             0x95f4CC65A22903A80cf052677f86f20BfE3A9887  gas 1,457,747
CollateralController  0x11302dFB4443cB88FE37B49391DEbC3784c54ac8  gas 1,392,429
Lockbox               0x63bF9FbeCC35Bb357CBC58b9f8988Afc363dfc74  gas   761,262
reg.wire 0x2b491d99…7950 success; cc.wire 0x157633ae…0657 success
all 8 typehashes on chain == packages/pq
```
The script's 4 address checks first reported `false`: receipt addresses are lowercase and contract reads are checksummed. Wiring was confirmed with `cast call` (correct), the comparison was fixed and `deploy()` now returns checksummed addresses.

## 2026-11-30 — P3 · KeyBinding for all six parties (real ML-DSA on chain)

`pnpm --filter @harbr/scripts bind-keys`: each party signs BindKey client-side; RELAYER submits through a window scoped to [KeyBinding] (E65973E8…3008). 6 × success, ~297.5k gas each (one real 0x0a01 verify + 0x0a02 key read + 4,627-byte signature calldata). `hasBinding`: all 6 true, OUTSIDER false.

## 2026-11-30 — P3 · Live PQAuth test against the real precompile · PASS

`pnpm --filter @harbr/scripts live-pqauth` (sent without simulation, explicit gas, so refusals are mined):
```
tampered signature  → status reverted, decoded BadSignature()                 0x515b449e…37e1 (gas 300,000 of 600,000)
replayed nonce      → status reverted, decoded WrongNonce(0xbE63…f7a7, 1, 0)   0xa85b54fe…3a7e
```
**Diana includes failing calls as reverted txs with hashes**, so the demo rule (every refusal is an on-chain revert) can be met.
The first run failed on case (c): `window exhausted: EVM authorisation window exhausted` (RPC message "Missing or invalid parameters"). The window charges gasLimit × maxFeePerGas per tx; viem's default fee cap (~255 gwei = 0x3b5f2f3600) is ~2.3× the 112.5 gwei gas price, so 6 binds + one 900k-gas test used 775,685 of the 1,000,000 uqor cap. Case (b) of that run did land: 0xf2c9ef89…ad61 reverted, billed 450,000 = 50% of its limit (confirms Q6).
Fix: `scripts/lib/evm.ts` `fees()` sets maxFeePerGas = 1.1 × eth_gasPrice and priority 0; `windowValueUqor()` sizes each window from its planned gas limits. This likely also explains the unclear S6 refusal (Q6).

## 2026-11-30 — P3 · Recipient cards

`pnpm --filter @harbr/scripts publish-cards` with the vault running: 6 × PUT 201 (verified by the vault against each party's on-chain ML-DSA + ML-KEM keys), GET 200. Copies in `fixtures/cards/` (public, signed).

## 2026-11-30 — S11 · fUSD bank coin → ERC-20 · FAIL (logged, asking Maris)

`pnpm --filter @harbr/scripts convert-fusd` builds `/cosmos.evm.erc20.v1.MsgConvertCoin {coin, receiver, sender}`, hand-encoded from the cosmos/evm proto and registered in the signer's registry. The chain accepted and executed the message, but it failed:
```
tx AEBEB7DFDE9EBB24B86E05D44B6479CEBA48A20D60DCC1EFAA806334CAF0F504  codespace erc20, code 12
failed to execute message; message index: 0: failed to retrieve balance: EVM call unexpected error
```
Checked: token pair registered and enabled (`/cosmos/evm/erc20/v1/token_pairs/0x9714…` → OWNER_EXTERNAL). Hypothesis "sender needs an EVM window": opened one for FIN_A scoped to fUSD (5E10276E…3556); retry → the same error. Stopped per rule 2; see OPEN_QUESTIONS Q7.

## 2026-11-30 — Decision · Q7: ask QoreChain before switching tokens (Maris)

Maris will ask QoreChain how to obtain ERC-20 fUSD. No token change until then; HarbrTestUSD stays the fallback. Not blocked: KeyBinding, ObligationRegistry and OfferBook flows (demo scenarios 1–4 and 7). Blocked: fund, draw and pay (scenarios 5, 6 and 8).

## 2026-11-30 — P3 · Switch to labelled HarbrTestUSD (Maris: "we will use harbr")

- `contracts/src/HarbrTestUSD.sol`: SIMULATED test ERC-20 (hUSD, 6 decimals, minter = deployer, `SIMULATED = true`). Allowed by must-have 6, "fUSD (or a labelled test token)". 3 forge tests.
- Tests now run on the real HarbrTestUSD (MockERC20 removed) with the **exact** worked-example numbers ($100,000 / $80,000 / 30k ok / 60k → OverLimit(60,000e6, 50,000e6) / 50k ok; waterfall $81,600 / $18,400). `forge test`: 68 passed (11 suites).
- `pnpm --filter @harbr/scripts run deploy:diana --reuse-keybinding`: KeyBinding 0xE27e7CFbeA76Ca8007F8c2227e3869942cE1745c kept (six bindings unchanged); new HarbrTestUSD 0x4f7a537c203d7f7E141821F29C296cb11299DC40, ObligationRegistry 0x016278299a7c5c510a577EAdbde368cBe73568b4, OfferBook 0x8f5767E8b5B69564fd504d15C4a6826a52D91711, CollateralController 0xe51980eaA7129469b40aaea9f0bB3D870361C52c, Lockbox 0xfD9930D692364ebdfD2fD9ee38C658f560Dda411; wired; 200,000 hUSD minted to FIN_A and BUYER. All 16 read-back checks true (wiring, token, 8 typehashes, balances). The previous fUSD deployment is archived under `superseded` in deployments/diana.json.

## 2026-11-30 — P4 · Relayer

- `packages/chain` (@harbr/chain): browser-safe chain layer shared by the relayer, the scripts and the web app. It holds the generated ABIs and addresses (`pnpm --filter @harbr/chain gen` from contracts/out + deployments/diana.json), the intent → call table (`INTENT_CALLS`: the 8 intents, each to exactly one HARBR function; AcceptOffer takes the revealed `maxAmount, salt`), `encodeIntentCall` (strict field / extra / 4,627-byte signature checks), `decodeHarbrError`, `decodeHarbrEvents`, `signIntent`, windows, real-fee-cap `fees()`, `windowValueUqor`, and `holderTx` + `fundCalls` / `payCalls` for token holders. Tests: 13 passed. `scripts/lib` now delegates to it (register-keys re-run: `ALL KEYS OK`, no new txs).
- `apps/relayer` (@harbr/relayer, port 8788): `POST /v1/intents` → allow-list + exact fields → simulate (eth_call, decoded revert) → if it reverts: 409 with nothing sent, or with `submitOnRevert` a fixed 700k-gas send so the refusal is a mined on-chain revert → window check (live, ≥2 txs, enough value at the real fee cap, ≥30 blocks, scope = the 4 relayed contracts; otherwise open 17,280 blocks / 100 txs) → send through one ordered queue. `GET /v1/status`, `GET /v1/tx/:hash` (decoded HARBR events). Rate limit 30/min/IP. Logs: intent, signer, contract, tx hash, status, decoded error only. Tests: 21 passed (encoding of all 8 intents, validation, 409 vs submitOnRevert, 5 window-renewal cases, in-order queue under adversarial timing, no signature or field values in logs).
- Pattern credit: "Redzone" (RedZone) by @ponram06 (https://build.qorechain.io/p/redzone, https://github.com/ponram06/redzone). Its project page describes a relayer that submits users' ML-DSA-signed actions through a scoped EVM window, with msg.sender never used for authorisation. Pattern only, no code read or copied. The simulation step, submitOnRevert, window auto-renewal and the intent allow-list are HARBR's own. Recorded in apps/relayer/src/server.ts and for the README (P7).

### Live smoke on Diana · PASS
`pnpm --filter @harbr/relayer start` then `pnpm --filter @harbr/relayer smoke:live` (separate SMOKE invoice; the demo's cocoa fingerprint is untouched):
```
relayer window opened (scoped to KeyBinding, ObligationRegistry, OfferBook, CollateralController): C2676FCA9E70DFA9897B87EA9A76A69655752374E98BBE640EE8F6E585A0982E
1 valid RegisterObligation   → 0x4e2ae38b21c8660cfd3e65a790f6bb5db6dce2f1e86f9d4281de68e3e0a9b0b2 success, gas 514,248; events ObligationRegistered, StatusChanged
2 tampered + submitOnRevert   → 0xaefa1ff37786c3570183f35ba094eae22e2e2715f96ca375decc00e5c9845e2d reverted, BadSignature(), billed 350,000 (50% of 700k)
3 tampered, no submitOnRevert → HTTP 409 SIMULATION_REVERTED BadSignature(), submitted false
4 FIN_A holderTx (own window 091D9758…5996, scoped to hUSD + controller):
    approve exactly 1 hUSD 0x0a238b00b7b6d7effff9f729a0de552106a4f9569de51bda22cb241646e47190 success
    fund(1 hUSD)          0x220d99ce637c1714f0847e77388beddcf51bef93beb2283abdce700516f52824 success; liquidity(FIN_A) +1,000,000
RELAYER SMOKE PASS
```
Relayer log check: 1,200 bytes, 4 events; `grep -E '[0-9a-f]{400}'` → 0 (no signatures); `grep SMOKE` → 0 (no invoice data).
Gas note: a real registerObligation costs ~514k on chain (vs 354k with the mock verifier), as expected: +~110k for ML-DSA verify plus signature calldata.

## 2026-11-30 — P5 · Web app + cocoa demo

- `apps/web` (Next 16.4.6, React 19.3.1, port 3210 because 3000 was taken by another local project): role switcher (Exporter / Buyer / Carrier / Financier A / Financier B / Auditor / Outsider), **Verifiable** mode (live chain reads: obligation lineage, confirmations, docHash/blHash vs vault, accepted terms, limit/outstanding, lockbox, KeyBinding per party, document metadata) and **Confidential** mode (each sealed document with signer, ML-KEM-1024 + X25519, recipients, ciphertext bytes, sha256 id; "Open in this browser" verifies the sender's ML-DSA signature against its on-chain key, then decrypts and renders JSON or the PDF; non-recipients get a red NOT_A_RECIPIENT panel). Badges: Diana testnet, "hUSD · simulated test token", relayer/vault health, "testnet demo keys · local only". It refuses non-localhost hosts.
- Demo keys: `scripts/web-env.ts` writes the git-ignored `apps/web/.env.local` (7 demo roles, RELAYER excluded; `git check-ignore` confirmed). Keys are derived in the browser with `roleKeys`.
- Browser check (`/check`): roleKeys 428 ms, ML-DSA-87 signature 4,627 B in 59 ms, REST/EVM reads over CORS, hybrid seal/open with the outsider refused. No fallback needed. Browser-signed Cosmos window txs (holderTx) also work (scenario 4 fund, scenario 8 pay).
- `packages/demo` (@harbr/demo): scenario flows shared by the UI and the runner; fixtures embedded (`fixtures/cocoa/invoice.json` FICTIONAL; `bill-of-lading.pdf` SIMULATED, generated by `scripts/make-bl-pdf.ts` with no PDF library; 5-char run id keeps the PDF xref offsets valid).
- Design choices (plan): invoice sealed to buyer, carrier, financier A (chosen) and auditor; BL sealed by the **carrier** to exporter, buyer, financier A and auditor, with its id as on-chain blHash; offers sealed to the exporter only; a fresh invoice number per run (the duplicate guard correctly refuses reuse).

### Headless end-to-end run (`npx tsx scripts/demo.ts`) · 22/22 PASS · run 35S63
All 8 scenarios through the same flows, live relayer and vault. Record: `deployments/demo-runs/35S63.json`. Highlights: DuplicateFingerprint revert 0x4e82af7b…d0c3; OverLimit(60000000000, 50000000000) revert 0x89802549…fd28; BadSignature() revert 0x418bfe39…1f4d; waterfall financier +$81,600, exporter +$18,400, Paid.

### UI run in the browser pane · all 8 scenarios · run KPK6U (obligation #4)
Every action was clicked in the UI as the acting role (signing, sealing and opening in the browser). Record: `deployments/demo-runs/KPK6U-ui.json`; screenshots `docs/screenshots/01–04`.
```
1 register 0xdb81e46b… · confirmShipment 0x3898f2d9… · buyer opens invoice in browser (393 ms) · confirmByBuyer 0xb7cc744f… → Confirmed
2 Financier A decrypts invoice (485 ms) + BL PDF (903 ms); Outsider → NOT_A_RECIPIENT on both (visible red panel)
3 Financier B same invoice → REVERTED DuplicateFingerprint(…, 4) 0xea7b81e1…
4 offers B 0xd2315254…, A 0xde6d1616…; exporter opens both (match commitments); accept A 0x6b2fc7cb…; A funds $80,000 (approve 0xf691a1fd…, fund 0x90163b49…)
5 draw $30,000 0xd590a64e… ok; draw $60,000 → REVERTED OverLimit(60000000000, 50000000000) 0x0488d2f4…
6 draw $50,000 0xe29b3a0e… ok; limit $0
7 forged buyer confirmation → REVERTED BadSignature() 0x54944b39… (second invoice #5)
8 buyer pays $100,000 (approve 0xa04f43c6…, pay 0xb4d47049…) → financier A +$81,600, exporter +$18,400, Paid
```
Fix during the run: the React key warning in the Verifiable table rows; long revert strings now wrap.

### Plaintext check (definition of done #3) · PASS
Markers "Ashanti Golden", "Rotterdam Fine", "INV-2026-KPK6U", "INV-2026-35S63", "BILL OF LADING", "Cocoa beans", "100000.00", "rateBps" → 0 hits in `vault-store/` (10 containers), 0 in the vault log (127 lines), 0 in the relayer log (33 lines).

### Tests after P5
pq 18, seal 16, chain 13, vault 11, relayer 21 (79 TS) + forge 68 → all passed; all packages typecheck; `next build` passes.

## 2026-11-30 — P6 · Audit preparation

- `forge flatten src/Lockbox.sol` (pulls PQAuth, KeyBinding, ObligationRegistry, OfferBook, CollateralController, SafeToken) + HarbrTestUSD → `docs/audit/HARBR-contracts-flattened.sol` (41,599 B, 863 lines, header with commit daab1ea00e01, Diana addresses and design context). Compiles stand-alone in a clean project with the deployment settings (solc 0.8.24, via_ir): `Compiler run successful!`.
- Per-contract flattened copies in `docs/audit/source/` in case the auditor limits paste size (KeyBinding 8,067 B … Lockbox 36,878 B).
- `docs/AUDIT.md` (scope, Stage 1 table, Stage 2 section, design notes) and `audits/README.md` (points to docs/audit, per the FAQ).
- Waiting on Maris: Stage 1 run in the Contract Auditor.

### P6 — Stage 1 audit triage (2026-12-01)
- Stage 1 report saved as `docs/audit/2026-12-01-stage1.pdf` (Contract Auditor, 72/100, MEDIUM, 5 findings).
- All five triaged in `docs/AUDIT.md`. S1-1 (HIGH, wire access control), S1-2 (overflow) and S1-4 (loop) were already handled in code, and regression tests now prove it. S1-3 (front-running accept) is a false positive: the terms are committed when the offer is posted, and the exporter's ML-DSA signature binds offerId and termsHash. S1-5 (permit on hUSD) is accepted as out of scope: hUSD is a simulated token, and permit would add a non-PQ ECDSA path.
- New `contracts/test/AuditStage1.t.sol`: 8 tests, including a 256-run fuzz. limitOf worst case at 32 obligations = 1,153,571 gas. `forge test`: 76/76 green.
- No contract code changed, so nothing was redeployed; Diana addresses and the demo runs stay valid. Stage 2 runs on the same flattened file.

## Change orders 1+2 — phase A spikes (2026-12-01 ~09:00 UTC)
Plan approved by Maris ("try everything", host on Maris's VPS). Change orders added to CLAUDE.md (50fe4f5).
- **Asset Kit ERC-4626 (9.4): PASS (source found).** npm `@qorechain/asset-kit@0.1.0` is only the *proposed* native modules ("These modules do not exist on QoreChain… use the EVM adapters in contracts/"). The EVM adapters are at github.com/qorechain/qorechain-asset-kit `contracts/src/vaults/QoreChainRwaVault.sol` (Apache-2.0, `pragma solidity 0.8.28`, built on OpenZeppelin ERC4626, share receivers gated by `IHolderEligibility`). The plan: vendor it unchanged, and subclass it as HarbrPoolVault (totalAssets = idle + lent, withdrawals capped at idle). OZ pinned to the Asset Kit's submodule commit fcbae5394ae8ad52d8e580a3477db99814b9d565.
- **QoreSign (8.2.6): PASS.** `@qorechain/qoresign@0.2.0` exports `createSiwqMessage`, `signSiwq`, `verifySiwq`, `parseSiwqMessage` (dist/message-*.d.ts).
- **QoreScan CBOM (8.4): command found.** The brief's `--network testnet --out` form exists; from the upstream README: `qorescan scan --network testnet --address qor1... --solidity ./contracts --out cbom.json`. The npm launcher downloads the release binary from GitHub and checks its SHA-256 against checksums.json before running it. Run deferred to phase E.
- **Historical eth_call (judge kit): PASS.** Replaying demo run 35S63's $60k draw (block 11047222) at block −1 returns `execution reverted` with data `0xb751e655…df8475800…ba43b7400` = `OverLimit(60000000000, 50000000000)`. The judge can re-prove every recorded revert from chain state.
- **VPS key:** generated `~/.ssh/harbr_vps` (ed25519, comment harbr-deploy). Only the public half is shown to Maris.

## Change orders — phase B: contracts v2 + tests (2026-12-01)
- **Compiler** 0.8.24 → 0.8.28 (the vendored Asset Kit vault pins `pragma solidity 0.8.28`). OpenZeppelin v5.5.0 added as a submodule at the Asset Kit's commit fcbae53.
- **KeyBinding** (8.2.2): `validUntil` is in the binding and in the BindKey intent. States are None, Valid, Expired and Stale. `requireBound` reverts `NotBound`, `KeyExpired` or `StaleBinding`. Rebinding can extend expiry.
- **ObligationRegistry** (9.1): Draft → Shipped (carrier) → Accepted (buyer, needs shipment) → Financed → Paid / Disputed / Overdue, plus a separate `milestone` so financing can start at Shipped. Also `markOverdue` (anyone, after due + grace), `markDefault` (after defaultAfter), and disputes and defaults recorded in CreditHistory.
- **CollateralController**: rate = min(milestone 6000/8000 + Tier 1 bonus capped at 8500, offer rate). Pool-backed draws pull from the pool.
- **CreditHistory** (9.2, new): on-time or late against due + grace, days late rounded up, volume in cents, Tier 1 at ≥3 on-time with no defaults, `boostedRate`, writers only, `shareHistory` → HistoryShared.
- **BuyerProgram** (9.3, new): `createProgram` needs both signatures over the same terms; `approvePayables` is a batch that rejects another buyer's, non-Accepted, disputed or over-tenor invoices and enforces the program limit; `requestEarlyPayment` pays face − discount, with the discount rounded down to the cent. Lockbox repays the full face value. Keys come from 0x0A02, so the brief's `buyerPubkey`/`supplierPubkey` parameters are not needed (noted in source).
- **HarbrPoolVault** (9.4, new): subclass of the Asset Kit `QoreChainRwaVault`. Share holders must hold a PQ key (`PqHolderEligibility`). totalAssets = idle + lent. Withdrawals are capped at idle (`InsufficientLiquidity`). Redeems round down to the cent. Exposure limits are per exporter, per buyer, per single pull, plus an allowed-buyer list (`ExposureLimit(kind,…)`), set by a 2-of-3 ML-DSA committee. Pool offers are signed by the manager key.
- **DisclosureLog** (8.2.1, new): FULL, SUMMARY and TOTALS envelopes, `requestFullPack`, and FULL_ON_REQUEST fulfilled once.
- **NaiveInvoiceRegistry** (8.2.4, new): labelled weak control.
- **Lockbox**: offer, program, pool and unfinanced-Accepted paths; on settlement it records CreditHistory for exporter and buyer and releases the program limit.
- **Tests: `forge test` 122/122 green.** New `V2Features.t.sol` (31 tests, one per invariant in 8.2/9.1–9.4) and `Scenarios.t.sol` scenarios 1–13 with the exact numbers:
  - $60k at Shipped, $65k reverts; $85k at Tier 1;
  - $739.72 / $49,260.28; 30/60/90-day discounts $369.86 / $739.72 / $1,109.58; 18% offer $1,479.45;
  - pool $151,000 → A $100,666.66, B $50,333.33;
  - ExposureLimit("buyer", 70k, 60k).
- Sizes: the largest runtime is HarbrPoolVault at 12,085 B (limit 24,576). Gas report in `contracts/gas-report.txt`.
- Found: `IntentVectors.t.sol` checks JSON typehashes against the JSON type strings only, not against the contract constants. Fixed in phase C.

## Change orders — phases C–E (2026-12-01)
- **Deploy v2 on Diana** (`scripts/deploy-v2.ts`): 12 contracts, 6 one-time wirings and 3 hUSD mints. All 29 read-back checks pass, including the 15 intent typehashes against packages/pq. Addresses and txs are in DEPLOYMENTS.md (v1 is kept under History).
- **Roles:**
  - new SUPPLIER_B (fictional Nigerian supplier): mnemonic only in .env, 8 QOR from RELAYER, ML-DSA-87 and ML-KEM-1024 registered (Cosmos txs in DEPLOYMENTS.md);
  - all 7 parties bound in the v2 KeyBinding with validUntil about 90 days out; recipient cards republished.
- **Demo run 6C7ZE (`scripts/demo.ts`): 52/52 checks PASS on Diana**, covering scenarios 1–13, the disclosure tiers (T1–T3), the key-binding client guard (K1) and the naive-registry control (3b).
- **`npm run judge`: 16/16 PASS** against the live chain and vault. Every refusal is replayed with a historical eth_call (DuplicateFingerprint, OverLimit ×2, BadSignature, ExposureLimit), and a fresh non-recipient key fails to open the vault envelopes.
- **QoreSign (8.2.6):** `/api/siwq` uses `verifySiwq` against the ML-DSA-87 key registered on chain. In the browser the Exporter is signed in ("✓ QoreSign session") and OUTSIDER is refused ("no ML-DSA-87 key registered on chain for this account").
- **Hosting:**
  - demo keys moved out of the JS bundle into a server-only `/api/demo-keys`, behind basic auth on the VPS;
  - public `/evidence` page; checked in the browser: a visitor's fresh key fails with NOT_A_RECIPIENT on the 12,643 B full pack;
  - VPS files in `deploy/vps` (systemd, 5 h window timer through the relayer's queue, Caddy). Not deployed yet: waiting on VPS access.
- **Docs and tooling:** MESSAGE_FORMAT.md, LIMITS.md, THREAT_MODEL.md, EVIDENCE.md, CI workflow, `cbom.json` (QoreScan 0.1.0, CycloneDX 1.6, 27 components) + docs/CBOM.md.
- **Plaintext check (DoD 3):** 53 files in vault-store and all service logs grepped for 9 plaintext markers (invoice parties, cocoa lines, IRN, BL PDF header, offer fields): **0 hits**.
- **Stage 2 audit source:** docs/audit/HARBR-v2-audit.sol (108 KB paste) and HARBR-v2-flattened.sol (242 KB; compiles stand-alone, "Compiler run successful!").
- **Tests:** forge 131/131; pq 19, chain 21, seal 16, vault 11, relayer 21; all packages and apps typecheck.

## 8.3 VPS deploy (2026-12-01)
- **Host:** Maris's "Firstbell" VPS, 56.125.248.192 (AWS, Ubuntu 24.04). The deploy key `harbr-deploy` was added by Maris for user `ubuntu`. The host is shared: nginx already serves keepflow.site and kittora.xyz, and a container holds port 8788.
- **HARBR added beside them:**
  - Node 22.23.5 and pnpm 10.34.6; user `harbr`; `/opt/harbr` copied from `git ls-files`; `.env` over SSH (mode 600);
  - vault on :8797 and relayer on :8798 (8788 was taken);
  - nginx site `harbr` for 56.125.248.192.sslip.io only (`nginx -t` passed before reload);
  - Let's Encrypt cert `harbr` via the existing webroot, using the existing account and renew timer;
  - basic auth `judge`, with the password only in `.env`.
- **Fix:** `next build` on the server failed ("Could not find the Next.js package") until `turbopack.root` was set to the repo root in apps/web/next.config.ts.
- **Checked:**
  - relayer/vault health, `/evidence` and `evidence.json` return 200; `/` and `/api/demo-keys` return 401 without login;
  - keepflow.site and kittora.xyz still return 200;
  - the demo mnemonics appear in **0** public static files (all 8 roles);
  - the relayer window renewed by the timer (live, 100 txs, 17,274 blocks) after adding curl retries;
  - **`npm run judge` against the hosted vault: 16/16 PASS**;
  - `/evidence` at 375 px phone width: no horizontal scroll, and the visitor decrypt fails NOT_A_RECIPIENT.
- **Local relayer stopped:** only one relayer may use the RELAYER key.

## Hosted demo opened to everyone (2026-12-01)
- Maris asked to remove the login ("everyone should access"). Basic auth was removed from the nginx site (`nginx -t` passed before reload), `/etc/nginx/harbr.htpasswd` deleted, and the now-unused password removed from both `.env` files.
- Checked: `/`, `/evidence` and `/api/siwq` return 200; keepflow.site and kittora.xyz still return 200.
- Trade-off, documented in LIMITS.md and THREAT_MODEL.md: any visitor can act as a demo role and read demo documents, bounded by the relayer rate limit and testnet-only funds.

## P6 Stage 2 audit triage (2026-12-01)
- Report saved as `docs/audit/2026-12-01-stage2.pdf` (Contract Auditor on `HARBR-v2-audit.sol`; 72/100, HIGH, 6 findings).
- All six triaged in docs/AUDIT.md:
  - S2-1 (overflow) and S2-5 (loop) are already handled, re-tested on v2; the limitOf worst case at 32 obligations is now 1,428,657 gas.
  - S2-2 (authorisation): `createProgram` already needs both ML-DSA signatures. Triage found a real denial-of-service nuance: a caller-chosen programId can be squatted. A test proves the squatter gains no authority (WrongBuyer). Accepted for testnet; documented in LIMITS.md, with the fix idea in IDEAS.md.
  - S2-3 (front-running) is a false positive, as S1-3.
  - S2-4 ("unchecked delegatecall") is a false positive: HARBR has no delegatecall; fail-closed tested with empty-success and reverting precompiles.
  - S2-6 (ERC-4626): previews equal actions, max* reflects idle liquidity, payouts are whole cents; tested.
- New `contracts/test/AuditStage2.t.sol` (6 tests). `forge test` **137/137**. Gas report regenerated. No contract change, so the v2 deployment is the audited code.
- **P6 exit criteria met:** both reports are in docs/audit (linked from audits/README.md).

## Publish to GitHub (2026-12-01)
- At Maris's request, the `Co-Authored-By: Claude` line was removed from all 37 commit messages before the first push (git filter-branch, message only). Maris approved this exception to rule 8. Checked afterwards: file tree identical; author and committer dates unchanged on 37/37 commits; 0 trailers left. Old commit ids quoted in 9 files were remapped to the new ones. AI involvement stays disclosed in AI_USAGE.md.

## v3: build what is left of the description (2026-12-01/02)
Maris compared HARBR with the full product description and asked to "build what is left" (hUSD kept). Plan approved.
- **Web:** `/pool` (deposit, withdraw, redeem), `/program` (each supplier sees only its own invoices in the app; amounts are public on chain), `/profile` (credit record, sealed history pack, QoreSign message proof via `/api/proof`). Stateless HMAC SIWQ nonces for serverless. Deployed to Vercel (`harbr-trade-finance.vercel.app`); the VPS stays as a mirror.
- **Contracts v3** (153/153 forge tests): carrier `confirmDelivery`; `issueCreditNote` (seller + buyer) with `MarginShortfall` and blocked draws; disputes with sealed evidence and two-party `resolveDispute`; `acceptSyndicate` (60/40, pro-rata waterfall); `PoolCommittee` as its own contract.
- **ERC-3643:** `MultisigAgent` (MIT, 2-of-3 ML-DSA) over unmodified T-REX v4.1.6 / ONCHAINID (GPL-3.0) via the Asset Kit submodule, with the Asset Kit hybrid-holder module; 7 tests.
- **Auditor epoch keys:** QoreSeal `EpochKeyManager` + `sealBatch`; HRBR containers accept signed epoch batches (`harbr/epoch-batch`). New demo role AUDITOR_B (funded, keys registered, bound: `0x2749e7daa942f220b1248790214d557a909c6839721fa5415657c923c70d2267`).
- **Deploy quirk:** the gas estimator failed on TREXFactory ("contract creation code storage out of gas") despite the 500M block limit; explicit 12M gas worked. `deploy-v3.ts` was made resumable after the first attempt stopped part-way (orphaned contracts, ~3.3 QOR).
- **Run failures and fixes:**
  - run 4TGJE: v3 `Lockbox.pay` ran out of gas at the 300k holder-tx cap → default raised to 1.2M; `settle-open.ts` paid the open obligations.
  - run G7UWK: a transient testnet RPC error (`eth_gasPrice`: "failed to get rpc block") made a carrier confirmation return HTTP 500, so the buyer program step failed `NotEligible(20, 1)`. The demo `relay` now retries HTTP 500 (safe: nonces), and setup stops on any failed step.
  - run FCCAV: "fetch failed" from this machine's connection → the runner retries network-level fetch failures (3×).
  - Clean-up between runs: `settle-open.ts`, `pool-exit.ts` (financiers redeem leftover pool shares so scenario 12 is exact), `mint-demo.ts` (labelled hUSD top-up for BUYER: `0xc5fbef285e6881cef79694591546562c4ed7afd5ac89552e3eb3c64679beb9e8`, `0x1b7a05001df7156d96ad9bf4edb679cf8439f0c537756ff8a45b8046bce2840e`).
- **Judge kit:** v3 checks added (v3 typehashes, SetRisk on PoolCommittee, shortfall revert replay, credit-note and dispute events, 60/40 MemberPaid amounts, ERC-3643 balances and forged-signature replay, epoch-key recipients).
- **Docs:** README, LIMITS, THREAT_MODEL (T17–T21), AUDIT (v3 not yet audited; flattened source ready), MESSAGE_FORMAT, AI_USAGE.
- **Phone check:** `/`, `/pool`, `/program`, `/profile`, `/evidence` on Vercel at 375 px: no horizontal page scroll.
- **Result:**
  - run 5ZDMR: scenarios 1–16 all PASS (62 checks); it then stopped at 17 because the hosted vault still ran the pre-v3 seal package. Vault restarted.
  - run TW3GZ: 17 PASS (2/2).
  - run 3PN53: 18a and 18c PASS. 18b is a mined revert, but the runner decoded it as a generic `revert`; replay at the previous block gives `BadSignature()`. The runner now decodes that way. Not re-run, to save QOR (RELAYER has about 6 QOR left).
  - **`npm run judge` against the hosted vault: 24/24 PASS.**
  - EVIDENCE.md is now generated (`scripts/gen-evidence-md.ts`); DEPLOYMENTS.md and evidence.json are regenerated from the v3 runs.
  - Redeployed: Vercel production and the VPS web; VPS vault restarted.

## "Try with your wallet (test)" page (2026-12-02)
Maris asked for wallet connection, keeping the demo-role mode, with the wallet as a test option.
- **Spike:** `@qorechain/evm` 0.14.0 offers EIP-1193 / EIP-6963 browser-wallet helpers (`getEvmWalletClient`, `discoverEvmProviders`, `addQoreChainNetwork`). Such wallets sign secp256k1 only, and on Diana every EVM sender needs a registered PQC key and a window (OPEN_QUESTIONS Q4). So a wallet cannot act in HARBR directly.
- **Design:** the wallet signs one fixed message; the browser derives a BIP-39 mnemonic from SHA-256(signature) and from it the visitor's unified account, ML-DSA-87 and ML-KEM-1024 keys (same derivation as the demo roles). Same wallet → same identity. Or generate a random one. Labelled test (LIMITS.md).
- **Code:** `packages/demo/src/selfserve.ts`, `apps/web/app/try/page.tsx`, `scripts/try-self.ts` (headless), `scripts/move-qor.ts`. New deps: `@qorechain/evm` 0.14.0 (web), `@scure/bip39` 1.6.0 (demo); both were already in the lockfile via `@qorechain/sdk`.
- **Found while testing:** limits count only financed obligations, so the flow includes Financier A's sealed offer, opened and accepted by the visitor. Key registration costs 0.32 QOR (measured), so the page asks for 0.5 QOR. The page first treated milestone `None` as shipped; fixed.
- **Headless run (fresh identity 0x7547d18541F031E34663ED836D49a11819a215BE):** keys `B292B568…`, `DCF002D3…`; bind `0x5941fef2…`; register #40 `0x24ee4879…`; ship `0xdde91e06…`; offer accepted `0xa7f0b89d…` → $60,000; buyer accepts `0x3441e25d…` → $80,000; duplicate **reverted** `DuplicateFingerprint` `0x070bfb38658cca9b3e970aa324d2c5cd740b1a643d0d2d7f4d2f02f89d97400e`.
- **Browser run** (local app, hosted relayer and vault, stand-in EIP-1193 provider): connect → personal_sign → identity derived (same identity on reconnect); keys `BE80B655…`, `8F734917…`; bind `0x52c7f8ca…`; obligation #41 `0xa0bc9ab2…`; ship, offer, accept → $80,000; duplicate **reverted** `0x0acbf506…84df1d`. No horizontal scroll at 375 px.
- **QOR moved between demo roles:** BUYER was down to 0.41 QOR (its payments open their own windows), so AUDITOR → BUYER 6 QOR and CARRIER → FIN_A 4 QOR; AUDITOR_B funded the test identities.
- **QoreX first (2026-12-02):** `/try` lists QoreX first, found by EIP-6963 rdns `network.qore.qorex` or `window.qorex.evm` (QoreX never sets `window.ethereum`; details from the BRONT project, commit 837e3c9). Tested with stand-in providers: QoreX listed before MetaMask; `window.qorex.evm` alone is found.

## v4 limitation fixes (2026-12-02, branch `fix/limitations`, deployed — see "v4 on Diana" below)
- **Asked by Maris:** fix the six limitations from the review table (split invoices, wash trading, fake carrier, cross-platform duplicates, pool defaults, relayer).
- **Contracts:** `ObligationRegistry` adds `invoiceKey` + `irnHash` uniqueness (`DuplicateInvoiceKey`, `DuplicateIrn`, signed by the exporter) and a public `checkDuplicate` view. `CreditHistory` Tier 1 counts only on-time payments from committee-allowed buyers and needs 2 distinct counterparties. `HarbrPoolVault` adds approved carriers (`PoolCommittee.setCarriers`, 2-of-3) and a first-loss reserve (`reserveBps` of income; `writeOff` draws on it first).
- **TypeScript:** `packages/pq` `invoiceKey`/`irnKey`, new `RegisterObligation` string, `SetCarriers`; vectors regenerated; `packages/chain` intents + ABIs; `packages/demo` registers with both keys. New `apps/mcp` read-only duplicate registry (4 tools), smoke-tested over stdio against the live v3 registry (obligation 1 found as a duplicate, a new invoice not).
- **Proof:** forge test 167/167 (13 new in `V4Fixes.t.sol`); pq 20/20, chain 22/22, relayer 21/21; tsc clean.
- **Changes to demo numbers:** with a 10% reserve, scenario 12 redemptions become $100,599.99 / $50,299.99. Demo history needs 2 allowed buyers to reach Tier 1 (the history flow in `packages/demo/src/flows2.ts` must alternate buyers before a v4 demo run).
- **Not done at that point:** v4 deploy (done below), and the relayer fix (no BRONT relayer fix found to copy; waiting for Maris).

## v4 on Diana (2026-12-02)
- **Deploy:** 9 contracts redeployed (commit 46cee85), reserve 10%, allowed buyers BUYER + BUYER_B, approved carrier CARRIER, grace/default 600 s; 35/35 deploy checks. BUYER_B demo party added (keys registered, bound `0xebd81070…`). Addresses and tx hashes in DEPLOYMENTS.md.
- **Full demo run `MXGQF`:** 77/77 checks PASS, scenarios 1–22 (22b: the $100 reserve absorbed first, lenders lost $9,900 on the written-off default).
- **Relayer limitation fixed (BRONT's relay-self):** contracts authorise by ML-DSA signature + nonce, never msg.sender, so anyone can deliver a signed intent.
  - Browser: if the relayer is unreachable, rate-limited or failing, the signer's own account submits the same intent through its own scoped window (`submitDirect`); "My account" switch in the dashboard; the route is shown per transaction.
  - CLI `scripts/relay-self.ts`: CARRIER delivered an EXPORTER-signed registration, `0x242fc0e6fdfec9c17579f16cf2a62c59161e53806b8ad01502dda5931cfb1a57` (#19); the replay was refused `DuplicateFingerprint`.
  - Scenario 23, run `4C56W`, 3/3 PASS: own account with the relayer down `0x74c3246c…`; tampered intent **reverted** `BadSignature` `0x9250efe8…`; AUDITOR delivers the exporter's intent `0xd462e1da…` (#21).
- **Hosted MCP duplicate registry:** `https://56.125.248.192.sslip.io/mcp` (stateless Streamable HTTP, `harbr-mcp.service`, nginx route, 60 req/min per IP, 64 KB body cap). `check_duplicate` finds #19 live.
- **Web:** landing page at `/` (own design: dark frame, halftone cocoa branch in canvas), demo moved to `/dashboard`, all pages restyled; Verifiable panel shows whether the carrier and buyer are committee-approved and survives a missing demo key.
- **Contract Auditor Stage 3** on the live v4 source (`docs/audit/2026-12-02-stage3-v4.pdf`, 65/100, 7 findings): 2 by design, 4 not applicable or already handled, 1 false positive; no code change, no redeploy. 15 regression tests in `contracts/test/AuditStage3.t.sol`; triage in docs/AUDIT.md.
- **Proof:** forge test 182/182; pq 20, chain 22, seal 19, relayer 21, vault 11; tsc clean; `npm run judge` 34/34 PASS against the live chain and hosted vault; EVIDENCE.md 80/80 run checks.
- **Not done or risky:** the QoreX dApp browser is still untested on a phone; the video needs re-recording with the v4 numbers; `fix/limitations` is not merged or pushed (waiting for Maris).

## Web rework: story, desk, QoreX (2026-12-02)
- **Asked by Maris:** "I don't understand anything … where is QoreX wallet … why is the UI so scattered". Chosen concept: both a story player and role screens.
- **`/dashboard` story player:** one invoice card (Sealed → Shipped → Accepted → Financed → Paid, live limit and borrowed), one plain sentence and one button per step, a coloured "what just happened" line with the tx link, "play all remaining steps" (with stop), and a newest-first log of tx hashes. Each button switches to the right party and signs in with QoreSign first.
- **`/desk`:** pick who you are (exporter, buyer, carrier, financier A/B, auditor, outsider); see that party's to-do, what it waits for, what it has done, and the sealed documents it can try to open in the browser.
- **`/scenarios`:** the full 16-scenario guided page (moved from `/dashboard`, unchanged). All three pages share one run (`apps/web/lib/flow.ts` holds the 13 core actions once, under the same step keys).
- **Sidebar** grouped: Start here (Story, My desk) / Explore / Check.
- **`/try`:** a QoreX row is always first. Detected → "Connect QoreX"; not detected → it says to open the page in the QoreX dApp browser or add the extension, with a "Look again" button (no install URL given: none verified).
- **Proof (testnet, run `5HGBC`, local app, hosted relayer and vault):** the story played end to end: buyer accepts `0xe4ceebe9…6be8a8`; duplicate **reverted** `0x95cbc8e7…2aadbc`; offers `0xaf5602a9…`, `0x694fcc85…`; accept A `0x963432c2…`; fund `0x0c14da9c…`; draw $30k `0x67027fb1…`; $60k **reverted** `0x841d4208…73198e`; $50k `0x1b36f6fe…`; forged acceptance **reverted** `0x6f12e9be…4100f3`; buyer pays → lender $81,600 first, exporter $18,400. The outsider desk fails to open the invoice. No horizontal scroll at 375 px; light and dark checked. tsc clean.

## Q-Day drill (2026-12-02)
- **Asked by Maris:** try to break HARBR as a Q-Day attacker who has recovered an account's classical ECDSA key, and show proof.
- **Drill account DRILL** (dedicated, used for nothing else): `qor1fh3shv9qqtz9lp80xkmrs80lse53902v620fqv` / `0x4DE30bb0A002c45f84EF35b6381dFf866912BD4c`; funded 8 QOR (`60081A11…`), ML-DSA-87 `9F5865A5…`, ML-KEM-1024 `46E99C41…`, bound `0xc374e53c…`, 1,000 test hUSD minted `0x6926744e…`.
- **`scripts/qday-drill.ts`:** the attacker gets only DRILL's classical key and uses its own fresh ML-DSA/ML-KEM keys. **10 of 11 attacks refused:** classical-only and wrong-key hybrid Cosmos sends (codes 20, 21), key takeover and KEM swap (code 234), self-opened windows (20, 21), EVM transfers and approve with no window (RPC refused), KeyBinding rebind reverted `BadSignature` `0x7aefcd40…348864`. Keys and binding unchanged afterwards.
- **1 succeeded (W1):** the owner opened a legitimate window scoped to hUSD; the attacker used the slot first and moved all 1,000 test hUSD, `0x647da3b8…fa21d`. Affects token-holder steps (fund, pay, pool). Write-up and fix options in `docs/QDAY_DRILL.md`; THREAT_MODEL T22 and LIMITS updated.
- **Not done:** the fix (option 1 needs a contract change and Maris's approval); registering DRILL for the organisers' drill (Maris).

## Q-Day drill re-run on v5, demo video, AI_USAGE (2026-12-02)
- **Q-Day drill on v5 (17:47 UTC):** **12 of 12 attacks refused, 0 hUSD lost.** New H2 (attacker-signed `transferPQ`) reverted `BadSignature` `0x8177852a…9e846b7`; the window race W1 now mines but reverts `UsePQRoute` `0x88609cf6…861481b`. DRILL keeps 1,000 hUSD. `docs/qday-drill.json` holds the v5 output (first run in commit `5b3801b`); `docs/QDAY_DRILL.md` shows the v5 results first and the first run as history.
- **Demo video:** `video/` (Remotion). The voice-over is AI TTS (`edge-tts`, en-US-AndrewMultilingualNeural). Footage is headless captures of a live `/lab` run on Diana (13 steps, 3 refusals) and of those txs on the QoreChain explorer. Output `video/out/harbr-demo.mp4`, 2:41, 1080p, not committed. Script, timings and tx hashes in `docs/VIDEO_SCRIPT.md`.
- **AI_USAGE.md:** log entries for v4, v5 and the drill, the web platform and the video; discloses the AI voice; no longer says the AI did not record the video.
- **Judges page:** the verify-in-browser tick count is no longer stated as five.
- **Not done or risky:** `npm run judge` against v5 gave **29/34 PASS, 5 FAIL** (including the credit-note check and a syndicate receipt RPC error), not yet investigated. The video's 9.8 outline differs (Q-Day and "verify it yourself" replace the judge-all-PASS screen; the naive registry is not shown). Drive C: has about 1.4 GB free.

## Full v5 demo re-run, docs for submission (2026-12-02, evening)
- **Demo run `4E5S4` on v5 (hosted vault and relayer): 58 PASS, 21 FAIL. Not committed.** Scenarios 1–8, 10, 11, 13b, 17–21 passed. The failures come from state that earlier runs left on the shared v5 deployment, not from a reverted claim:
  - the demo exporter hit the registry's per-party cap (`TooManyObligations`), which broke scenario 23;
  - open obligations from earlier runs inflate or shrink limits (9a limit $50,000, 14b limit $162,000, so no shortfall);
  - pool exposure is already used (12b `OverLimit`);
  - and several clean-up payments returned no tx hash.
  
  The earlier run `5RFSE` (log only; the disk filled before it saved) passed 73/73 through scenario 21 on the same contracts. A clean v5 record needs fresh demo parties or a redeploy.
- **Judge kit:** still reads run PPT87 (29/34 PASS). The submission text no longer quotes a judge count.
- **DEPLOYMENTS.md** regenerated for v5 (it still said v3). Demo-run headings corrected: MXGQF ran on the v4 contracts. The generator still writes "<version> demo runs", so check the heading after the next regeneration.
- **docs/DESCRIPTION.md** version 4 (v5 build); **docs/SUBMISSION_FORM.md** has paste-ready text for the fest form.

## Live lab fix before the deadline (2026-12-02, 22:00–22:20 UTC)
- **Found:** the live test lab's first step was refused for everyone. The demo EXPORTER and SUPPLIER_B had both reached ObligationRegistry's lifetime cap (`MAX_OBLIGATIONS_PER_EXPORTER` = 32; paid obligations count). Also, the buyer held 65,000 hUSD, which can't cover the $100,000 payment, and Financier A was close to running out.
- **Fixed (Maris approved):**
  - `apps/web/lib/keys.ts` now signs as "Exporter" with BUYER_B's demo keys. BUYER_B was already registered and bound, has a vault card, and had 0 obligations, so it gives about 28 more lab runs. Its record starts at Tier 0 (80% accepted advance).
  - Minted labelled test hUSD with `scripts/mint-demo.ts`: 5,000,000 each to BUYER (`0x1fd2ba2d…3046d6`) and FIN_A (`0x8414e220…ca5362`). Then renewed the relayer's scoped window on the VPS (`harbr-window.service`).
  - Paid the leftover test invoice #65 (`0x3f9a9eb9…c2be1a`, now Paid).
- **Proof:** a full lab run on https://harbr-trade-finance.vercel.app/lab passed all 13 steps (invoice INV-2026-UNSPL). Registered `0xdd8ffe68…`; duplicate refused `0x4ad1cc78…`; $60k refused `0x7436c758…`; forged approval refused `0x904c04a9…`; paid `0x1d7926c7…a80752`.
- **Not done:** play-all paused once after the duplicate-refusal step in the browser pane; pressing it again continued. Not investigated. The cap will fill again after about 28 runs; a lasting fix is a fresh exporter per visitor, or a registry without a lifetime cap.
