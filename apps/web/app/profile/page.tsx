"use client";
// Exporter profile (description 5.4): the portable on-chain credit record, its tier, sharing the details with a lender
// as a sealed pack (consent logged on chain), and a QoreSign MESSAGE PROOF that this browser controls the account
// whose record it shows — signed here (secp256k1 + ML-DSA-87), verified by /api/proof against the key on chain.
import { useEffect, useState } from "react";
import * as D from "@harbr/demo";
import { NET } from "@harbr/chain";
import { signMessage, classicalKeyFromPrivate } from "@qorechain/qoresign";
import { hexToBytes } from "viem";
import { keysOf, ROLE_LABEL, RELAYER_URL, VAULT_URL, type Role } from "../../lib/keys";
import { useActingRole } from "../../lib/role";
import { PageShell } from "../shell";

const PARTIES: Role[] = ["EXPORTER", "SUPPLIER_B", "BUYER", "FIN_A", "FIN_B"];
const short = (h?: string) => (h ? `${h.slice(0, 10)}…${h.slice(-6)}` : "—");

export default function ProfilePage() {
  const { role, setRole, session, signedIn } = useActingRole("EXPORTER");
  const [rec, setRec] = useState<any>(null);
  const [proof, setProof] = useState<{ text: string; result: any } | null>(null);
  const [share, setShare] = useState<D.TxResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const ctx: D.Ctx = { keys: (r) => keysOf(r as Role), relayer: RELAYER_URL, vault: VAULT_URL, run: "page" };

  useEffect(() => {
    let live = true;
    setRec(null);
    setProof(null);
    keysOf(role).then((k) => D.creditRecord(k.evm)).then((r) => live && setRec(r)).catch((e) => live && setRec({ error: String(e) }));
    return () => {
      live = false;
    };
  }, [role]);

  async function prove() {
    setBusy("Signing proof");
    try {
      const k = await keysOf(role);
      const block = await (await import("@harbr/chain")).publicClient.getBlockNumber();
      const text = `HARBR credit record proof\naccount: ${k.cosmos} (${k.evm})\nrecord: ${rec.paidOnTime} on time, ${rec.paidLate} late, ${rec.defaulted} defaults, tier ${rec.tier}\nat Diana block ${block}`;
      const signature = signMessage({ chainId: "qorechain-diana", signer: k.cosmos, data: text, classicalKey: classicalKeyFromPrivate(hexToBytes(k.evmPrivateKey as `0x${string}`), "eth_secp256k1"), pqKey: { secretKey: k.dsa.secretKey } });
      const r = await fetch("/api/proof", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ signer: k.cosmos, data: text, signature }) });
      setProof({ text, result: await r.json() });
    } finally {
      setBusy(null);
    }
  }
  async function shareWithB() {
    setBusy("Sealing history pack to Financier B");
    try {
      setShare((await D.shareHistory(ctx, "FIN_B")).tx);
    } finally {
      setBusy(null);
    }
  }

  return (
    <PageShell here="/profile" title="Portable credit history, read live from CreditHistory" role={role} setRole={setRole} session={session} roles={PARTIES}>
      <h2>{ROLE_LABEL[role]} · credit history</h2>
      <p className="muted">Written only by the Lockbox (payments) and the ObligationRegistry (disputes, defaults). Public numbers only; includes labelled <b>demo history</b> (three small invoices paid on testnet).</p>
      {rec?.error && <div className="error-bar">{rec.error}</div>}
      <div className="card">
        <h3>Record</h3>
        {!rec ? "…" : rec.error ? "Could not load the record (see above)." : (
          <>
            <div className="meters">
              <div><span>Tier</span><b>{rec.tier === 1 ? "Tier 1 · +5% advance (≤85%)" : "Tier 0"}</b></div>
              <div><span>On time / late (days late)</span><b>{rec.paidOnTime} / {rec.paidLate} ({rec.totalDaysLate})</b></div>
              <div><span>Defaults / disputes</span><b>{rec.defaulted} / {rec.disputed}</b></div>
            </div>
            <table className="kv"><tbody>
              <tr><td>Volume paid</td><td>${rec.volumePaidUsd.toLocaleString("en-US")}</td></tr>
              <tr><td>First / last activity</td><td>{rec.firstActivityAt ? new Date(rec.firstActivityAt * 1000).toISOString().slice(0, 16) : "—"} / {rec.lastActivityAt ? new Date(rec.lastActivityAt * 1000).toISOString().slice(0, 16) : "—"}</td></tr>
              <tr><td>Rule</td><td>Tier 1 = at least 3 on-time payments and no defaults</td></tr>
            </tbody></table>
          </>
        )}
      </div>
      <div className="card">
        <h3>Prove this record is mine (QoreSign message proof)</h3>
        <p className="muted small">Signs a statement in this browser with the account's secp256k1 and ML-DSA-87 keys; the server checks both, using the ML-DSA key registered on chain.</p>
        <button className="primary" disabled={!signedIn || !rec || !!busy} onClick={prove}>Sign and verify proof</button>
        {proof && (
          <div className={`result ${proof.result.verified ? "ok" : "bad"}`}>
            <pre className="plain">{proof.text}</pre>
            {proof.result.verified ? `✓ verified: ${proof.result.checks}` : `✗ ${proof.result.error}`}
          </div>
        )}
      </div>
      {role === "EXPORTER" && (
        <div className="card">
          <h3>Share history with a lender</h3>
          <p className="muted small">Seals the invoice-level history (buyer names, amounts, dates) to Financier B only; the pack's hash is logged on chain as consent (HistoryShared).</p>
          <button className="primary" disabled={!signedIn || !!busy} onClick={shareWithB}>Share with Financier B</button>
          {share && <div className={`result ${share.status === "success" ? "ok" : "bad"}`}>tx <a className="mono" href={`${NET.explorerTx}${share.txHash}`} target="_blank" rel="noreferrer">{short(share.txHash)}</a> · {share.status}</div>}
        </div>
      )}
      {busy && <div className="busy">⏳ {busy}…</div>}
    </PageShell>
  );
}
