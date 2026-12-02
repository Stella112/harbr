"use client";
// Buyer-backed early payment (reverse factoring, description 5.5). Programs are read from on-chain events; each acting
// party sees its own view: the buyer and the program financier see the program and its payables; a SUPPLIER sees only
// ITS OWN payables and rate (filtered in this browser). Program terms are sealed to buyer, financier and auditor and
// open here only for them. On-chain amounts and addresses are public (QoreSeal hides documents, not metadata).
import { useEffect, useState } from "react";
import * as D from "@harbr/demo";
import { publicClient, ADDRESSES, ABIS, NET } from "@harbr/chain";
import { parseAbiItem, type Hex } from "viem";
import { keysOf, ROLE_LABEL, RELAYER_URL, VAULT_URL, type Role } from "../../lib/keys";
import { useActingRole } from "../../lib/role";
import { PageShell } from "../shell";

const FROM_BLOCK = 11_100_000n; // v3 deployed at block ≈11,104,960 (DEPLOYMENTS.md)
const read = <T,>(c: keyof typeof ADDRESSES, fn: string, args: unknown[] = []) =>
  publicClient.readContract({ address: ADDRESSES[c], abi: ABIS[c], functionName: fn, args } as never) as Promise<T>;
const short = (h?: string) => (h ? `${h.slice(0, 10)}…${h.slice(-6)}` : "—");
const SUPPLIERS: Role[] = ["EXPORTER", "SUPPLIER_B"];
const SPAN = 9_999n; // the Diana RPC caps eth_getLogs at 10,000 blocks per query
/** eth_getLogs from FROM_BLOCK to the head, in windows the RPC accepts, oldest first. */
async function logsSince<E>(event: E): Promise<{ args: unknown }[]> {
  const head = await publicClient.getBlockNumber();
  const windows: [bigint, bigint][] = [];
  for (let from = FROM_BLOCK; from <= head; from += SPAN + 1n) windows.push([from, from + SPAN < head ? from + SPAN : head]);
  const parts = await Promise.all(windows.map(([fromBlock, toBlock]) => publicClient.getLogs({ address: ADDRESSES.BuyerProgram, event: event as never, fromBlock, toBlock })));
  return parts.flat() as { args: unknown }[];
}

export default function ProgramPage() {
  const { role, setRole, session, signedIn } = useActingRole("BUYER");
  const [data, setData] = useState<any>(null);
  const [opened, setOpened] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [last, setLast] = useState<D.TxResult | null>(null);
  const [tick, setTick] = useState(0);
  const ctx: D.Ctx = { keys: (r) => keysOf(r as Role), relayer: RELAYER_URL, vault: VAULT_URL, run: "page" };

  useEffect(() => {
    let live = true;
    setOpened(null);
    (async () => {
      const me = await keysOf(role);
      const [created, approved] = await Promise.all([
        logsSince(parseAbiItem("event ProgramCreated(bytes32 indexed programId, address indexed buyer, address indexed financier, uint16 rateBpsPerYear, uint256 programLimit, uint16 maxTenorDays, bytes32 termsHash)")),
        logsSince(parseAbiItem("event PayablesApproved(bytes32 indexed programId, uint256[] obligationIds, uint256 totalFace, uint256 used)")),
      ]);
      const programs = await Promise.all(created.slice(-3).reverse().map(async (l) => {
        const a = l.args as any;
        const p = await read<any>("BuyerProgram", "getProgram", [a.programId]);
        const ids: bigint[] = approved.filter((x) => (x.args as any).programId === a.programId).flatMap((x) => (x.args as any).obligationIds as bigint[]);
        const payables = await Promise.all(ids.map(async (id) => {
          const [o, adv] = await Promise.all([D.getObligation(String(id)), read<any>("BuyerProgram", "advanceOf", [id])]);
          const days = Number(await read<bigint>("BuyerProgram", "daysToDue", [o.dueDate]));
          return { id: String(id), exporter: o.exporter as Hex, face: o.amount, status: o.statusName, days, advance: BigInt(adv.advance), discount: BigInt(adv.discount),
            quote: D.discountFor(o.amount, Number(a.rateBpsPerYear), days) };
        }));
        return { id: a.programId as Hex, buyer: a.buyer as Hex, financier: a.financier as Hex, rate: Number(a.rateBpsPerYear), limit: BigInt(a.programLimit), used: BigInt(p.used), tenor: Number(a.maxTenorDays), terms: a.termsHash as Hex, payables };
      }));
      if (live) setData({ me: me.evm as Hex, programs });
    })().catch((e) => live && setData({ error: String(e) }));
    return () => {
      live = false;
    };
  }, [role, tick]);

  const isSupplier = SUPPLIERS.includes(role);
  async function early(programId: Hex, obligationId: string) {
    setBusy("Early payment");
    try {
      const me = await keysOf(role);
      const tx = await D.relay(ctx, "RequestEarlyPayment", {
        obligationId, programId, supplier: me.evm,
        nonce: (await D.nonceOf("BuyerProgram", me.evm)).toString(), deadline: (await D.deadline()).toString(),
      }, { signer: role, submitOnRevert: true });
      setLast(tx);
    } finally {
      setBusy(null);
      setTick((t) => t + 1);
    }
  }
  async function openTerms(id: Hex) {
    const r = await D.openFromVault(ctx, role, id);
    setOpened(r.ok ? new TextDecoder().decode(r.plaintext) : `✗ ${ROLE_LABEL[role]} cannot open the program terms: ${r.error}`);
  }
  const same = (a?: string, b?: string) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

  return (
    <PageShell here="/program" title="buyer program · reverse factoring" role={role} setRole={setRole} session={session}>
      <h2>Buyer-backed early payment</h2>
      <p className="muted">
        A creditworthy buyer and a financier sign a program (rate, limit, tenor); the buyer approves its suppliers' accepted invoices as irrevocable payables in one
        signed transaction; a supplier can then be paid now at the buyer's rate: face − face × rate × days / 365, rounded down to the cent.
        <b> Each supplier sees only its own deals here; amounts and addresses on chain are public.</b>
      </p>
      {data?.error && <div className="error-bar">{data.error}</div>}
      {!data ? <div className="card muted">Loading programs from QoreChain…</div> : !data.programs ? null : data.programs.length === 0 ? <div className="card muted">No program yet: run scenario 11 on the Demo page.</div> : data.programs.map((p: any) => {
        const party = same(p.buyer, data.me) || same(p.financier, data.me) || role === "AUDITOR";
        const rows = p.payables.filter((x: any) => party || (isSupplier && same(x.exporter, data.me)));
        return (
          <div className="card" key={p.id}>
            <h3>Program <span className="mono">{short(p.id)}</span></h3>
            {party || rows.length ? (
              <table className="kv"><tbody>
                <tr><td>Rate</td><td>{p.rate / 100}% a year {isSupplier ? "(your program rate)" : ""}</td></tr>
                {party && <tr><td>Limit used</td><td>{D.fmtUsd(p.used)} of {D.fmtUsd(p.limit)} · max tenor {p.tenor} days</td></tr>}
                <tr><td>Terms (sealed)</td><td><span className="mono">{short(p.terms)}</span> <button className="link" onClick={() => openTerms(p.terms)}>Open as {ROLE_LABEL[role]}</button></td></tr>
              </tbody></table>
            ) : <p className="muted">{ROLE_LABEL[role]} has no deals in this program.</p>}
            {rows.length > 0 && (
              <table className="docs"><thead><tr><th>Payable</th><th>Face</th><th>Days to due</th><th>Status</th><th>Early payment</th></tr></thead><tbody>
                {rows.map((x: any) => (
                  <tr key={x.id}>
                    <td>#{x.id}</td><td>{D.fmtUsd(x.face)}</td><td>{x.days}</td><td>{x.status}</td>
                    <td>{x.advance > 0n ? `paid ${D.fmtUsd(x.advance)} (cost ${D.fmtUsd(x.discount)})`
                      : same(x.exporter, data.me) && x.status === "Accepted"
                        ? <button disabled={!signedIn || !!busy} onClick={() => early(p.id, x.id)}>Take {D.fmtUsd(BigInt(x.face) - BigInt(x.quote))} now (cost {D.fmtUsd(x.quote)})</button>
                        : `quote: cost ${D.fmtUsd(x.quote)}`}</td>
                  </tr>
                ))}
              </tbody></table>
            )}
          </div>
        );
      })}
      {opened && <pre className="plain">{opened}</pre>}
      {busy && <div className="busy">⏳ {busy}… (signed in this browser, relayed to QoreChain)</div>}
      {last && <div className={`result ${last.status === "success" ? "ok" : "bad"}`}>tx <a className="mono" href={`${NET.explorerTx}${last.txHash}`} target="_blank" rel="noreferrer">{short(last.txHash)}</a> · {last.status}{last.decodedError ? ` · ${last.decodedError}` : ""}</div>}
    </PageShell>
  );
}
