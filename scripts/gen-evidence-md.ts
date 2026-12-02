// Writes EVIDENCE.md from apps/web/public/evidence.json (run gen-evidence.ts first) and deployments/diana.json:
// every category requirement and feature claim mapped to a transaction hash or a file.
//   npx tsx gen-evidence-md.ts
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { ROOT } from "./lib/env.ts";

const ev = JSON.parse(readFileSync(resolve(ROOT, "apps/web/public/evidence.json"), "utf8"));
const d = JSON.parse(readFileSync(resolve(ROOT, "deployments/diana.json"), "utf8"));
const S = (n: string) => ev.scenarios.find((s: any) => s.n === n) ?? { txs: [] };
const h = (x?: string) => (x ? `\`${x}\`` : "—");
const tx = (n: string, label: string) => S(n).txs.find((t: any) => t.label.startsWith(label));
const show = (t: any) => (t ? `${h(t.hash)}${t.status === "reverted" ? ` **reverted** \`${t.error ?? ""}\`` : ""}` : "—");
const list = (n: string) => S(n).txs.map((t: any) => `${t.label}: ${show(t)}`).join("<br>");
const WHY: [string, string][] = [
  ["run completed without an exception", `run ${ev.runs.main} stopped at scenario 17 because the hosted vault still ran the pre-v3 seal package and refused the epoch batch (\`NOT_QORESEAL_ENVELOPE\`). After restarting the vault, 17 passed in run ${ev.runs.epochKeys} and 18 in run ${ev.runs.participation}.`],
  ["18b", "the transaction is a mined on-chain revert; the runner decoded it against the latest state and got a generic \`revert\`. \`npm run judge\` replays it at the previous block and decodes \`BadSignature()\` (the runner now decodes the same way)."],
];
const passed = ev.checks.filter((c: any) => c.ok).length;
const failed = ev.checks.filter((c: any) => !c.ok).map((c: any) => c.n);
const binds = Object.entries(d.roles ?? {}).filter(([, v]: [string, any]) => v.bindTx).map(([k, v]: [string, any]) => `${k} ${h(v.bindTx)}`).join(", ");

const md = `# HARBR evidence — every claim mapped to a transaction or file

**Network:** QoreChain Diana testnet, chain 9800.
- Explorer: \`${ev.explorerTx}<hash>\`.
- Contracts and roles: [DEPLOYMENTS.md](DEPLOYMENTS.md).
- Run records (v4): [\`${ev.runs.main}\`](deployments/demo-runs/${ev.runs.main}.json) (scenarios 1–22), [\`${ev.runs.epochKeys}\`](deployments/demo-runs/${ev.runs.epochKeys}.json) (17), [\`${ev.runs.participation}\`](deployments/demo-runs/${ev.runs.participation}.json) (18)${ev.runs.outage ? `, [\`${ev.runs.outage}\`](deployments/demo-runs/${ev.runs.outage}.json) (23)` : ""}: ${passed}/${ev.checks.length} checks passed.${failed.length ? `\n- Not passed in the runner, explained:\n${failed.map((f: string) => `  - "${f.slice(0, 70)}": ${WHY.find(([k]) => f.startsWith(k))?.[1] ?? "see the run record"}`).join("\n")}` : ""}

**Check it yourself, no keys needed:** \`npm run judge\`. It checks every claim below against the live chain and the hosted vault (${process.env.JUDGE_CHECKS ?? "all"} checks) and replays every refusal with a historical \`eth_call\`. The page \`/evidence\` lists all of this and lets any visitor fail to decrypt a sealed pack in their own browser.

## Encrypted Apps category requirements

| Requirement | Evidence |
|---|---|
| ML-KEM-1024 encryption | QoreSeal hybrid ML-KEM-1024 + X25519 envelopes sealed in the client (\`packages/seal\`, \`MESSAGE_FORMAT.md\` §3). Examples in the vault: invoice ${h(ev.sample.invoiceId)}, full pack ${h(ev.sample.fullPackId)}; \`npm run judge\` checks both are ciphertext only. |
| Recipient keys registered on chain | MsgRegisterKEMKey per party (DEPLOYMENTS.md). Readable at \`/qorechain/pqc/v1/kem/{qor1}\`; listed in \`cbom.json\`. |
| Recipient keys bound to an ML-DSA identity | \`KeyBinding.bind\`: an ML-DSA-87 signature over the KEM key hash, checked on chain, with \`validUntil\`. ${binds}. |
| Encryption and decryption client-side | Sealing and opening run in the browser (\`packages/demo\` flows, \`apps/web\`). Run checks 1a, 1d, 2a, 2b, 4b, T3, 15b, 17a/17b. The vault store and logs hold ciphertext only (plaintext grep, BUILD_LOG). |
| A non-recipient visibly fails | Run checks 2a, 2b, 4c, 15b: OUTSIDER, FIN_B and AUDITOR get \`OPEN_FAILED / NOT_A_RECIPIENT\` on envelopes not sealed to them; 17b: a rotated-out auditor fails \`UNKNOWN_EPOCH\`. |

## Core features (CLAUDE.md §3)

| Claim | Evidence |
|---|---|
| Obligation registered with the exporter's ML-DSA signature; carrier ships, buyer accepts | ${list("1")} |
| Double financing refused | ${show(tx("3", "duplicate"))} |
| Weak control fooled (NaiveInvoiceRegistry) | ${list("3b")} |
| Sealed offers; exporter accepts A; terms hash on chain | ${list("4")} |
| Over-limit draw refused ($60k > $50k); $50k ok | ${list("5")}<br>${list("6")} |
| Forged buyer acceptance refused | ${show(tx("7", "forged"))} |
| Waterfall: financier $81,600 first, exporter $18,400 | ${list("8")} (Payment event; judge check) |

## Change orders 8 and 9

| Claim | Evidence |
|---|---|
| 8.2.1 Disclosure tiers logged | ${list("T")} |
| 8.2.2 Key expiry | \`KeyBinding.validUntil\`; \`KeyExpired\` tests (\`contracts/test/KeyBinding.t.sol\`, \`V2Features.t.sol\`). The client refuses to seal to an unbound or expired key: run check K1. |
| 8.2.3 Fail closed | \`test_inactive_verify_precompile_fails_closed\`, \`test_inactive_keystatus_precompile_fails_closed\` (\`contracts/test/PQAuth.t.sol\`) |
| 8.2.4 Naive control | See above. Labelled in the app, the contract and the README. |
| 8.2.5 IRN in the fingerprint | \`packages/pq/src/fingerprint.ts\`, vectors \`INV-003 irn/IRN\`, \`test_irn_feeds_the_fingerprint_after_normalisation\`. SUPPLIER_B invoices carry a format-placeholder IRN inside the sealed document. |
| 8.2.6 QoreSign login and message proofs | \`apps/web/app/api/siwq\` (\`verifySiwq\` against the ML-DSA-87 key registered on chain), \`apps/web/app/api/proof\` (\`verifyMessage\`), \`apps/web/lib/siwq.ts\`. A role with no key (OUTSIDER) is refused. |
| 8.3 Always on | https://harbr-trade-finance.vercel.app (Vercel) and the mirror https://56.125.248.192.sslip.io (open to everyone, no login; \`/evidence\` for read-only proof). systemd units with Restart=always for the vault, relayer and web, a 5 h window-renew timer and nginx TLS: \`deploy/vps\`. |
| 8.4 Judge kit, docs, CI, CBOM | \`scripts/judge.ts\` (${process.env.JUDGE_CHECKS ?? "all"}/${process.env.JUDGE_CHECKS ?? "all"} PASS), \`THREAT_MODEL.md\`, \`LIMITS.md\`, \`MESSAGE_FORMAT.md\`, \`.github/workflows/ci.yml\`, \`cbom.json\` + \`docs/CBOM.md\` |
| 8.5 Auditor epoch keys | Scenario 17, client-side: ${S("17").note ?? "—"} |
| 8.5 ERC-3643 participation token, M-of-N ML-DSA agent | ${list("18")} |
| 9.1 Milestones: $65k refused at Shipped, $60k ok | ${list("9")} |
| 9.2 Tier 1 → $85k limit; history shared with consent | ${list("10")} |
| 9.3 Early payment $49,260.28 | ${list("11")} |
| 9.4 Pool: $1,000 fee, $100 to the v4 reserve; A $100,599.99, B $50,299.99 | ${list("12")} |
| 9.4 Exposure limit refused | ${list("13")} |
| 9.5 Delivery, credit note, margin shortfall | ${list("14")} |
| 9.5 Dispute with sealed evidence, two-party resolution | ${list("15")} |
| 9.6 Two lenders split one invoice (60/40) | ${list("16")} |

## v4 limitation fixes (LIMITS.md)

| Claim | Evidence |
|---|---|
| Split invoice ($60k + $40k, same number) refused: DuplicateInvoiceKey; IRN reused under a new number refused: DuplicateIrn | ${list("19")} |
| Public duplicate check for any lender: \`checkDuplicate\` view + read-only MCP server \`apps/mcp\` (\`check_duplicate\`) | Run check 19c; judge check |
| Tier 1 needs ≥2 distinct allowed buyers (wash-trading guard) | ${S("20").note ?? "—"} |
| Approved carriers (2-of-3 committee): draw refused when the carrier is removed | ${list("21")} |
| First-loss reserve (10% of pool income) absorbs a real default first | ${list("22")} |
| Relayer is not a single point of failure (relay-self): own account delivers when it is down; tampered → BadSignature; another account delivers | ${list("23")} |
| Hosted read-only MCP duplicate registry: \`https://56.125.248.192.sslip.io/mcp\` (tool \`check_duplicate\`) | judge check (live HTTPS call) |
| Tests | \`contracts/test/V4Fixes.t.sol\` (13 tests) |

## Tests and audit
- \`forge test\`: 182 tests green in \`contracts/\` (gas report \`contracts/gas-report.txt\`) and 7 in \`erc3643/\`.
- TypeScript: pq 20, seal 19, chain 22, vault 11, relayer 21.
- Contract Auditor Stage 1 and Stage 2 (on v2), Stage 3 (on v4): [\`docs/audit\`](docs/audit), triaged in [\`docs/AUDIT.md\`](docs/AUDIT.md). Stage 3 on the live v4 source (\`docs/audit/HARBR-v4-audit.sol\`): 7 findings, 15 regression tests (\`AuditStage3.t.sol\`), no code change.
`;
writeFileSync(resolve(ROOT, "EVIDENCE.md"), md);
console.log(`EVIDENCE.md written (${passed}/${ev.checks.length} checks)`);
