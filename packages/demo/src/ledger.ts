// Read-only ledger views for the platform pages (Overview, Trade assets, Collateral, Marketplace, Disputes,
// Settlement). Everything is read live from the v5 contracts on QoreChain Diana: no keys, no fabricated data.
// Invoice contents stay sealed, so an obligation is shown by what is on chain (id, parties, face, milestone, hashes).
import { type Hex, type AbiEvent, getAbiItem } from "viem";
import { publicClient, ADDRESSES, ABIS } from "@harbr/chain";
import { STATUS } from "./flows.js";

/** v5 contracts were deployed from block 11,154,143 (DEPLOYMENTS.md); nothing of theirs exists earlier. */
export const LEDGER_FROM_BLOCK = 11_154_000n;
/** The Diana RPC caps eth_getLogs at 10,000 blocks per query. */
export const LOG_SPAN = 9_999n;

export type LedgerObligation = {
  id: bigint; exporter: Hex; buyer: Hex; carrier: Hex; face: bigint; creditNotes: bigint; dueDate: bigint;
  status: string; milestone: string; financed: boolean; defaulted: boolean; delivered: boolean;
  fingerprint: Hex; docHash: Hex; blHash: Hex; podHash: Hex; disputeReasonHash: Hex;
  paid: bigint; drawn: bigint;
  /** CollateralController.capOf: the financing this obligation backs right now (0 if not eligible). */
  cap: bigint;
};

const read = <T>(c: keyof typeof ADDRESSES, functionName: string, args: unknown[] = []) =>
  publicClient.readContract({ address: ADDRESSES[c], abi: ABIS[c], functionName, args } as never) as Promise<T>;
const statusName = (n: number) => STATUS[n] ?? (n === 8 ? "Cancelled" : `Status ${n}`);

// 30-second memo so several panels on one page share one round of RPC reads
const memo = new Map<string, { at: number; v: Promise<unknown> }>();
function cached<T>(key: string, f: () => Promise<T>, ttlMs = 30_000): Promise<T> {
  const hit = memo.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.v as Promise<T>;
  const v = f();
  memo.set(key, { at: Date.now(), v });
  v.catch(() => memo.delete(key));
  return v;
}
export const clearLedgerCache = () => memo.clear();

/** Split [from, head] into windows the RPC accepts, oldest first. */
export function logWindows(from: bigint, head: bigint, span = LOG_SPAN): [bigint, bigint][] {
  const w: [bigint, bigint][] = [];
  for (let a = from; a <= head; a += span + 1n) w.push([a, a + span < head ? a + span : head]);
  return w;
}

async function chunked<T, R>(items: T[], size: number, f: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += size) out.push(...(await Promise.all(items.slice(i, i + size).map(f))));
  return out;
}

/** Every obligation on the v5 registry, newest first, with Lockbox payments and controller draws. */
export function allObligations(): Promise<LedgerObligation[]> {
  return cached("obligations", async () => {
    const n = await read<bigint>("ObligationRegistry", "obligationCount");
    const ids = Array.from({ length: Number(n) }, (_, i) => BigInt(i + 1)).reverse();
    return chunked(ids, 8, async (id) => {
      const [o, paid, drawn, cap] = await Promise.all([
        read<any>("ObligationRegistry", "getObligation", [id]),
        read<bigint>("Lockbox", "paidOf", [id]),
        read<bigint>("CollateralController", "drawnOf", [id]),
        read<bigint>("CollateralController", "capOf", [id]),
      ]);
      return {
        id, exporter: o.exporter, buyer: o.buyer, carrier: o.carrier, face: BigInt(o.amount), creditNotes: BigInt(o.creditNotes ?? 0n),
        dueDate: BigInt(o.dueDate), status: statusName(Number(o.status)), milestone: statusName(Number(o.milestone)),
        financed: o.financed, defaulted: o.defaulted, delivered: !!o.delivered,
        fingerprint: o.fingerprint, docHash: o.docHash, blHash: o.blHash, podHash: o.podHash, disputeReasonHash: o.disputeReasonHash,
        paid, drawn, cap,
      } satisfies LedgerObligation;
    });
  });
}

export type Exposure = { exporter: Hex; limit: bigint; outstanding: bigint; available: bigint };
/** Per exporter: gross limit (sum of capOf), outstanding, and available = CollateralController.limitOf, which the
 *  contract already computes as gross − outstanding (floored at 0). */
export function exposureByExporter(): Promise<Exposure[]> {
  return cached("exposure", async () => {
    const obs = await allObligations();
    const exporters = [...new Set(obs.map((o) => o.exporter.toLowerCase()))] as Hex[];
    return chunked(exporters, 6, async (e) => {
      const [available, outstanding] = await Promise.all([
        read<bigint>("CollateralController", "limitOf", [e]),
        read<bigint>("CollateralController", "outstanding", [e]),
      ]);
      // limitOf = Σ capOf − outstanding (floored at 0), so the total limit is available + outstanding. Both come from the
      // same block-consistent pair of reads; summing cached per-obligation caps could disagree while a run is in flight.
      return { exporter: e, limit: available + outstanding, outstanding, available };
    });
  });
}

export type LedgerEvent = { contract: keyof typeof ADDRESSES; event: string; args: Record<string, any>; blockNumber: bigint; txHash: Hex; logIndex: number };
/** All logs of one event of one v5 contract since deployment, oldest first. */
export function events(contract: keyof typeof ADDRESSES, eventName: string, from = LEDGER_FROM_BLOCK): Promise<LedgerEvent[]> {
  return cached(`ev:${contract}:${eventName}`, async () => {
    const event = getAbiItem({ abi: ABIS[contract] as never, name: eventName } as never) as AbiEvent | undefined;
    if (!event || event.type !== "event") throw new Error(`${contract} has no event ${eventName}`);
    const head = await publicClient.getBlockNumber();
    const parts = await chunked(logWindows(from, head), 4, ([fromBlock, toBlock]) =>
      publicClient.getLogs({ address: ADDRESSES[contract], event, fromBlock, toBlock }));
    return parts.flat().map((l: any) => ({ contract, event: eventName, args: l.args, blockNumber: l.blockNumber, txHash: l.transactionHash, logIndex: l.logIndex }))
      .sort((a, b) => (a.blockNumber === b.blockNumber ? a.logIndex - b.logIndex : Number(a.blockNumber - b.blockNumber)));
  });
}

/** Block timestamps for a set of blocks (for "when" columns). */
export async function blockTimes(blocks: bigint[]): Promise<Map<bigint, bigint>> {
  const uniq = [...new Set(blocks)];
  const ts = await chunked(uniq, 6, (b) => cached(`blk:${b}`, () => publicClient.getBlock({ blockNumber: b }).then((x) => x.timestamp), 3_600_000));
  return new Map(uniq.map((b, i) => [b, ts[i]!]));
}

export type Refusal = { label: string; hash: Hex; expected: string; reverted: boolean | null };
/** Recorded refusals (duplicate fingerprint, split invoice, reused IRN …) from the published evidence, each re-checked
 *  live: counted only if its receipt is on chain with status reverted. Reverts emit no events, so a chain-wide count
 *  is not possible without an indexer; the source is stated wherever this is shown. */
export async function checkRefusals(recorded: { label: string; hash: Hex; expected: string }[]): Promise<Refusal[]> {
  return chunked(recorded, 6, async (r) => {
    const rc = await publicClient.getTransactionReceipt({ hash: r.hash }).catch(() => null);
    return { ...r, reverted: rc ? rc.status === "reverted" : null };
  });
}

/** Totals for the Overview tiles. */
export async function overview() {
  const [obs, exp] = await Promise.all([allObligations(), exposureByExporter()]);
  const live = obs.filter((o) => o.status !== "Cancelled");
  const sum = (xs: bigint[]) => xs.reduce((a, b) => a + b, 0n);
  const stage = (o: LedgerObligation) =>
    o.status === "Paid" ? "Settled" : o.financed || o.status === "Financed" ? "Financed" : o.milestone === "Accepted" ? "Accepted" : o.milestone === "Shipped" ? "Shipped" : "Registered";
  const stages = { Registered: 0, Shipped: 0, Accepted: 0, Financed: 0, Settled: 0 } as Record<string, number>;
  for (const o of live) stages[stage(o)]!++;
  return {
    count: live.length,
    faceTotal: sum(live.map((o) => o.face - o.creditNotes)),
    outstanding: sum(exp.map((e) => e.outstanding)),
    available: sum(exp.map((e) => e.available)),
    settledTotal: sum(live.map((o) => o.paid)),
    stages, stageOf: stage, obligations: live, exposure: exp,
  };
}

/** qor1 address for an EVM address (re-exported for the web app, which does not depend on @qorechain/sdk directly). */
export { evmToQor } from "@qorechain/sdk";
