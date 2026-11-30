# Open questions

Facts that disagree with the build prompt, failed spikes (with exact errors), and decisions waiting on Maris.

## Q1 — `qorechain-pqc` is not an npm package (2026-11-30) · RESOLVED by S1
- Prompt §4/§7 says "qorechain-pqc for ML-DSA (confirm the package name in S1)".
- `npm view qorechain-pqc` → `npm error 404 Not Found - GET https://registry.npmjs.org/qorechain-pqc - Not found`
- `npm view @qorechain/pqc` → 0.2.3, repository `git+https://github.com/qorechain/qorechain-pqc.git` (directory `js`). It is also a direct dependency of `@qorechain/qoreseal` 0.1.0.
- Action: use `@qorechain/pqc@0.2.3`. Confirmed or refuted by S1.

## Q2 — "QCAIA audit" is not an audit tool; folder name differs (2026-11-30) · NEEDS MARIS
- The prompt says "Two-stage QCAIA audit reports … in audits/". https://docs.qorechain.io/qcaia says QCAIA is a Discord/Telegram Q&A assistant. The audit tool is the **Contract Auditor** at https://dashboard.qorechain.io/audit (sign-in required, web only, "Export PDF").
- https://build.qorechain.io/faq asks for both dated PDFs in **`docs/audit/`** plus **`docs/AUDIT.md`** (finding → fix / regression test / false-positive reason).
- The live official source wins (prompt §7), so the plan is to use the Contract Auditor and save to `docs/audit/` + `docs/AUDIT.md`, with `audits/` holding a README pointing there. **Maris must run the audit** (it needs Maris's dashboard sign-in). I will prepare a single flattened source file for pasting.

## Q3 — Faucet fUSD (1000/day) vs the $100k worked example · SUPERSEDED by Q7 (HarbrTestUSD, exact numbers)
- The faucet gives 1000 fUSD per claim, once per 24h per account (https://docs.qorechain.io/dashboard/faucet). The demo needs financier A to pre-fund ≥ $80,000 and the buyer to pay $100,000.
- Options were: (a) a labelled `HarbrTestUSD` with exact $ numbers; (b) real fUSD scaled 1:1000.
- **Maris chose (b).** No HarbrTestUSD is deployed. On-chain amounts are fUSD base units (6 decimals) at 1 fUSD = $1,000 of the worked example:

  | Worked example | On-chain (fUSD) | Base units |
  |---|---|---|
  | Invoice $100,000 | 100 fUSD | 100_000000 |
  | Limit at 80% = $80,000 | 80 fUSD | 80_000000 |
  | Draw $30,000 → ok | 30 fUSD | 30_000000 |
  | Draw $60,000 → reverts | 60 fUSD | 60_000000 |
  | Draw $50,000 → ok, limit used | 50 fUSD | 50_000000 |
  | Buyer pays $100,000 | 100 fUSD | 100_000000 |

- Contract tests use the scaled base units, so the arithmetic (80%, 30 + 50 = 80, 30 + 60 > 80) is unchanged. The UI and README show both values, e.g. "$100,000 (demo scale 1:1000 → 100 fUSD)", and label the scale.
- Funding: FIN_A needs ≥ 80 fUSD and BUYER ≥ 100 fUSD. One faucet claim (1000 fUSD) each covers this. Faucet coins are bank denom `erc20:0x9714…`; convert them with `MsgConvertCoin` before use as ERC-20 (to verify on funding).

## Q4 — Scoped window cannot deploy contracts (2026-11-30) · INFO
- The window reference says a scoped window (allowed_targets set) refuses contract creation. Deploys use a short unscoped window on a dedicated deployer key; the relayer then uses a window scoped to the HARBR contract addresses. Every EVM sender needs a registered PQC key plus an open window (sdk README "EVM authorisation window").

## Q5 — Faucet and GitHub App need Maris's sign-in · NEEDS MARIS
- Faucet: https://dashboard.qorechain.io/faucet (sign-in, qor1 address, 24h cooldown per account *and* address).
- QoreChain Build GitHub App: installed from "My space" on build.qorechain.io (no public link). Needs the repo first.

## Q6 — EVM gas charging and window refusal messages (2026-11-30) · INFO, watch in P4
- Two PQProbe txs with gas limit 1,500,000 each reported `gasUsed` 750,000 (exactly 50%), even though the work was far less. The chain appears to charge a floor of half the gas limit. The relayer must use estimate + small margin, not large fixed limits, or window `max_value` and QOR drain fast.
- A plain transfer to a non-listed target through a scoped window was refused with a generic RPC error ("Missing or invalid parameters"), and `classifyEvmWindowRejection` returned "exhausted" while the window still had 1 tx left. The refusal is real, but the reason text is unclear. Demo refusals are contract reverts, not window refusals, so this doesn't block anything.

## Q7 — Faucet fUSD can't be converted to ERC-20 (2026-11-30) · RESOLVED: labelled HarbrTestUSD
- The faucet pays fUSD as bank denom `erc20:0x97143B771D34ddb9130b807b135Ae675A5a963CA`. The ERC-20 `balanceOf` (what CollateralController and Lockbox use) is 0 for every role.
- The docs (https://docs.qorechain.io/dashboard/faucet) say `MsgConvertCoin` converts to ERC-20. Sent `/cosmos.evm.erc20.v1.MsgConvertCoin` (proto from cosmos/evm `proto/cosmos/evm/erc20/v1/tx.proto`). The chain executed it and failed:
  `failed to execute message; message index: 0: failed to retrieve balance: EVM call unexpected error` (codespace erc20, code 12), tx AEBEB7DFDE9EBB24B86E05D44B6479CEBA48A20D60DCC1EFAA806334CAF0F504.
- The token pair is registered and enabled (OWNER_EXTERNAL). An open EVM window for the sender doesn't change the result.
- Options: (a) deploy a labelled test token `HarbrTestUSD` (prompt §3 must-have 6 allows "fUSD (or a labelled test token)") and redeploy ObligationRegistry/OfferBook/Controller/Lockbox (KeyBinding and all bindings stay); (b) Maris asks QoreChain (Discord/QCAIA) how to get ERC-20 fUSD, and we wait.
- 2026-11-30: Maris chose to ask QoreChain first (option b). Until an answer arrives, work that doesn't need ERC-20 continues (relayer, registration/confirmation/offer flows). Fallback remains option (a).
- 2026-11-30: Maris decided to use HarbrTestUSD (option a). Deployed with exact worked-example numbers (1 hUSD = $1); this supersedes the 1:1000 scale in Q3. The token is labelled simulated in code (`SIMULATED = true`, name "HARBR Test USD (simulated)") and will be labelled in the UI and README.
