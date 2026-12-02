"use client";
// Public evidence page (change orders 8.3/8.4): no keys, no login. Every contract and scenario tx links to the
// explorer; any visitor can try to open a sealed full pack with a key generated in THEIR browser — it fails, visibly.
import { useEffect, useState } from "react";
import { generateSealKeys } from "@qorechain/qoreseal";
import { verifyEnvelope, openDoc, isHarbrSealError } from "@harbr/seal";
import { VAULT_URL } from "../../lib/public";
import { AppShell } from "../shell";
import type { Hex } from "viem";
import { verifyRefusal, verifyCollateral, verifySettlement, type Check } from "../../lib/verify";

type Ev = any;
const short = (h?: string, n = 10) => (h ? `${h.slice(0, n)}…${h.slice(-6)}` : "—");
const usd = (v?: string) => (v ? `$${(Number(v) / 1e6).toLocaleString("en-US", { maximumFractionDigits: 2 })}` : "—");

export default function Evidence() {
  const [ev, setEv] = useState<Ev | null>(null);
  const [tryRes, setTryRes] = useState<string | null>(null);
  useEffect(() => {
    fetch("/evidence.json").then((r) => r.json()).then(setEv).catch(() => setEv({ error: true }));
  }, []);

  async function tryOpen() {
    setTryRes("Generating a fresh ML-KEM-1024 key in this browser and fetching the ciphertext…");
    try {
      const r = await fetch(`${VAULT_URL}/v1/blob/${ev.sample.fullPackId}`);
      const bytes = new Uint8Array(await r.arrayBuffer());
      const v = await verifyEnvelope(bytes);
      const mine = generateSealKeys(); // a fresh random ML-KEM-1024 + X25519 key, made in this browser
      try {
        await openDoc(bytes, mine);
        setTryRes("Unexpected: opened.");
      } catch (e) {
        const code = isHarbrSealError(e) ? `${e.code}${e.qoresealCode ? ` / ${e.qoresealCode}` : ""}` : String(e);
        setTryRes(`✗ Your browser could not open it: ${code}. The envelope is ${bytes.length.toLocaleString()} bytes of ciphertext (${v.mode}), signed by ${short(v.sender, 8)} with ML-DSA-87, sealed to ${v.recipients} recipient(s) — not you.`);
      }
    } catch (e) {
      setTryRes(`Vault unreachable: ${(e as Error).message}`);
    }
  }

  if (!ev) return <main className="loading">Loading evidence…</main>;
  if (ev.error) return <main className="loading">evidence.json missing (run scripts/gen-evidence.ts).</main>;
  const tx = (h?: string) => (h ? <a className="mono" href={`${ev.explorerTx}${h}`} target="_blank" rel="noreferrer">{short(h)}</a> : "—");
  const passed = ev.checks.filter((c: any) => c.ok).length;
  return (
    <AppShell here="/evidence" title="Verify & evidence" subtitle={<>Every claim, mapped to a transaction on QoreChain Diana (chain {ev.chainId}). No keys needed: re-check it all with <code>npm run judge</code>.</>}
      footer={<>HARBR · QoreChain Diana testnet · hUSD is a <b>testnet token with no value</b> · all parties are <b>fictional</b> · IRN is a <b>format placeholder</b></>}>
      <div className="evidence">
        <div className="card">
          <h3>Try it: open a sealed full pack as a visitor</h3>
          <p>This pack (invoice + bill of lading) is sealed to the accepted financier only. Your browser generates its own key and tries to open it.</p>
          <button className="primary" onClick={tryOpen}>Try to open it in this browser</button>
          {tryRes && <div className={tryRes.startsWith("✗") ? "denied" : "muted"} style={{ marginTop: 10 }}>{tryRes}</div>}
        </div>
        <VerifyPanel ev={ev} />
        <div className="card">
          <h3>Demo run {ev.run} · {passed}/{ev.checks.length} checks passed</h3>
          <p className="muted small">Started {ev.runStartedAt}. Every refusal below is a mined on-chain revert. Re-verify everything yourself: <code>npm run judge</code>.</p>
          <div className="meters">
            <div><span>Waterfall (financier first / exporter)</span><b>{usd(ev.numbers.waterfall.toFinancier)} / {usd(ev.numbers.waterfall.toExporter)}</b></div>
            <div><span>Early payment received (9%, 60 days)</span><b>{usd(ev.numbers.earlyPayment.received)}</b></div>
            <div><span>Pool redeem A / B</span><b>{usd(ev.numbers.pool.redeemA)} / {usd(ev.numbers.pool.redeemB)}</b></div>
          </div>
        </div>
        {ev.scenarios.map((s: any) => (
          <div className="card" key={s.n}>
            <h3>{s.n}. {s.title}</h3>
            <div className="expect">Expected: {s.expected}</div>
            {s.note && <p className="muted small">{s.note}</p>}
            {s.txs.length > 0 && (
              <div className="table-wrap"><table className="docs"><tbody>
                {s.txs.map((t: any, i: number) => (
                  <tr key={i}><td>{t.label}</td><td>{tx(t.hash)}</td><td className={t.status === "reverted" ? "rev" : ""}>{t.status ?? "—"}</td><td className="mono">{t.error ?? ""}</td></tr>
                ))}
              </tbody></table></div>
            )}
          </div>
        ))}
        <div className="card">
          <h3>Contracts (deployed {ev.deployedAt})</h3>
          <div className="table-wrap"><table className="docs"><tbody>
            {Object.entries(ev.contracts).map(([k, v]: [string, any]) => <tr key={k}><td>{k}</td><td className="mono">{v.address}</td><td>{tx(v.txHash)}</td></tr>)}
          </tbody></table></div>
        </div>
        <div className="card">
          <h3>Parties (testnet demo keys)</h3>
          <div className="table-wrap"><table className="docs"><tbody>
            {Object.entries(ev.roles).map(([k, v]: [string, any]) => <tr key={k}><td>{k}</td><td className="mono">{v.qor1}</td><td className="mono">{v.evm}</td><td>{tx(v.bindTx)}</td></tr>)}
          </tbody></table></div>
        </div>
      </div>
    </AppShell>
  );
}

/** Independent checks run in this browser against the public chain and vault (lib/verify.ts). */
function VerifyPanel({ ev }: { ev: Ev }) {
  const [rows, setRows] = useState<Check[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const refusals = (ev.scenarios as any[]).flatMap((s) => (s.txs as any[]).filter((t) => t.status === "reverted" && t.hash).map((t) => ({ hash: t.hash as Hex, error: String(t.error ?? ""), label: `${s.n}. ${t.label}` })));
  const run = async (label: string, f: () => Promise<Check[]>) => { setBusy(label); setRows(null); try { setRows(await f()); } finally { setBusy(null); } };
  return (
    <div className="card" id="refusals">
      <h3>Verify it yourself, in this browser</h3>
      <p className="muted small">These checks read the public chain and vault directly. Nothing is trusted from a HARBR server. Per-asset signature and document checks are on <a href="/assets">Trade assets</a> (open an asset, press &ldquo;Verify in this browser&rdquo;).</p>
      <div className="actions">
        <button className="primary" disabled={!!busy} onClick={() => run("refusals", async () => (await Promise.all(refusals.map((r) => verifyRefusal(r.hash, r.error)))).map((c, i) => ({ ...c, name: refusals[i]!.label })))}>{busy === "refusals" ? "Replaying…" : `Re-check ${refusals.length} recorded refusals`}</button>
        <button disabled={!!busy} onClick={() => run("collateral", verifyCollateral)}>{busy === "collateral" ? "Recomputing…" : "Recompute collateral limits"}</button>
        <button disabled={!!busy} onClick={() => run("settlement", verifySettlement)}>{busy === "settlement" ? "Checking…" : "Check settlement waterfall"}</button>
      </div>
      {rows && <div style={{ marginTop: 8 }}>{rows.map((c, i) => <div key={i} className="check-row"><i className={c.ok ? "ok" : c.ok === false ? "bad" : ""}>{c.ok ? "✓" : c.ok === false ? "✗" : "–"}</i><div>{c.name}<small>{c.detail}</small></div></div>)}</div>}
    </div>
  );
}
