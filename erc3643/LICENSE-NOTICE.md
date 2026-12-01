# Licences in `erc3643/`

HARBR is MIT-licensed. This folder is separate because the ERC-3643 reference implementation it deploys is GPL-3.0.

| Path | Licence | Notes |
|---|---|---|
| `lib/qorechain-asset-kit/` | Apache-2.0 (Asset Kit), with T-REX v4.1.6 and ONCHAINID under **GPL-3.0** in its `contracts/lib/` | Git submodule, pinned at `7b12e4d`, **unmodified** |
| `src/MultisigAgent.sol` | MIT | HARBR's own 2-of-3 ML-DSA agent. It does not import T-REX; it only calls the deployed token and identity registry. |
| `src/HarbrMocks.sol` | MIT | Re-exports HARBR's test mocks for the PQC precompiles |
| `src/AssetKitBuild.sol` | Apache-2.0 | Imports the Asset Kit guard and compliance module so their artifacts get built |
| `test/`, `script/` | **GPL-3.0-or-later** | Compiled together with T-REX and ONCHAINID |

Credits:
- ERC-3643 / T-REX by Tokeny (https://github.com/TokenySolutions/T-REX, GPL-3.0);
- ONCHAINID (https://github.com/onchain-id/solidity, GPL-3.0);
- QoreChain Asset Kit (https://github.com/qorechain/qorechain-asset-kit, Apache-2.0).
