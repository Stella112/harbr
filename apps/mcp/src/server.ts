#!/usr/bin/env node
// HARBR shared duplicate registry — a READ-ONLY MCP server (limitation fix: "cross-platform duplicates").
// Any lender, on HARBR or on another platform, can ask whether an invoice is already registered before it finances it:
// the MonetaGo model of a shared registry, here public on QoreChain Diana. It holds no keys and has no write tools.
// Privacy: invoice fields given to check_duplicate are normalised and hashed IN THIS PROCESS (packages/pq fingerprint,
// invoiceKey, irnKey); only the three hashes are sent to the chain in an eth_call. No plaintext leaves the machine.
// MCP SDK: @modelcontextprotocol/sdk 1.32.2, same version and API as BRONT's read-only MCP server (Qore BRONT
// apps/mcp: McpServer.registerTool, StdioServerTransport).
// Use from an MCP client (e.g. Claude Code):  claude mcp add harbr -- node apps/mcp/dist/server.js
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { getAddress, type Hex } from "viem";
import { ADDRESSES, ObligationRegistryAbi, CreditHistoryAbi, HarbrPoolVaultAbi, publicClient as pc } from "@harbr/chain";
import { fingerprint, invoiceKey, irnKey } from "@harbr/pq";

const ZERO = ("0x" + "00".repeat(32)) as Hex;
const STATUS = ["None", "Draft", "Shipped", "Accepted", "Financed", "Paid", "Disputed", "Overdue", "Cancelled"];
const ser = (v: unknown) => JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x), 1);
const text = (v: unknown) => ({ content: [{ type: "text" as const, text: typeof v === "string" ? v : ser(v) }] });
const RO = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };
const hex32 = z.string().regex(/^0x[0-9a-fA-F]{64}$/);
const reg = { address: ADDRESSES.ObligationRegistry as Hex, abi: ObligationRegistryAbi } as const;
const usd = (v: bigint) => `$${(Number(v) / 1e6).toLocaleString("en-US", { minimumFractionDigits: 2 })}`;

/** Reads a view that only exists from v4 on; undefined on an older deployment. */
async function v4<T>(f: () => Promise<T>): Promise<T | undefined> {
  try {
    return await f();
  } catch {
    return undefined;
  }
}

async function statusOf(id: bigint) {
  if (id === 0n) return null;
  const s = Number(await pc.readContract({ ...reg, functionName: "statusOf", args: [id] }));
  return { obligationId: id, status: STATUS[s] ?? String(s) };
}

const server = new McpServer({ name: "harbr-duplicate-registry", version: "1.0.0" });

server.registerTool("check_duplicate", {
  title: "Is this invoice already registered?",
  description:
    "Checks the public HARBR registry on QoreChain Diana by fingerprint (the full invoice), by invoice key (seller + buyer + " +
    "invoice number, ignoring the amount: catches a split invoice) and by e-invoice reference (IRN). Give either the invoice " +
    "fields (hashed locally, never sent) or the three hashes. A non-null result means: do not finance it again.",
  inputSchema: {
    sellerId: z.string().optional().describe("seller's tax / registry id"),
    buyerId: z.string().optional(),
    invoiceNumber: z.string().optional(),
    amount: z.string().optional().describe('major units, e.g. "100000.00" (only for the fingerprint)'),
    currency: z.string().optional(),
    issueDate: z.string().optional().describe("YYYY-MM-DD"),
    irn: z.string().optional().describe("e-invoice reference, if any (format placeholder)"),
    fingerprint: hex32.optional(),
    invoiceKey: hex32.optional(),
    irnHash: hex32.optional(),
  },
  annotations: RO,
}, async (a) => {
  let fp = (a.fingerprint as Hex | undefined) ?? ZERO;
  let ik = (a.invoiceKey as Hex | undefined) ?? ZERO;
  let ih = (a.irnHash as Hex | undefined) ?? ZERO;
  if (a.sellerId && a.buyerId && a.invoiceNumber) {
    ik = invoiceKey({ sellerId: a.sellerId, buyerId: a.buyerId, invoiceNumber: a.invoiceNumber });
    if (a.amount && a.currency && a.issueDate) {
      fp = fingerprint({ sellerId: a.sellerId, buyerId: a.buyerId, invoiceNumber: a.invoiceNumber, amount: a.amount, currency: a.currency, issueDate: a.issueDate, irn: a.irn });
    }
  }
  if (a.irn) ih = irnKey({ irn: a.irn });
  if (fp === ZERO && ik === ZERO && ih === ZERO) return text("Give the invoice fields (seller, buyer, number at least) or a hash.");

  const all = await v4(() => pc.readContract({ ...reg, functionName: "checkDuplicate", args: [fp, ik, ih] }));
  if (all) {
    const [byFingerprint, byInvoiceKey, byIrn] = all as readonly [bigint, bigint, bigint];
    const hits = { byFingerprint: await statusOf(byFingerprint), byInvoiceKey: await statusOf(byInvoiceKey), byIrn: await statusOf(byIrn) };
    const dup = Object.values(hits).some(Boolean);
    return text({ registry: reg.address, duplicate: dup, verdict: dup ? "ALREADY REGISTERED: do not finance again" : "not registered", hashes: { fingerprint: fp, invoiceKey: ik, irnHash: ih }, hits });
  }
  // v3 deployment: only the fingerprint check exists on chain.
  const byFingerprint = fp === ZERO ? 0n : ((await pc.readContract({ ...reg, functionName: "obligationOfFingerprint", args: [fp] })) as bigint);
  const hit = await statusOf(byFingerprint);
  return text({
    registry: reg.address, duplicate: !!hit, verdict: hit ? "ALREADY REGISTERED: do not finance again" : "not registered by fingerprint",
    note: "This registry is v3: invoice-key and IRN checks need the v4 contracts.", hashes: { fingerprint: fp }, hits: { byFingerprint: hit },
  });
});

server.registerTool("get_obligation", {
  title: "Obligation (public fields)",
  description: "Public on-chain fields of one obligation: parties, face amount, due date, status, milestone and the sealed-document hashes. Documents themselves stay sealed.",
  inputSchema: { obligationId: z.number().int().min(1) },
  annotations: RO,
}, async ({ obligationId }) => {
  const o: any = await pc.readContract({ ...reg, functionName: "getObligation", args: [BigInt(obligationId)] });
  return text({ ...o, amountUsd: usd(o.amount), status: STATUS[Number(o.status)], milestone: STATUS[Number(o.milestone)], preDisputeStatus: undefined });
});

server.registerTool("credit_record", {
  title: "Credit record",
  description: "A party's public repayment record (on-time, late, days late, defaults, disputes, volume) and tier. On v4 also the qualifying on-time payments (allowed buyers only) and distinct counterparties that Tier 1 needs.",
  inputSchema: { party: z.string().regex(/^0x[0-9a-fA-F]{40}$/) },
  annotations: RO,
}, async ({ party }) => {
  const p = getAddress(party);
  const ch = { address: ADDRESSES.CreditHistory as Hex, abi: CreditHistoryAbi } as const;
  const [record, tier] = await Promise.all([
    pc.readContract({ ...ch, functionName: "getRecord", args: [p] }),
    pc.readContract({ ...ch, functionName: "tier", args: [p] }),
  ]);
  const qualifyingOnTime = await v4(() => pc.readContract({ ...ch, functionName: "qualifyingOnTime" as never, args: [p] as never }));
  const distinctCounterparties = await v4(() => pc.readContract({ ...ch, functionName: "distinctCounterparties" as never, args: [p] as never }));
  return text({ party: p, record, tier, qualifyingOnTime, distinctCounterparties });
});

server.registerTool("pool_state", {
  title: "Lender pool",
  description: "HARBR lender pool (Asset Kit ERC-4626): total assets, idle liquidity, principal lent, risk limits and, on v4, the first-loss reserve.",
  annotations: RO,
}, async () => {
  const pool = { address: ADDRESSES.HarbrPoolVault as Hex, abi: HarbrPoolVaultAbi } as const;
  const [totalAssets, idle, lent, limits] = await Promise.all([
    pc.readContract({ ...pool, functionName: "totalAssets" }),
    pc.readContract({ ...pool, functionName: "idle" }),
    pc.readContract({ ...pool, functionName: "lent" }),
    pc.readContract({ ...pool, functionName: "limits" }),
  ]);
  const reserve = await v4(() => pc.readContract({ ...pool, functionName: "reserve" as never }));
  return text({ pool: pool.address, totalAssets: usd(totalAssets as bigint), idle: usd(idle as bigint), lent: usd(lent as bigint), limits, firstLossReserve: reserve === undefined ? "v4 only" : usd(reserve as bigint) });
});

await server.connect(new StdioServerTransport());
