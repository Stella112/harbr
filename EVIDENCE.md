# HARBR evidence — every claim mapped to a transaction or file

**Network:** QoreChain Diana testnet, chain 9800.
- Explorer: `https://dashboard.qorechain.io/explorer/tx/<hash>`.
- Contracts and roles: [DEPLOYMENTS.md](DEPLOYMENTS.md).
- Full run record: [`deployments/demo-runs/6C7ZE.json`](deployments/demo-runs/6C7ZE.json), 52/52 checks.

**Check it yourself, no keys needed:** `npm run judge`. It runs 16 checks against the live chain and vault and replays every refusal with a historical `eth_call`. The hosted page `/evidence` also lists all of this and lets any visitor fail to decrypt a sealed pack in their own browser.

## Encrypted Apps category requirements

| Requirement | Evidence |
|---|---|
| ML-KEM-1024 encryption | QoreSeal hybrid ML-KEM-1024 + X25519 envelopes sealed in the client (`packages/seal`, `MESSAGE_FORMAT.md` §3). Example: invoice container `0x181ffc0f…f3ab` (10,019 B) and full pack (12,643 B) in the vault; `npm run judge` checks both are ciphertext only. |
| Recipient keys registered on chain | MsgRegisterKEMKey per party (DEPLOYMENTS.md history table). SUPPLIER_B: `C3723EADB03B82CE410D71C75A248A3DC1762DF3FDFB5AE9FBCDB8642A820B34`. Readable at `/qorechain/pqc/v1/kem/{qor1}`; listed in `cbom.json`. |
| Recipient keys bound to an ML-DSA identity | `KeyBinding.bind`: an ML-DSA-87 signature over the KEM key hash, checked on chain, with `validUntil`. EXPORTER `0x22403f52…9aee`, BUYER `0x92c58ef0…289f`, CARRIER `0x0e2fe745…60d2a0`, FIN_A `0x2944126e…506b`, FIN_B `0xcc21d4ee…0b82`, AUDITOR `0xa37906df…e7d7`, SUPPLIER_B `0xc3589575…7d8d82`. |
| Encryption and decryption client-side | Sealing and opening run in the browser (`packages/demo` flows, `apps/web`). Run checks 1a, 1d, 2a, 2b, 4b and T3. The vault store and logs hold ciphertext only (plaintext grep, BUILD_LOG). |
| A non-recipient visibly fails | Run checks 2a and 2b: OUTSIDER, FIN_B and AUDITOR get `OPEN_FAILED / NOT_A_RECIPIENT` on tiers not sealed to them. The `/evidence` page lets a visitor fail too. |

## Core features (CLAUDE.md §3)

| Claim | Evidence |
|---|---|
| Obligation registered with the exporter's ML-DSA signature | `0xa8993359e4beb16930a45de5c92cbbf4a2936e4e076a8d7be17526a807ee474a` |
| Double financing refused | `0xb7ec4de2ad1de7f32f73e6ed875173920222f9dde589fe550d752c60112fa255` **reverted** `DuplicateFingerprint` |
| Weak control fooled (NaiveInvoiceRegistry) | Same invoice registered twice: `0x1a3a5eae…b9f6`, `0x49e98158…30cc`. Financed by A `0xf839b817…aa7bb` **and** by B `0x77142c24…41528`. |
| Sealed offers; exporter accepts A; terms hash on chain | accept `0x13e5e79186f5defbd427c400b2b941f02d51420f82fad035012b4cadae5a5a34` |
| Over-limit draw refused ($60k > $50k) | `0x20c87e925cc9ff83e8b80de3214d64eb7989a806e6d912d7e944da6d6f036bd4` **reverted** `OverLimit(60000000000, 50000000000)` |
| Forged buyer acceptance refused | `0xfd8bdf6dcbce1c99a39e1d4467fdc83d64ceeec341eb3f02ad4dad3157215c47` **reverted** `BadSignature()` |
| Waterfall: financier $81,600 first, exporter $18,400 | `0x9c62d44edefbff349e62a3ef4a8a2bdef68a3c0e96eeeab9a87f0bb816d302dc` (Payment event; judge check) |

## Change orders 8 and 9

| Claim | Evidence |
|---|---|
| 8.2.1 Disclosure tiers logged | FULL→buyer, SUMMARY→A, SUMMARY→B, TOTALS→auditor: `0xc91b7fd4…fd67`, `0xfb0c3461…a91c`, `0xf44218d9…15e7`, `0xadc350bb…0b75`. Full pack → A `0x811cb2b4…05a9`. Auditor request `0xc3bd95ab…7f20`, fulfilled once `0x58f88750…253b`. |
| 8.2.2 Key expiry | `KeyBinding.validUntil`; `KeyExpired` tests (`contracts/test/KeyBinding.t.sol`, `V2Features.t.sol`). The client refuses to seal to an unbound or expired key: run check K1. |
| 8.2.3 Fail closed | `test_inactive_verify_precompile_fails_closed`, `test_inactive_keystatus_precompile_fails_closed` (`contracts/test/PQAuth.t.sol`) |
| 8.2.4 Naive control | See above. Labelled in the app, the contract and the README. |
| 8.2.5 IRN in the fingerprint | `packages/pq/src/fingerprint.ts`, vectors `INV-003 irn/IRN`, `test_irn_feeds_the_fingerprint_after_normalisation`. SUPPLIER_B invoices carry a format-placeholder IRN inside the sealed document. |
| 8.2.6 QoreSign login | `apps/web/app/api/siwq` (`verifySiwq` against the ML-DSA-87 key registered on chain) and `apps/web/lib/siwq.ts`. A role with no key (OUTSIDER) is refused. |
| 8.3 Always on | Live at https://56.125.248.192.sslip.io (open to everyone, no login; `/evidence` for read-only proof). systemd units with Restart=always for the vault, relayer and web, a 5 h window-renew timer and nginx TLS: `deploy/vps`. `npm run judge` against the hosted vault: 16/16 PASS. |
| 8.4 Judge kit, docs, CI, CBOM | `scripts/judge.ts` (16/16 PASS), `THREAT_MODEL.md`, `LIMITS.md`, `MESSAGE_FORMAT.md`, `.github/workflows/ci.yml`, `cbom.json` + `docs/CBOM.md` |
| 9.1 Milestones: $65k refused at Shipped, $60k ok | `0x3bfad348b9d4d61c97f8344aa115210ba9a4dffd70886a46ae9785ce22fc2fc3` **reverted** `OverLimit(65000000000, 60000000000)`; $60k `0x4aa58b4bec1d7c2ae6432fb59612151e71a3c4882d6d0a953432b26ca18f95fa` |
| 9.2 Tier 1 → $85k limit; history shared with consent | Tier-1 offer accepted `0xfb0bfda740c32d0e0069a3b086f43fed90c7bf8106e86da2da95652bab478a6a` (limit +$85,000; check 10b). HistoryShared `0xe5401b809cadb2f4284eecc32862218d6fe2e5697a9274b4ca61f9f37f31bfbd`. Demo history is labelled. |
| 9.3 Early payment $49,260.28 | program `0x4467e21f…f1d` (buyer + financier signatures), batch approval of 3 invoices from 2 suppliers `0x549f18b3…d13d`, early payment `0x5ac6c7a7fe9b5d9a234d9cfa6e8143bdf4cc1253e8ace31595f0556ac22ba3b3` (EarlyPaid: advance 49,260.28, discount 739.72, 60 days) |
| 9.4 Pool: $151,000; A $100,666.66, B $50,333.33 | pool-funded draw `0x64a9b0d3…2684`; redeem A `0xf9f9f327…e208`; redeem B `0x113312ac…f317` |
| 9.4 Exposure limit refused | committee (2 of 3) `0xba43f9e4…1ab8`; draw `0x84aebd5b358a20009a6f3c1f1a3518f6d2f6f30a80db3b58ef7d7ece6dfeb131` **reverted** `ExposureLimit("buyer", 50000000000, 40000000000)` |

## Tests and audit
- `forge test`: 137 tests green (`contracts/test`, gas report `contracts/gas-report.txt`).
- TypeScript: pq 19, chain 21, seal 16, vault 11, relayer 21.
- Contract Auditor Stage 1: [`docs/audit/2026-12-01-stage1.pdf`](docs/audit/2026-12-01-stage1.pdf), triaged in [`docs/AUDIT.md`](docs/AUDIT.md). Stage 2: [`docs/audit/2026-12-01-stage2.pdf`](docs/audit/2026-12-01-stage2.pdf), triaged in the same file (6 more regression tests).
