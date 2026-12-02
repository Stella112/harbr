"use client";
// Disputes, overdue and defaults: from ObligationRegistry events and current status. Dispute evidence is a sealed
// envelope (to the exporter, financier and auditor); the chain holds only its id.
import { useEffect, useState } from "react";
import * as D from "@harbr/demo";
import { NET } from "@harbr/chain";
import { AppShell } from "../shell";
import { useParties, usd, shortHash } from "../../lib/parties";

const OUTCOME = ["—", "Resumed", "Cancelled"]; // ObligationRegistry OUTCOME_RESUME = 1, OUTCOME_CANCEL = 2

export default function Disputes() {
  const p = useParties();
  const [obs, setObs] = useState<D.LedgerObligation[] | null>(null);
  const [ev, setEv] = useState<(D.LedgerEvent & { kind: string })[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([D.allObligations(), D.events("ObligationRegistry", "Disputed"), D.events("ObligationRegistry", "DisputeResolved"), D.events("ObligationRegistry", "Defaulted"), D.events("ObligationRegistry", "CreditNoteIssued")])
      .then(([o, a, b, c, d]) => {
        setObs(o);
        setEv([...a.map((x) => ({ ...x, kind: "Dispute opened" })), ...b.map((x) => ({ ...x, kind: "Dispute resolved" })), ...c.map((x) => ({ ...x, kind: "Default recorded" })), ...d.map((x) => ({ ...x, kind: "Credit note" }))]
          .sort((x, y) => Number(y.blockNumber - x.blockNumber)));
      })
      .catch((e) => setErr(String(e)));
  }, []);
  const open = obs?.filter((o) => o.status !== "Paid" && (o.status === "Disputed" || o.status === "Overdue" || o.defaulted)) ?? [];

  return (
    <AppShell here="/disputes" title="Disputes"
      subtitle="Disputed, overdue and defaulted obligations. A disputed or overdue obligation stops backing financing at once; both parties must sign to resolve.">
      {err && <div className="error-bar">{err}</div>}
      <div className="card">
        <h3>Open now</h3>
        <div className="table-wrap">
          <table className="docs">
            <thead><tr><th>#</th><th>Exporter</th><th>Buyer</th><th className="num-c">Face</th><th>Status</th><th>Sealed evidence</th></tr></thead>
            <tbody>
              {!obs && !err && <tr><td colSpan={6} className="muted">Reading…</td></tr>}
              {obs && open.length === 0 && <tr><td colSpan={6} className="muted">Nothing disputed, overdue or defaulted right now.</td></tr>}
              {open.map((o) => (
                <tr key={String(o.id)}><td><a href={`/assets#${o.id}`}>{String(o.id)}</a></td><td>{p.name(o.exporter)}</td><td>{p.name(o.buyer)}</td>
                  <td className="num-c">{usd(o.face - o.creditNotes)}</td><td><span className={`status s-${o.defaulted ? "Defaulted" : o.status}`}>{o.defaulted ? "Defaulted" : o.status}</span></td>
                  <td className="mono">{/^0x0+$/.test(o.disputeReasonHash) ? "—" : shortHash(o.disputeReasonHash)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="card">
        <h3>History</h3>
        <div className="table-wrap">
          <table className="docs">
            <thead><tr><th>Event</th><th>#</th><th>Detail</th><th>Block</th><th>Tx</th></tr></thead>
            <tbody>
              {ev?.length === 0 && <tr><td colSpan={5} className="muted">No disputes, credit notes or defaults on the v5 registry yet.</td></tr>}
              {ev?.map((e) => (
                <tr key={e.txHash + e.logIndex}>
                  <td>{e.kind}</td><td><a href={`/assets#${e.args.id}`}>{String(e.args.id)}</a></td>
                  <td>{e.kind === "Dispute opened" ? `by ${p.name(e.args.party)} · evidence ${shortHash(e.args.reasonHash)}`
                    : e.kind === "Dispute resolved" ? `${OUTCOME[Number(e.args.outcome)] ?? e.args.outcome} · adjust ${usd(BigInt(e.args.amountAdjust))} · new face ${usd(BigInt(e.args.newFace))}`
                    : e.kind === "Credit note" ? `${usd(BigInt(e.args.amount))} off · new face ${usd(BigInt(e.args.newFace))}` : "counts against the buyer's credit history"}</td>
                  <td>{String(e.blockNumber)}</td>
                  <td><a className="mono" href={`${NET.explorerTx}${e.txHash}`} target="_blank" rel="noreferrer">{shortHash(e.txHash)}</a></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
