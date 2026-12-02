"use client";
// Trade assets: every obligation on the v5 registry, read live. Contents stay sealed, so each asset is shown by its
// on-chain record. "Verify in this browser" re-checks the ML-DSA signatures and the sealed documents (lib/verify.ts).
import { useEffect, useMemo, useState } from "react";
import * as D from "@harbr/demo";
import { NET } from "@harbr/chain";
import { AppShell } from "../shell";
import { useParties, usd, shortHash } from "../../lib/parties";
import { verifyObligation, type Check } from "../../lib/verify";

const STATUSES = ["All", "Draft", "Shipped", "Accepted", "Financed", "Paid", "Disputed", "Overdue"];
const day = (t: bigint) => new Date(Number(t) * 1000).toISOString().slice(0, 10);

export default function Assets() {
  const p = useParties();
  const [obs, setObs] = useState<D.LedgerObligation[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [status, setStatus] = useState("All");
  const [party, setParty] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    D.allObligations().then(setObs).catch((e) => setErr(String(e)));
    const h = window.location.hash.slice(1);
    if (h) setOpen(h);
  }, []);

  const list = useMemo(() => (obs ?? []).filter((o) =>
    (status === "All" || o.status === status) &&
    (!party || [o.exporter, o.buyer, o.carrier].some((a) => p.name(a).toLowerCase().includes(party.toLowerCase()) || a.toLowerCase().includes(party.toLowerCase())))), [obs, status, party, p]);

  return (
    <AppShell here="/assets" title="Trade assets"
      subtitle="Every commercial obligation registered on HARBR: who owes whom, how far it has moved, and how much is financed and paid. Documents stay sealed; the chain holds only hashes.">
      {err && <div className="error-bar">{err}</div>}
      <div className="filters">
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
          {STATUSES.map((s) => <option key={s} value={s}>{s === "Draft" ? "Registered" : s}</option>)}
        </select>
        <input placeholder="Filter by party or address" value={party} onChange={(e) => setParty(e.target.value)} />
        <span className="muted small">{obs ? `${list.length} of ${obs.length}` : "reading…"}</span>
      </div>
      <div className="card">
        <div className="table-wrap">
          <table className="docs">
            <thead><tr><th>#</th><th>Exporter</th><th>Buyer</th><th>Carrier</th><th className="num-c">Face</th><th>Due</th><th>Status</th><th className="num-c">Drawn</th><th className="num-c">Paid</th></tr></thead>
            <tbody>
              {!obs && !err && <tr><td colSpan={9} className="muted">Reading the registry…</td></tr>}
              {list.map((o) => (
                <AssetRow key={String(o.id)} o={o} name={p.name} open={open === String(o.id)} toggle={() => setOpen(open === String(o.id) ? null : String(o.id))} />
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <p className="muted small">Parties are fictional demo accounts (or your own test identity). Read live from QoreChain Diana (chain {NET.chainId}).</p>
    </AppShell>
  );
}

function AssetRow({ o, name, open, toggle }: { o: D.LedgerObligation; name: (a?: string) => string; open: boolean; toggle: () => void }) {
  const [checks, setChecks] = useState<Check[] | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (tamper: boolean) => { setBusy(true); setChecks(null); setChecks(await verifyObligation(o, tamper)); setBusy(false); };
  return (
    <>
      <tr id={String(o.id)} className={open ? "hl" : ""} onClick={toggle} style={{ cursor: "pointer" }}>
        <td>{String(o.id)}</td><td>{name(o.exporter)}</td><td>{name(o.buyer)}</td><td>{name(o.carrier)}</td>
        <td className="num-c">{usd(o.face - o.creditNotes)}</td><td>{day(o.dueDate)}</td>
        <td><span className={`status s-${o.status}`}>{o.status === "Draft" ? "Registered" : o.status}</span></td>
        <td className="num-c">{usd(o.drawn)}</td><td className="num-c">{usd(o.paid)}</td>
      </tr>
      {open && (
        <tr><td colSpan={9}>
          <table className="kv"><tbody>
            <tr><td>Milestone</td><td>{o.milestone === "None" ? "not shipped yet" : o.milestone}{o.delivered ? " · delivered" : ""}{o.financed ? " · financed" : ""}{o.defaulted ? " · defaulted" : ""}</td></tr>
            <tr><td>Face · credit notes</td><td>{usd(o.face)}{o.creditNotes ? ` − ${usd(o.creditNotes)}` : ""}</td></tr>
            <tr><td>Backs financing now (capOf)</td><td>{usd(o.cap)}</td></tr>
            <tr><td>Fingerprint (duplicate guard)</td><td className="mono">{o.fingerprint}</td></tr>
            <tr><td>Sealed invoice</td><td className="mono">{shortHash(o.docHash)}</td></tr>
            <tr><td>Sealed bill of lading</td><td className="mono">{/^0x0+$/.test(o.blHash) ? "—" : shortHash(o.blHash)}</td></tr>
            <tr><td>Sealed proof of delivery</td><td className="mono">{/^0x0+$/.test(o.podHash) ? "—" : shortHash(o.podHash)}</td></tr>
          </tbody></table>
          <div className="actions" style={{ marginTop: 10 }}>
            <button className="primary" disabled={busy} onClick={() => run(false)}>{busy ? "Verifying…" : "Verify in this browser"}</button>
            <button disabled={busy} onClick={() => run(true)} title="Flip one bit of each digest and envelope: every check must fail">Try with one byte changed</button>
          </div>
          {checks && <div style={{ marginTop: 8 }}>{checks.map((c, i) => (
            <div key={i} className="check-row"><i className={c.ok ? "ok" : c.ok === false ? "bad" : ""}>{c.ok ? "✓" : c.ok === false ? "✗" : "–"}</i><div>{c.name}<small>{c.detail}</small></div></div>
          ))}</div>}
        </td></tr>
      )}
    </>
  );
}
