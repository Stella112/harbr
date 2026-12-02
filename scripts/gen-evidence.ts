// Builds apps/web/public/evidence.json (public, no secrets) for the /evidence page and EVIDENCE.md: deployed contracts,
// party addresses, and every scenario's tx hashes from a v4 demo run (default: the latest).
//   RUN=<id> npx tsx gen-evidence.ts
import { readFileSync, readdirSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { ROOT } from "./lib/env.ts";

const d = JSON.parse(readFileSync(resolve(ROOT, "deployments/diana.json"), "utf8"));
const dir = resolve(ROOT, "deployments/demo-runs");
const file = process.env.RUN ? `${process.env.RUN}.json` : readdirSync(dir)
  .filter((f) => f.endsWith(".json")).map((f) => ({ f, t: statSync(resolve(dir, f)).mtimeMs, j: JSON.parse(readFileSync(resolve(dir, f), "utf8")) }))
  .filter((x) => x.j.version === "v4" && x.j.pay && x.j.scenario16 && x.j.scenario22).sort((a, b) => b.t - a.t)[0]!.f;
const r = JSON.parse(readFileSync(resolve(dir, file), "utf8"));
// scenario 17 may come from its own run (demo.ts --only=17)
const er = r.scenario17 ? r : readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => ({ t: statSync(resolve(dir, f)).mtimeMs, j: JSON.parse(readFileSync(resolve(dir, f), "utf8")) }))
  .filter((x) => x.j.scenario17).sort((a, b) => b.t - a.t)[0]?.j;
const tr = r.scenario18 ? r : readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => ({ t: statSync(resolve(dir, f)).mtimeMs, j: JSON.parse(readFileSync(resolve(dir, f), "utf8")) }))
  .filter((x) => x.j.scenario18).sort((a, b) => b.t - a.t)[0]?.j;

// scenario 23 (relayer outage, relay-self) may come from its own run (demo.ts --only=23)
const or = r.scenario23 ? r : readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => ({ t: statSync(resolve(dir, f)).mtimeMs, j: JSON.parse(readFileSync(resolve(dir, f), "utf8")) }))
  .filter((x) => x.j.scenario23).sort((a, b) => b.t - a.t)[0]?.j;
type Tx = { label: string; hash?: string; status?: string; error?: string };
const t = (label: string, x: any): Tx => ({ label, hash: x?.txHash, status: x?.status, error: x?.decodedError });
const many = (label: string, xs: any[] = []) => xs.map((x, i) => t(`${label} ${i + 1}`, x));

const scenarios = [
  { n: "1", title: "Exporter seals docs, registers $100k cocoa invoice; carrier ships, buyer accepts", expected: "Shipped → Accepted", txs: [t("register (exporter ML-DSA)", r.register?.tx), t("confirm shipment (carrier)", r.bl?.tx), t("accept (buyer)", r.confirmBuyer)] },
  { n: "T", title: "Disclosure tiers: FULL → buyer, SUMMARY → bidders, TOTALS → auditor; full pack to accepted financier; auditor request", expected: "Each hand-over logged", txs: [...many("disclose", r.disclosure?.txs), t("full pack → Financier A", r.fullPack?.tx), t("auditor requests full pack", r.auditRequest?.req?.tx), t("fulfil request", r.auditRequest?.fulfil?.tx)] },
  { n: "2", title: "Financier A opens the docs; an outsider tries", expected: "Client-side: A reads, outsider fails", txs: [], note: "Decryption is client-side, so there is no tx. Proof: the run's checks 2a/2b and the 'open as a visitor' button on this page." },
  { n: "3", title: "Financier B registers the same invoice under a new id", expected: "Reverts DuplicateFingerprint", txs: [t("duplicate registration", r.duplicate)] },
  { n: "3b", title: "WEAK CONTROL: NaiveInvoiceRegistry finances the same invoice twice", expected: "All succeed (that is the flaw)", txs: [...many("register", r.naive?.registerTxs), t("finance by A", r.naive?.financeA), t("finance by B", r.naive?.financeB)] },
  { n: "4", title: "Sealed offers from A and B; exporter accepts A", expected: "Terms hash on chain", txs: [t("offer A", r.offers?.A?.tx), t("offer B", r.offers?.B?.tx), t("accept A", r.accept), ...many("fund A", r.fund?.txs)] },
  { n: "5", title: "Draw $30k, then $60k", expected: "$30k ok; $60k reverts OverLimit", txs: [t("draw $30,000", r.draws?.d30), t("draw $60,000", r.draws?.d60)] },
  { n: "6", title: "Draw $50k", expected: "Succeeds; limit fully used", txs: [t("draw $50,000", r.draws?.d50)] },
  { n: "7", title: "Forged buyer acceptance", expected: "Reverts BadSignature", txs: [t("forged acceptance", r.forged?.forged)] },
  { n: "8", title: "Buyer pays $100k into the lockbox", expected: "Financier $81,600 first, exporter $18,400, Paid", txs: many("approve + pay", r.pay?.txs) },
  { n: "9", title: "Draw $65k at Shipped (Supplier B)", expected: "Reverts OverLimit; $60k succeeds", txs: [t("draw $65,000", r.scenario9?.over), t("draw $60,000", r.scenario9?.ok), t("buyer accepts → 80%", r.scenario9?.accept)] },
  { n: "10", title: "Exporter reaches Tier 1 after demo history", expected: "Accepted limit $85k", txs: [...many("Tier-1 invoice setup", r.scenario10?.txs), t("share history (HistoryShared)", r.shareHistory?.tx)] },
  { n: "11", title: "Buyer program: early payment on the $50k invoice", expected: "Supplier receives $49,260.28", txs: [t("create program (buyer + financier)", r.scenario11?.create), t("approve 3 payables (one tx)", r.scenario11?.approve), t("early payment", r.scenario11?.early)] },
  { n: "12", title: "Pool funds a draw and is repaid with a fee (v4: 10% of the fee to the first-loss reserve)", expected: "Share value up; A $100,599.99, B $50,299.99", txs: [...many("deposit A", r.scenario12?.depA?.txs), ...many("deposit B", r.scenario12?.depB?.txs), t("pool-funded draw", r.scenario12?.draw), ...many("buyer pays", r.scenario12?.pay?.txs), ...many("redeem A", r.scenario12?.redeemA?.txs), ...many("redeem B", r.scenario12?.redeemB?.txs)] },
  { n: "13", title: "Pool pull above the buyer exposure limit", expected: "Reverts ExposureLimit", txs: [t("committee lowers buyer limit (2 of 3)", r.scenario13?.setLow), t("pool-backed draw", r.scenario13?.refused), t("committee restores limit", r.scenario13?.restore)] },
  { n: "14", title: "Carrier confirms delivery; $10k credit note (seller + buyer) on a $100k invoice with $80k drawn", expected: "Face $90k; MarginShortfall $8k; new draws refused", txs: [t("confirm delivery (carrier)", r.scenario14?.delivered), t("credit note (seller + buyer)", r.scenario14?.credit), t("draw while short", r.scenario14?.blocked)] },
  { n: "15", title: "Buyer opens a dispute with sealed evidence; seller + buyer resolve it", expected: "Leaves the limit; resumes with a $5k adjustment", txs: [t("open dispute (buyer)", r.scenario15?.opened), t("resolve (seller + buyer)", r.scenario15?.resolved)] },
  { n: "16", title: "$60k draw split 60/40 between A and B, repaid at 2%", expected: "A $36,720, B $24,480", txs: [t("accept syndicate", r.scenario16?.accept), ...many("fund", r.scenario16?.fund), t("draw $60,000", r.scenario16?.draw), ...many("buyer pays", r.scenario16?.pay?.tx?.txs)] },
  { n: "17", title: "Auditor group (epoch) keys: AUDITOR_B removed at rotation", expected: "Client-side: B reads epoch 1, fails on epoch 2", txs: [], note: er ? `Client-side, no tx. Vault ids: epoch-1 key ${er.scenario17.ids.key1Id}, epoch-2 key ${er.scenario17.ids.key2Id}, epoch-2 totals ${er.scenario17.ids.totals2Id}. AUDITOR_B on epoch 2: ${er.scenario17.AUDITOR_B["epoch-2 totals"]}` : "not run yet" },
  { n: "18", title: "ERC-3643 participation token for the financed receivable, 2-of-3 ML-DSA agent", expected: "Mint and forced transfer with 2 signatures; forged signature and non-eligible holder refused", txs: [...(tr?.scenario18?.steps ?? []).map((s: any) => t(s.label, s))] },
  // v4 limitation fixes
  { n: "19", title: "v4: the same invoice number split into $60k + $40k; an IRN reused under a new number", expected: "Reverts DuplicateInvoiceKey; reverts DuplicateIrn", txs: [t("register part 1 ($60,000)", r.scenario19?.part1?.tx), t("register part 2 ($40,000)", r.scenario19?.part2?.tx), t("register with IRN", r.scenario19?.irn1?.tx), t("same IRN, new number", r.scenario19?.irn2?.tx)] },
  { n: "20", title: "v4: credit-history wash-trading guard", expected: "Exporter Tier 1 with 2 allowed buyers; SUPPLIER_B with 1 buyer stays Tier 0", txs: [], note: r.scenario20 ? `Read from CreditHistory: EXPORTER ${JSON.stringify(r.scenario20.EXPORTER)} · SUPPLIER_B ${JSON.stringify(r.scenario20.SUPPLIER_B)}` : undefined },
  { n: "21", title: "v4: the committee removes the carrier; a pool draw for its shipment", expected: "Reverts ExposureLimit(carrierNotAllowed); restored → succeeds", txs: [t("committee removes CARRIER (2 of 3)", r.scenario22?.removed), t("pool-backed $10,000 draw", r.scenario22?.refused), t("committee restores CARRIER", r.scenario22?.restored), t("same draw", r.scenario22?.drawn)] },
  { n: "22", title: "v4: a pool-financed invoice defaults; written off against the first-loss reserve", expected: "Overdue → Defaulted; reserve absorbs the first part of the loss", txs: [...many("mark overdue (anyone)", r.scenario22?.overdue?.txs), ...many("mark default (anyone)", r.scenario22?.defaulted?.txs), ...many("write off", r.scenario22?.writeOff?.txs)] },
  { n: "23", title: "v4: the relayer is down (relay-self, as in BRONT)", expected: "Own account delivers the signed intent; tampered intent reverts BadSignature; another account delivers it too", txs: [t("relayer unreachable → exporter's own account registers", or?.scenario23?.ok?.tx), t("tampered intent, sent the same way", or?.scenario23?.tampered), t("AUDITOR's account delivers the exporter's intent", or?.scenario23?.byOther?.tx)] },
];

const out = {
  note: "Public evidence for HARBR on QoreChain Diana testnet. Generated by scripts/gen-evidence.ts. No secrets.",
  network: d.network, chainId: d.chainId, deployedAt: d.deployedAt, gitCommit: d.gitCommit,
  explorerTx: "https://dashboard.qorechain.io/explorer/tx/",
  contracts: Object.fromEntries(Object.entries(d.contracts).map(([k, v]: [string, any]) => [k, { address: v.address, txHash: v.txHash }])),
  roles: Object.fromEntries(Object.entries(d.roles ?? {}).map(([k, v]: [string, any]) => [k, { qor1: v.qor1, evm: v.evm, bindTx: v.bindTx }])),
  run: r.run, runs: { main: r.run, epochKeys: er?.run, participation: tr?.run, outage: or?.run }, runStartedAt: r.startedAt, checks: [...(r.checks ?? []), ...(er && er !== r ? er.checks ?? [] : []), ...(tr && tr !== r ? tr.checks ?? [] : []), ...(or && or !== r ? or.checks ?? [] : [])].map(([n, ok, detail]: [string, boolean, string]) => ({ n, ok, detail: String(detail).slice(0, 300) })),
  sample: { fullPackId: r.fullPack?.pack?.id, fullPackRecipients: ["FIN_A"], invoiceId: r.invoiceDoc?.id },
  numbers: {
    waterfall: { toFinancier: r.pay?.toFinancier, toExporter: r.pay?.toExporter },
    earlyPayment: { received: r.scenario11?.received, discount: r.scenario11?.discount, standaloneDiscount: r.scenario11?.standaloneDiscount },
    pool: { redeemA: r.scenario12?.redeemable?.A, redeemB: r.scenario12?.redeemable?.B },
    reserve: { beforeDefault: r.scenario22?.beforeDefault?.reserve, afterDefault: r.scenario22?.afterDefault?.reserve },
    tier1LimitAdded: r.scenario10?.limitAdded,
  },
  scenarios,
};
mkdirSync(resolve(ROOT, "apps/web/public"), { recursive: true });
writeFileSync(resolve(ROOT, "apps/web/public/evidence.json"), JSON.stringify(out, null, 2) + "\n");
console.log(`wrote apps/web/public/evidence.json from run ${r.run} (${scenarios.length} scenario rows, ${out.checks.length} checks)`);
