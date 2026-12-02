"use client";
// Collateral: what each exporter can borrow and why, read from CollateralController (limitOf, outstanding, capOf).
// "Recheck in this browser" recomputes the limits from the per-obligation caps (lib/verify.ts).
import { useEffect, useState } from "react";
import * as D from "@harbr/demo";
import { AppShell } from "../shell";
import { useParties, usd } from "../../lib/parties";
import { verifyCollateral, type Check } from "../../lib/verify";

export default function Collateral() {
  const p = useParties();
  const [obs, setObs] = useState<D.LedgerObligation[] | null>(null);
  const [exp, setExp] = useState<D.Exposure[] | null>(null);
  const [rates, setRates] = useState<Awaited<ReturnType<typeof D.milestoneRates>> | null>(null);
  const [tiers, setTiers] = useState<Record<string, number>>({});
  const [checks, setChecks] = useState<Check[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([D.allObligations(), D.exposureByExporter(), D.milestoneRates()])
      .then(async ([o, e, r]) => {
        setObs(o); setExp(e); setRates(r);
        const t = await Promise.all(e.map(async (x) => [x.exporter, (await D.creditRecord(x.exporter)).tier] as const));
        setTiers(Object.fromEntries(t));
      })
      .catch((e) => setErr(String(e)));
  }, []);

  return (
    <AppShell here="/collateral" title="Collateral"
      subtitle="How much each exporter can borrow against its trade assets. The limit is enforced on chain: a draw above it reverts OverLimit.">
      {err && <div className="error-bar">{err}</div>}
      <div className="card">
        <h3>Rules (read from the contract)</h3>
        <table className="kv"><tbody>
          <tr><td>Shipped (carrier signed)</td><td>{rates ? `${rates.shipped / 100}% of face` : "…"}</td></tr>
          <tr><td>Accepted (buyer signed)</td><td>{rates ? `${rates.accepted / 100}% of face, +${rates.tier1Bonus / 100}% for a Tier 1 exporter, capped at ${rates.cap / 100}%` : "…"}</td></tr>
          <tr><td>Also capped by</td><td>the accepted offer&apos;s advance rate and maximum amount</td></tr>
          <tr><td>Backs nothing</td><td>unfinanced, paid, disputed, overdue or defaulted obligations, and buyer-program advances (those are covered by the buyer)</td></tr>
        </tbody></table>
      </div>
      <div className="card">
        <h3>By exporter</h3>
        <div className="table-wrap">
          <table className="docs">
            <thead><tr><th>Exporter</th><th>Tier</th><th className="num-c">Gross limit (Σ caps)</th><th className="num-c">Outstanding</th><th className="num-c">Available (limitOf)</th></tr></thead>
            <tbody>
              {!exp && <tr><td colSpan={5} className="muted">Reading…</td></tr>}
              {exp?.map((e) => (
                <tr key={e.exporter}><td>{p.name(e.exporter)}</td><td>{tiers[e.exporter] === undefined ? "…" : `Tier ${tiers[e.exporter]}`}</td>
                  <td className="num-c">{usd(e.limit)}</td><td className="num-c">{usd(e.outstanding)}</td><td className="num-c"><b>{usd(e.available)}</b></td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="card">
        <h3>Obligations backing financing now</h3>
        <div className="table-wrap">
          <table className="docs">
            <thead><tr><th>#</th><th>Exporter</th><th>Milestone</th><th className="num-c">Face</th><th className="num-c">Cap</th><th className="num-c">Drawn</th></tr></thead>
            <tbody>
              {obs?.filter((o) => o.cap > 0n || o.drawn > 0n).map((o) => (
                <tr key={String(o.id)}><td><a href={`/assets#${o.id}`}>{String(o.id)}</a></td><td>{p.name(o.exporter)}</td><td>{o.milestone}</td>
                  <td className="num-c">{usd(o.face - o.creditNotes)}</td><td className="num-c">{usd(o.cap)}</td><td className="num-c">{usd(o.drawn)}</td></tr>
              ))}
              {obs && !obs.some((o) => o.cap > 0n || o.drawn > 0n) && <tr><td colSpan={6} className="muted">No obligation backs financing right now.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
      <div className="card">
        <div className="card-head"><h3>Recheck in this browser</h3>
          <button className="primary" onClick={async () => { setChecks(null); setChecks(await verifyCollateral()); }}>Recompute limits</button></div>
        <p className="muted small">Adds up each obligation&apos;s cap, subtracts the outstanding principal and compares with what the contract reports, then confirms ineligible obligations back nothing.</p>
        {checks?.map((c, i) => <div key={i} className="check-row"><i className={c.ok ? "ok" : "bad"}>{c.ok ? "✓" : "✗"}</i><div>{c.name}<small>{c.detail}</small></div></div>)}
      </div>
    </AppShell>
  );
}
