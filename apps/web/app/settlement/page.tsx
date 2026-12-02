"use client";
// Settlement: buyer payments into the Lockbox and their waterfall (financier first, exporter the rest), repayments to
// lenders and the pool, and early payments from buyer programs. All from v5 contract events, with tx links.
import { useEffect, useState } from "react";
import * as D from "@harbr/demo";
import { NET } from "@harbr/chain";
import { AppShell } from "../shell";
import { useParties, usd, shortHash } from "../../lib/parties";
import { verifySettlement, type Check } from "../../lib/verify";

type Row = { kind: string; id: bigint; who: string; amount: bigint; detail: string; block: bigint; tx: string; key: string };
const TABS = [["payments", "Payments"], ["repayments", "Repayments"], ["history", "History"]] as const;

export default function Settlement() {
  const p = useParties();
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("payments");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [times, setTimes] = useState<Map<bigint, bigint>>(new Map());
  const [checks, setChecks] = useState<Check[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!p.ready) return;
    Promise.all([D.events("Lockbox", "Payment"), D.events("CollateralController", "Repaid"), D.events("HarbrPoolVault", "Repaid"), D.events("BuyerProgram", "EarlyPaid")])
      .then(async ([pay, rep, poolRep, early]) => {
        const r: Row[] = [
          ...pay.map((e) => ({ kind: "Payment", id: BigInt(e.args.obligationId), who: p.name(e.args.payer), amount: BigInt(e.args.amount),
            detail: `financier ${usd(BigInt(e.args.toFinancier))} first · exporter ${usd(BigInt(e.args.toExporter))}`, block: e.blockNumber, tx: e.txHash, key: e.txHash + e.logIndex })),
          ...rep.map((e) => ({ kind: "Repayment", id: BigInt(e.args.obligationId), who: p.name(e.args.exporter), amount: BigInt(e.args.principal),
            detail: "principal cleared from the exporter's credit line", block: e.blockNumber, tx: e.txHash, key: e.txHash + e.logIndex })),
          ...poolRep.map((e) => ({ kind: "Pool repayment", id: BigInt(e.args.obligationId), who: "Lender pool", amount: BigInt(e.args.amount),
            detail: `principal ${usd(BigInt(e.args.principal))} · income ${usd(BigInt(e.args.income))}`, block: e.blockNumber, tx: e.txHash, key: e.txHash + e.logIndex })),
          ...early.map((e) => ({ kind: "Early payment", id: BigInt(e.args.obligationId), who: p.name(e.args.supplier), amount: BigInt(e.args.advance),
            detail: `face ${usd(BigInt(e.args.face))} − discount ${usd(BigInt(e.args.discount))} · ${String(e.args.daysToDue)} days early`, block: e.blockNumber, tx: e.txHash, key: e.txHash + e.logIndex })),
        ].sort((a, b) => Number(b.block - a.block));
        setRows(r);
        setTimes(await D.blockTimes(r.slice(0, 60).map((x) => x.block)));
      })
      .catch((e) => setErr(String(e)));
  }, [p.ready]); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = rows?.filter((r) => tab === "history" || (tab === "payments" ? r.kind === "Payment" || r.kind === "Early payment" : r.kind.includes("epayment"))) ?? [];
  const when = (b: bigint) => { const t = times.get(b); return t ? new Date(Number(t) * 1000).toISOString().slice(0, 16).replace("T", " ") : `block ${b}`; };

  return (
    <AppShell here="/settlement" title="Payments & repayments"
      subtitle="The buyer pays the Lockbox; the Lockbox repays the financier principal plus fee first and sends the rest to the exporter. Every payment is an ML-DSA-authorised token move.">
      {err && <div className="error-bar">{err}</div>}
      <div className="tabs" role="tablist">
        {TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      <div className="card">
        <div className="table-wrap">
          <table className="docs">
            <thead><tr><th>When (UTC)</th><th>Type</th><th>#</th><th>From</th><th className="num-c">Amount</th><th>Detail</th><th>Tx</th></tr></thead>
            <tbody>
              {!rows && !err && <tr><td colSpan={7} className="muted">Reading contract events…</td></tr>}
              {rows && shown.length === 0 && <tr><td colSpan={7} className="muted">Nothing here yet on the v5 contracts.</td></tr>}
              {shown.map((r) => (
                <tr key={r.key}><td>{when(r.block)}</td><td>{r.kind}</td><td><a href={`/assets#${r.id}`}>{String(r.id)}</a></td><td>{r.who}</td>
                  <td className="num-c">{usd(r.amount)}</td><td className="small">{r.detail}</td>
                  <td><a className="mono" href={`${NET.explorerTx}${r.tx}`} target="_blank" rel="noreferrer">{shortHash(r.tx)}</a></td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="card">
        <div className="card-head"><h3>Recheck in this browser</h3>
          <button className="primary" onClick={async () => { setChecks(null); setChecks(await verifySettlement()); }}>Check the waterfall</button></div>
        {checks?.map((c, i) => <div key={i} className="check-row"><i className={c.ok ? "ok" : "bad"}>{c.ok ? "✓" : "✗"}</i><div>{c.name}<small>{c.detail}</small></div></div>)}
      </div>
    </AppShell>
  );
}
