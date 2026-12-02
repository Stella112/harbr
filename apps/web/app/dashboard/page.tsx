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
const STAGE_TEXT: Record<string, [string, string]> = {
  Registered: ["Registered", "exporter signed the invoice"],
  Shipped: ["Shipped", "carrier signed: up to 60% can be borrowed"],
  Accepted: ["Accepted", "buyer signed: up to 80%"],
  Financed: ["Lender agreed", "exporter accepted a lender's offer"],
  Settled: ["Paid", "buyer paid; lender repaid first"],
};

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

  const idle = d && d.outstanding === 0n && d.available === 0n;

  return (
    <AppShell here="/dashboard" title="Overview"
      subtitle="Every invoice on HARBR, how much has been lent against them, and what has been paid, read live from the HARBR contracts on QoreChain Diana testnet.">
      {err && <div className="error-bar">{err}</div>}

      <div className="card ov-intro">
        <h3>What you are looking at</h3>
        <p>
          An exporter ships goods and waits months for the buyer to pay. On HARBR the exporter registers the invoice, the
          carrier and the buyer sign that the goods moved and arrived, and a lender advances part of the money now. When the
          buyer pays, the lender is repaid first and the exporter gets the rest. This page counts what has happened so far.
        </p>
        <p className="muted small" style={{ margin: 0 }}>
          The parties are fictional test accounts and the money is hUSD, a testnet token with no value. Nothing here is example
          data: every number is read from the contracts when the page loads.
        </p>
      </div>

      <div className="kpis">
        <Kpi label="Invoices on HARBR" value={usd(d?.faceTotal)}
          note={d ? `${d.count} invoices registered by exporters, total value after credit notes` : "reading the registry…"} />
        <Kpi label="Lent out now" value={usd(d?.outstanding)} note="advanced to exporters and not yet repaid" />
        <Kpi label="Can still be borrowed" value={usd(d?.available)} note="unused room against shipped or accepted invoices with an accepted offer" />
        <Kpi label="Double financing blocked" value={conflicts ? String(conflicts.length) : "…"}
          note={conflicts ? `attempts to finance an invoice twice, refused on chain (plus ${otherRefusals?.length ?? 0} other refusals: over-limit draws, forged signatures). Click to re-check.` : "checking recorded refusals…"} href="/evidence#refusals" />
      </div>
      {idle && (
        <div className="ov-hint">
          <b>Why $0?</b> No loan is open right now: every loan in the test runs has been repaid, and paid invoices can no longer
          back a loan. Open the <a href="/lab">Live test lab</a> to run one invoice from registration to repayment and watch these figures move.
        </div>
      )}

      <div className="card">
        <h3>Where each invoice is</h3>
        <ol className="lifecycle">
          {STAGES.map((s) => (
            <li key={s}><b>{d ? d.stages[s] : "…"}</b><span>{STAGE_TEXT[s][0]}</span><small>{STAGE_TEXT[s][1]}</small></li>
          ))}
        </ol>
        <p className="muted small">Each invoice is counted once, at the furthest step it has reached.</p>
      </div>

      <div className="ov-grid">
        <div className="card">
          <div className="card-head"><h3>Latest invoices</h3><a href="/assets">All invoices →</a></div>
          <div className="table-wrap">
            <table className="docs">
              <thead><tr><th>#</th><th>Seller</th><th>Buyer</th><th className="num-c">Amount</th><th>Step</th><th className="num-c">Borrowed</th><th className="num-c">Paid by buyer</th></tr></thead>
              <tbody>
                {!d && <tr><td colSpan={7} className="muted">Reading the registry…</td></tr>}
                {d && recent.length === 0 && <tr><td colSpan={7} className="muted">No invoices registered on the v5 contracts yet.</td></tr>}
                {recent.map((o) => {
                  const st = d!.stageOf(o);
                  return (
                    <tr key={String(o.id)}>
                      <td><a href={`/assets#${o.id}`}>{String(o.id)}</a></td>
                      <td>{p.name(o.exporter)}</td>
                      <td>{p.name(o.buyer)}</td>
                      <td className="num-c">{usd(o.face - o.creditNotes)}</td>
                      <td><span className={`status s-${o.status}`}>{o.defaulted ? "Defaulted" : o.status === "Disputed" || o.status === "Overdue" ? o.status : STAGE_TEXT[st][0]}</span></td>
                      <td className="num-c">{usd(o.drawn)}</td>
                      <td className="num-c">{usd(o.paid)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="muted small">&ldquo;Lender agreed&rdquo; with $0 borrowed means the exporter accepted a lender&rsquo;s offer but has not drawn money yet.</p>
        </div>

        <div className="card">
          <h3>Try it</h3>
          <div className="qa">
            <a href="/lab">Live test lab<small>run one invoice from start to finish, step by step</small></a>
            <a href="/try">Use your own wallet<small>be the exporter yourself, with QoreX</small></a>
            <a href="/desk?as=EXPORTER">Act as a party<small>exporter, buyer, carrier or lender, with their to-do list</small></a>
            <a href="/evidence">Check it yourself<small>re-verify signatures, documents and refusals in your browser</small></a>
          </div>
          <h3 style={{ marginTop: 18 }}>Borrowing by exporter</h3>
          <table className="kv"><tbody>
            {!d && <tr><td colSpan={2} className="muted">…</td></tr>}
            {d?.exposure.map((e) => (
              <tr key={e.exporter}><td>{p.name(e.exporter)}</td><td>{e.limit === 0n
                ? <span className="muted">nothing to borrow against now</span>
                : <>borrowed <b>{usd(e.outstanding)}</b> of a <b>{usd(e.limit)}</b> limit · {usd(e.available)} left</>}</td></tr>
            ))}
          </tbody></table>
          <p className="muted small">The limit is set on chain: 60% of an invoice once the carrier signs, 80% once the buyer accepts (85% for exporters with a good repayment record). <a href="/collateral">How it is worked out →</a></p>
        </div>
      </div>

      <p className="muted small">
        Read live from QoreChain Diana (chain {NET.chainId}) · v5 contracts · paid by buyers so far: {usd(d?.settledTotal)}.
      </p>
    </AppShell>
  );
}

function Kpi({ label, value, note, href }: { label: string; value: string; note: string; href?: string }) {
  const body = (<><span>{label}</span><b>{value}</b><small>{note}</small></>);
  return href ? <a className="kpi" href={href}>{body}</a> : <div className="kpi">{body}</div>;
}
