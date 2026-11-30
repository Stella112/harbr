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

## Q3 — Faucet fUSD (1000/day) vs the $100k worked example · NEEDS MARIS DECISION
- The faucet gives 1000 fUSD per claim, once per 24h per account (https://docs.qorechain.io/dashboard/faucet). The demo needs financier A to pre-fund ≥ $80,000 and the buyer to pay $100,000.
- Options: (a) deploy a labelled `HarbrTestUSD` (6 decimals, mint for demo roles) and keep exact $ numbers, as the prompt allows; (b) use real fUSD with numbers scaled 1:1000 ($100 invoice). Recommendation: (a), keeping a fUSD path tested with small amounts.

## Q4 — Scoped window cannot deploy contracts (2026-11-30) · INFO
- The window reference says a scoped window (allowed_targets set) refuses contract creation. Deploys use a short unscoped window on a dedicated deployer key; the relayer then uses a window scoped to the HARBR contract addresses. Every EVM sender needs a registered PQC key plus an open window (sdk README "EVM authorisation window").

## Q5 — Faucet and GitHub App need Maris's sign-in · NEEDS MARIS
- Faucet: https://dashboard.qorechain.io/faucet (sign-in, qor1 address, 24h cooldown per account *and* address).
- QoreChain Build GitHub App: installed from "My space" on build.qorechain.io (no public link). Needs the repo first.
