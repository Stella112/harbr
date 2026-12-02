"use client";
// Overview: the trade finance book on QoreChain Diana, read live from the v5 contracts (packages/demo/src/ledger.ts).
// No example figures: every number is a contract read, and refusals are recorded tx hashes re-checked on chain.
// The guided cocoa story moved to /lab.
import { useEffect, useState } from "react";
import * as D from "@harbr/demo";
import { NET } from "@harbr/chain";
import { AppShell } from "../shell";
import { useParties, recordedRefusals, isConflict, usd, type Recorded } from "../../lib/parties";

type Data = Awaited<ReturnType<typeof D.overview>>;
const STAGES = ["Registered", "Shipped", "Accepted", "Financed", "Settled"] as const;

export default function Overview() {
  const p = useParties();
  const [d, setD] = useState<Data | null>(null);
  const [ref, setRef] = useState<(Recorded & { reverted: boolean | null })[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    D.overview().then((x) => live && setD(x)).catch((e) => live && setErr(String(e)));
    recordedRefusals()
      .then(async (rs) => { const c = await D.checkRefusals(rs.map((r) => ({ label: r.label, hash: r.hash, expected: r.expected }))); return rs.map((r, i) => ({ ...r, reverted: c[i]!.reverted })); })
      .then((x) => live && setRef(x)).catch(() => live && setRef([]));
    return () => { live = false; };
  }, []);

  const conflicts = ref?.filter((r) => isConflict(r) && r.reverted);
  const otherRefusals = ref?.filter((r) => !isConflict(r) && r.reverted);
  const recent = d?.obligations.slice(0, 8) ?? [];

  return (
    <AppShell here="/dashboard" title="Trade finance overview"
      subtitle="Registered trade obligations, financing exposure and settlement on QoreChain Diana, read live from the HARBR contracts.">
      {err && <div className="error-bar">{err}</div>}

      <div className="kpis">
        <Kpi label="Registered trade assets" value={usd(d?.faceTotal)} note={d ? `${d.count} obligations, net of credit notes` : "reading the registry…"} />
        <Kpi label="Outstanding financing" value={usd(d?.outstanding)} note="principal drawn and not yet repaid" />
        <Kpi label="Available financing" value={usd(d?.available)} note="what exporters can still draw (CollateralController.limitOf)" />
        <Kpi label="Conflicting claims blocked" value={conflicts ? String(conflicts.length).padStart(2, "0") : "…"}
          note={conflicts ? `duplicate invoice, split invoice or reused IRN · re-checked on chain · plus ${otherRefusals?.length ?? 0} other refusals` : "checking recorded refusals…"} href="/evidence#refusals" />
      </div>

      <div className="card">
        <h3>Financing lifecycle</h3>
        <ol className="lifecycle">
          {STAGES.map((s) => (
            <li key={s}><b>{d ? d.stages[s] : "…"}</b><span>{s}</span></li>
          ))}
        </ol>
        <p className="muted small">Each obligation counted once, at its furthest stage. Shipped = carrier signed (60% advance); Accepted = buyer signed (80%, 85% for Tier 1); Settled = paid in full through the Lockbox.</p>
      </div>

      <div className="ov-grid">
        <div className="card">
          <div className="card-head"><h3>Active trade obligations</h3><a href="/assets">View all →</a></div>
          <div className="table-wrap">
            <table className="docs">
              <thead><tr><th>#</th><th>Exporter</th><th>Buyer</th><th className="num-c">Face</th><th>Status</th><th className="num-c">Drawn</th><th className="num-c">Paid</th></tr></thead>
              <tbody>
                {!d && <tr><td colSpan={7} className="muted">Reading the registry…</td></tr>}
                {d && recent.length === 0 && <tr><td colSpan={7} className="muted">No obligations registered on the v5 registry yet.</td></tr>}
                {recent.map((o) => (
                  <tr key={String(o.id)}>
                    <td><a href={`/assets#${o.id}`}>{String(o.id)}</a></td>
                    <td>{p.name(o.exporter)}</td>
                    <td>{p.name(o.buyer)}</td>
                    <td className="num-c">{usd(o.face - o.creditNotes)}</td>
                    <td><span className={`status s-${o.status}`}>{o.status === "Draft" ? "Registered" : o.status}</span></td>
                    <td className="num-c">{usd(o.drawn)}</td>
                    <td className="num-c">{usd(o.paid)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <h3>Do something</h3>
          <div className="qa">
            <a href="/desk?as=EXPORTER">Register a trade asset<small>as the exporter, in My desk</small></a>
            <a href="/market">Request financing<small>offers, the pool and buyer programs</small></a>
            <a href="/collateral">Verify collateral<small>limits, drawn amounts and why</small></a>
            <a href="/evidence">Verify in your browser<small>signatures, documents, refusals</small></a>
            <a href="/try">Use your own wallet<small>be the exporter with QoreX</small></a>
            <a href="/lab">Live test lab<small>the guided cocoa story and all scenarios</small></a>
          </div>
          <h3 style={{ marginTop: 18 }}>Exposure by exporter</h3>
          <table className="kv"><tbody>
            {!d && <tr><td colSpan={2} className="muted">…</td></tr>}
            {d?.exposure.map((e) => (
              <tr key={e.exporter}><td>{p.name(e.exporter)}</td><td>{usd(e.outstanding)} of {usd(e.limit)} · <b>{usd(e.available)}</b> free</td></tr>
            ))}
          </tbody></table>
        </div>
      </div>

      <p className="muted small">
        Read live from QoreChain Diana (chain {NET.chainId}) · v5 contracts · parties are fictional demo accounts · amounts in hUSD, a testnet token with no value.
        Settled so far: {usd(d?.settledTotal)}.
      </p>
    </AppShell>
  );
}

function Kpi({ label, value, note, href }: { label: string; value: string; note: string; href?: string }) {
  const body = (<><span>{label}</span><b>{value}</b><small>{note}</small></>);
  return href ? <a className="kpi" href={href}>{body}</a> : <div className="kpi">{body}</div>;
}
