// Rewrites the current (diana.json version) part of DEPLOYMENTS.md from deployments/diana.json and a v2 demo run (default: latest). Everything
// below the "## History" marker (v1 deployments, P3–P5 runs) is kept verbatim.
//   RUN=<id> npx tsx gen-deployments-md.ts
import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { ROOT } from "./lib/env.ts";

const d = JSON.parse(readFileSync(resolve(ROOT, "deployments/diana.json"), "utf8"));
const ev = JSON.parse(readFileSync(resolve(ROOT, "apps/web/public/evidence.json"), "utf8"));
const path = resolve(ROOT, "DEPLOYMENTS.md");
const old = readFileSync(path, "utf8");
const MARK = "\n## History\n";
const V = String(d.version ?? "v3");
// When the version changes, the previous top section moves into History unchanged (its tx hashes stay valid history).
const prevTop = old.includes(MARK) ? old.slice(old.indexOf("\n## "), old.indexOf(MARK)) : "";
const prevV = old.match(/^## (v\d+) contracts \(current\)/m)?.[1];
const archived = prevTop && !old.includes(`## ${V} contracts (current)`)
  ? `\n### Superseded deployment (replaced by ${V} on ${String(d.deployedAt).slice(0, 10)}: ${d.superseded?.at(-1)?.reason ?? ""}; its heading said ${prevV})\n${prevTop.replace(/^## /gm, "#### ").replace(/ \(current\)/, "")}\n`
  : "";
const history0 = old.includes(MARK) ? old.slice(old.indexOf(MARK)) : `${MARK}\nv1 (P3–P5, superseded by v2 on 1 Dec 2026 for change orders 8 and 9). Its tx hashes remain valid history.\n\n${old.replace(/^# .*\n/, "").replace(/^## /gm, "### ")}`;
const history = archived ? history0.replace(MARK, `${MARK}${archived}`) : history0;
void readdirSync; void statSync;

const c = (h: string) => `\`${h}\``;
const rows = Object.entries(d.contracts).map(([k, v]: [string, any]) => `| ${k} | ${c(v.address)} | ${c(v.txHash)} | ${v.block} | ${v.gasUsed} |`).join("\n");
const wiring = Object.entries(d.wiring ?? {}).map(([k, v]) => `| ${k} | ${c(String(v))} |`).join("\n");
const roles = Object.entries(d.roles ?? {}).map(([k, v]: [string, any]) => `| ${k} | ${v.qor1} | ${v.evm} | ${v.bindTx ? c(v.bindTx) : "—"} |`).join("\n");
const scen = ev.scenarios.map((s: any) => `| ${s.n} | ${s.title} | ${s.txs.length ? s.txs.map((t: any) => `${t.label}: ${c(t.hash ?? "—")}${t.status === "reverted" ? ` **reverted** ${t.error ?? ""}` : ""}`).join("<br>") : s.note ?? "client-side"} | ${s.expected} |`).join("\n");

const out = `# Deployments — QoreChain Diana testnet (EVM chain id 9800)

Machine-readable record: \`deployments/diana.json\`. Explorer: https://dashboard.qorechain.io/explorer/tx/<hash>.
Re-verify everything against the live chain with \`npm run judge\` (no keys needed).

## ${V} contracts (current) — deployed ${d.deployedAt} at git \`${String(d.gitCommit).slice(0, 12)}\`

Deployer and relayer operator: RELAYER \`${d.deployer}\`. Settlement token: **hUSD (HarbrTestUSD), a labelled simulated test token** (OPEN_QUESTIONS Q7).
Parameters: grace ${d.params?.graceSeconds} s, default after ${d.params?.defaultAfterSeconds} s, Shipped ${d.params?.shippedRateBps} bps, Accepted ${d.params?.acceptedRateBps} bps; pool limits per exporter / buyer / single = $100,000 / $150,000 / $100,000; pool manager FIN_A; 2-of-3 committee AUDITOR, FIN_A, FIN_B (demo keys).

| Contract | Address | Deploy tx | Block | Gas |
|---|---|---|---|---|
${rows}

ERC-3643 (T-REX v4.1.6 + ONCHAINID, GPL-3.0, unmodified; Asset Kit hybrid-holder guard and module, Apache-2.0; via \`erc3643/lib/qorechain-asset-kit\`):

| Contract | Address | Deploy tx | Block | Gas |
|---|---|---|---|---|
${Object.entries(d.erc3643?.contracts ?? {}).map(([k, v]: [string, any]) => `| ${k} | ${c(v.address)} | ${c(v.txHash)} | ${v.block} | ${v.gasUsed} |`).join("\n")}

| Wiring / mint | Tx |
|---|---|
${wiring}

## Parties (KeyBinding, validUntil ≈ 90 days)

| Role | qor1 | 0x | KeyBinding.bind |
|---|---|---|---|
${roles}

SUPPLIER_B (v2, fictional Nigerian supplier): funded 8 QOR from RELAYER (Cosmos tx \`30525B88ED48528C00FB174DCEF7AE82E324EACCFFAEDFF634FFD370D8DC31A8\`), ML-DSA-87 registered (\`E82BA1BD3494A622A79F669CF2CE24478B2B06A756EC9403A73B09755E8D4378\`), ML-KEM-1024 registered (\`C3723EADB03B82CE410D71C75A248A3DC1762DF3FDFB5AE9FBCDB8642A820B34\`).
OUTSIDER \`0x104456304833B21508815998df2f8A35d0C7E888\` deliberately has no keys.

## ${V} demo runs ${ev.runs?.main} (1–16), ${ev.runs?.epochKeys} (17), ${ev.runs?.participation} (18) — ${ev.checks.filter((x: any) => x.ok).length}/${ev.checks.length} checks passed (\`deployments/demo-runs/\`)

| # | Scenario | Transactions | Expected |
|---|---|---|---|
${scen}
${history}`;
writeFileSync(path, out);
console.log(`DEPLOYMENTS.md ${V} written`);
