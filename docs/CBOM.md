# HARBR cryptographic bill of materials (QoreScan)

`cbom.json` in the repo root is a **CycloneDX 1.6** CBOM produced on 1 Dec 2026 by QoreScan Community (`@qorechain/qorescan` 0.1.0). The npm launcher checks the release binary's SHA-256 against the digests shipped in the package before running it. Command:

```
npx @qorechain/qorescan@0.1.0 scan --network testnet --address <each party's qor1> --solidity ./contracts/src --out cbom.json
```

The scan covered:
- QoreChain Diana's live state: protocol features, active precompiles, validator key types;
- each of the 7 HARBR parties' on-chain PQC and KEM keys;
- the HARBR Solidity sources.

QoreScan says of itself: "an inventory aid. It is not a certification, an audit or a legal opinion."

| Algorithm | Class (QoreScan) | NIST PQ category | NIST IR 8547 | Where found |
|---|---|---|---|---|
| **ML-DSA-87** | post-quantum | 5 | not scheduled for deprecation | `PQAuth.sol` (pqcVerify / pqcKeyStatus precompiles), `PqHolderEligibility.sol`, the 7 parties' registered keys, the EVM params |
| **ML-KEM-1024** | post-quantum | 5 | not scheduled for deprecation | the 7 parties' registered KEM keys (`/qorechain/pqc/v1/kem/…`) |
| Keccak-256 | symmetric (hash) | — | not a NIST algorithm | typehashes, fingerprints, commitments in the contracts (40 occurrences) |
| ECDSA secp256k1 | quantum-vulnerable | 0 | deprecated after 2030, disallowed after 2035 | each account's classical key (EVM lane, Cosmos bootstrap) |
| Ed25519 | quantum-vulnerable | 0 | deprecated after 2030, disallowed after 2035 | the validator set's consensus keys (chain level, not HARBR) |

**Reading the scan:**
- Every HARBR authorisation and every document key exchange uses NIST category-5 post-quantum algorithms.
- The quantum-vulnerable entries are the classical EVM transaction signature that every EVM lane uses today, and the chain's own validator keys. HARBR does not rely on either for authorisation: see LIMITS.md "Post-quantum coverage".
- The Solidity scan found no `ecrecover` use in HARBR contracts.
- Protocol features reported active on Diana include `evm-pqc-authorisation-window`, `pqc-sign-bytes-v2` and `pqc-registration-integrity`.
