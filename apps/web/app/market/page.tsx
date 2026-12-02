"use client";
// Financing marketplace: sealed offers posted on OfferBook, which were accepted (terms public once accepted), and the
// other ways to get financed (the lender pool, buyer programs). Offer terms stay sealed to the exporter until it accepts.
import { useEffect, useState } from "react";
import * as D from "@harbr/demo";
import { NET } from "@harbr/chain";
import { AppShell } from "../shell";
import { useParties, usd, shortHash } from "../../lib/parties";

export default function Market() {
  const p = useParties();
  const [posted, setPosted] = useState<D.LedgerEvent[] | null>(null);
  const [accepted, setAccepted] = useState<D.LedgerEvent[]>([]);
  const [synd, setSynd] = useState<D.LedgerEvent[]>([]);
  const [pool, setPool] = useState<Awaited<ReturnType<typeof D.poolState>> | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([D.events("OfferBook", "OfferPosted"), D.events("OfferBook", "OfferAccepted"), D.events("OfferBook", "SyndicateAccepted"), D.poolState()])
      .then(([a, b, c, d]) => { setPosted(a.reverse()); setAccepted(b); setSynd(c); setPool(d); })
      .catch((e) => setErr(String(e)));
  }, []);
  const acc = (id: bigint, offer: bigint) => accepted.find((a) => BigInt(a.args.obligationId) === id && BigInt(a.args.offerId) === offer);
  const syndOf = (id: bigint) => synd.find((s) => BigInt(s.args.obligationId) === id);

  return (
    <AppShell here="/market" title="Financing marketplace"
      subtitle="Lenders bid on accepted trade obligations with sealed offers. Only the exporter can read a bid; the accepted terms become public on chain.">
      {err && <div className="error-bar">{err}</div>}
      <div className="kpis">
        <div className="kpi"><span>Offers posted</span><b>{posted ? posted.length : "…"}</b><small>sealed to the exporter (ML-KEM-1024)</small></div>
        <div className="kpi"><span>Offers accepted</span><b>{posted ? accepted.length + synd.length : "…"}</b><small>exporter-signed (ML-DSA-87); terms on chain</small></div>
        <a className="kpi" href="/pool"><span>Lender pool · idle</span><b>{usd(pool?.idle)}</b><small>funds draws for offers that name the pool</small></a>
        <a className="kpi" href="/program"><span>Buyer programs</span><b>→</b><small>early payment at the buyer&apos;s rate</small></a>
      </div>
      <div className="card">
        <h3>Offers</h3>
        <div className="table-wrap">
          <table className="docs">
            <thead><tr><th>Obligation</th><th>Offer</th><th>Lender</th><th>Sealed offer</th><th>Accepted terms</th><th>Tx</th></tr></thead>
            <tbody>
              {!posted && !err && <tr><td colSpan={6} className="muted">Reading OfferBook…</td></tr>}
              {posted?.length === 0 && <tr><td colSpan={6} className="muted">No offers on the v5 OfferBook yet.</td></tr>}
              {posted?.map((e) => {
                const id = BigInt(e.args.obligationId), offer = BigInt(e.args.offerId), a = acc(id, offer), s = syndOf(id);
                return (
                  <tr key={e.txHash + e.logIndex}>
                    <td><a href={`/assets#${id}`}>{String(id)}</a></td><td>{String(offer)}</td><td>{p.name(e.args.financier)}</td>
                    <td className="mono">{shortHash(e.args.sealedOfferHash)}</td>
                    <td>{a ? <>✓ {Number(a.args.rateBps) / 100}% advance · {Number(a.args.feeBps) / 100}% fee · up to {usd(BigInt(a.args.maxAmount))}</> : s ? <>✓ in a syndicate of {String(s.args.members)}</> : <span className="muted">sealed · not accepted</span>}</td>
                    <td><a className="mono" href={`${NET.explorerTx}${e.txHash}`} target="_blank" rel="noreferrer">{shortHash(e.txHash)}</a></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="muted small">To read a bid, act as the exporter in <a href="/desk?as=EXPORTER">My desk</a>: the offer opens in your browser with the exporter&apos;s key. Anyone else gets a visible decryption failure.</p>
      </div>
    </AppShell>
  );
}
