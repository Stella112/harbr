"use client";
import { useEffect, useState, type ReactNode } from "react";
import * as D from "@harbr/demo";
import { NET, ADDRESSES, publicClient, HarbrPoolVaultAbi } from "@harbr/chain";
import { keysOf, ROLES, ROLE_LABEL, RELAYER_URL, VAULT_URL, ALLOWED_HOSTS, type Role } from "../lib/keys";
import type { RunState, StepResult } from "../lib/run";
import { Nav } from "./shell";

export type Mode = "verifiable" | "confidential";
const short = (h?: string, n = 10) => (h ? `${h.slice(0, n)}…${h.slice(-6)}` : "—");
const TxLink = ({ hash }: { hash?: string }) =>
  hash ? <a className="mono" href={`${NET.explorerTx}${hash}`} target="_blank" rel="noreferrer">{short(hash)}</a> : <span>—</span>;

// ------------------------------------------------------------------ guard + header

export function LocalOnlyGuard({ children }: { children: ReactNode }) {
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => setOk(ALLOWED_HOSTS.includes("*") || ALLOWED_HOSTS.includes(location.hostname)), []); // "*": open demo (Maris, 1 Dec)
  if (ok === false) return <main className="blocked">HARBR uses testnet demo keys and only runs on localhost or the demo host.</main>;
  return <>{children}</>;
}

function useHealth() {
  const [h, setH] = useState({ relayer: false, vault: false });
  useEffect(() => {
    const check = async () => {
      const ping = (u: string) => fetch(`${u}/health`).then((r) => r.ok).catch(() => false);
      setH({ relayer: await ping(RELAYER_URL), vault: await ping(VAULT_URL) });
    };
    check();
    const t = setInterval(check, 10_000);
    return () => clearInterval(t);
  }, []);
  return h;
}

/** How signed intents reach the chain: relayer first with fallback to the signer's own account, or always own account. */
export type Submit = "fallback" | "direct";

export function Header(p: {
  role: Role; setRole: (r: Role) => void; mode: Mode; setMode: (m: Mode) => void; run: string; onReset: () => void;
  submit: Submit; setSubmit: (s: Submit) => void;
  session: { role: Role; address: string } | { role: Role; error: string } | null;
}) {
  const h = useHealth();
  const [addr, setAddr] = useState<{ cosmos: string; evm: string } | null>(null);
  useEffect(() => {
    setAddr(null);
    keysOf(p.role).then((k) => setAddr({ cosmos: k.cosmos, evm: k.evm }));
  }, [p.role]);
  return (
    <header className="top">
      <div className="brand">
        <a className="logo" href="/">⚓ HARBR</a>
        <span className="tag">quantum-safe trade finance</span>
      </div>
      <div className="badges">
        <span className="badge net">Diana testnet · chain {NET.chainId}</span>
        <span className="badge sim">hUSD · simulated test token</span>
        <span className={`badge ${h.relayer ? "up" : "down"}`} title="If the relayer is down, actions are sent from the signer's own account (same signed intent, own scoped EVM window)">relayer {h.relayer ? "up" : "down · own-account fallback"}</span>
        <span className={`badge ${h.vault ? "up" : "down"}`}>vault {h.vault ? "up" : "down"}</span>
        <span className="badge keys">testnet demo keys</span>
      </div>
      <Nav here="/dashboard" />
      <nav className="roles">
        {ROLES.map((r) => (
          <button key={r} className={r === p.role ? "on" : ""} onClick={() => p.setRole(r)}>{ROLE_LABEL[r]}</button>
        ))}
      </nav>
      <div className="sub">
        <div className="mode">
          <button className={p.mode === "verifiable" ? "on" : ""} onClick={() => p.setMode("verifiable")}>Verifiable <small>public hashes & confirmations</small></button>
          <button className={p.mode === "confidential" ? "on" : ""} onClick={() => p.setMode("confidential")}>Confidential <small>sealed documents & offers</small></button>
        </div>
        <div className="me">
          Acting as <b>{ROLE_LABEL[p.role]}</b> <span className="mono">{addr ? `${addr.cosmos.slice(0, 12)}… · ${short(addr.evm, 8)}` : "deriving keys…"}</span>
          {" "}
          {!p.session ? <span className="badge">QoreSign: signing in…</span>
            : "address" in p.session ? <span className="badge up" title="Sign-In-With-QoreChain: secp256k1 + ML-DSA-87, verified by the server against the key registered on chain">✓ QoreSign session</span>
            : <span className="badge down" title={p.session.error}>QoreSign refused</span>}
        </div>
        <div className="mode" title="Who delivers your signed actions. The contracts check the ML-DSA signature, never the sender, so both routes are equally safe.">
          <button className={p.submit === "fallback" ? "on" : ""} onClick={() => p.setSubmit("fallback")}>Relayer <small>own account if it is down</small></button>
          <button className={p.submit === "direct" ? "on" : ""} onClick={() => p.setSubmit("direct")}>My account <small>bypass the relayer · pays own gas</small></button>
        </div>
        <button className="ghost" onClick={p.onReset}>New run</button>
      </div>
    </header>
  );
}

// ------------------------------------------------------------------ demo rail

export function StepCard(p: {
  n: number; title: string; expect: string; hint?: string; role: Role; results: StepResult[];
  actions: { who: Role; label: string; enabled: boolean; run: () => void }[];
}) {
  return (
    <div className="step">
      <div className="step-head">
        <span className="num">{p.n}</span>
        <div>
          <div className="title">{p.title}</div>
          <div className="expect">Expected: {p.expect}</div>
        </div>
      </div>
      {p.hint && <div className="hint">{p.hint}</div>}
      <div className="actions">
        {p.actions.map((a, i) => (
          <button key={i} disabled={!a.enabled} title={a.who !== p.role ? `Switch to ${ROLE_LABEL[a.who]}` : ""} onClick={a.run}>
            <span className="who">{ROLE_LABEL[a.who]}</span> {a.label}
          </button>
        ))}
      </div>
      {p.results.map((r, i) => (
        <div key={i} className={`result ${r.ok ? (r.expectedRevert ? "refused" : "ok") : "bad"}`}>
          <div className="r-head">
            <b>{r.label}</b> <span className="muted">{r.role} · {r.at}</span>
            <span className="pill">{r.expectedRevert ? (r.ok ? "REFUSED ON CHAIN ✓" : "NOT REFUSED ✗") : r.ok ? "OK" : "FAILED"}</span>
          </div>
          {r.tx && (
            <div className="r-body">
              tx <TxLink hash={r.tx.txHash} /> · <b>{r.tx.status ?? `HTTP ${r.tx.http}`}</b>
              {r.tx.decodedError && <> · revert <code>{r.tx.decodedError}</code></>}
              {r.tx.error && !r.tx.txHash && <> · <code>{r.tx.error}</code></>}
              {r.tx.gasUsed && <span className="muted"> · gas {Number(r.tx.gasUsed).toLocaleString()}</span>}
              {r.tx.events?.length ? <div className="muted">events: {r.tx.events.map((e) => e.event).join(", ")}</div> : null}
              {r.tx.route === "direct" && <div className="route">↪ sent from the signer's own account{r.tx.fallbackReason && r.tx.fallbackReason !== "direct mode" ? ` · ${r.tx.fallbackReason}` : " · relayer bypassed"}</div>}
            </div>
          )}
          {r.txs && <div className="r-body">{r.txs.map((t, j) => <div key={j}>tx <TxLink hash={t.txHash} /> · <b>{t.status}</b>{t.decodedError && <> · <code>{t.decodedError}</code></>}{t.route === "direct" && <span className="route"> · own account</span>}</div>)}</div>}
          {r.note && <div className="r-note">{r.note}</div>}
        </div>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ Verifiable mode

export function Verifiable({ state, tick }: { state: RunState; tick: number }) {
  const [data, setData] = useState<any>(null);
  useEffect(() => {
    let live = true;
    (async () => {
      const exporter = await keysOf("EXPORTER");
      // one role whose demo key is missing must not blank the whole panel: skip it
      const parties = (await Promise.all((ROLES as readonly Role[]).map(async (r) => {
        try {
          const k = await keysOf(r);
          return { role: r, evm: k.evm, ...(await D.bindingState(k.evm)) };
        } catch {
          return null;
        }
      }))).filter((p): p is NonNullable<typeof p> => p !== null);
      const id = state.obligationId;
      const ob = id ? await D.getObligation(id) : null;
      const acc = id ? await D.getAccepted(id) : null;
      const lim = await D.limitOf(exporter.evm);
      const lb = id ? await D.lockboxPaid(id) : null;
      const [credit, rates, pool] = await Promise.all([D.creditRecord(exporter.evm), D.milestoneRates(), D.poolState()]);
      // v4: is this obligation's carrier / buyer on the pool committee's approved lists? (any lender can check)
      const approved = ob ? await Promise.all([
        publicClient.readContract({ address: ADDRESSES.HarbrPoolVault, abi: HarbrPoolVaultAbi, functionName: "allowedCarrier", args: [ob.carrier] }),
        publicClient.readContract({ address: ADDRESSES.HarbrPoolVault, abi: HarbrPoolVaultAbi, functionName: "allowedBuyer", args: [ob.buyer] }),
      ]).then(([carrier, buyer]) => ({ carrier: carrier as boolean, buyer: buyer as boolean })) : null;
      if (live) setData({ parties, ob, acc, lim, lb, credit, rates, pool, approved });
    })().catch((e) => live && setData({ error: String(e) }));
    return () => { live = false; };
  }, [state.obligationId, tick]);

  const ob = data?.ob;
  const row = (k: string, v: ReactNode) => <tr key={k}><td>{k}</td><td>{v}</td></tr>;
  return (
    <div>
      <h2>Verifiable · what anyone can check on chain</h2>
      <p className="muted">Read live from QoreChain Diana. No keys, no plaintext: only hashes, signatures' effects and statuses.</p>
      {data?.error && <div className="denied">Could not read the chain: <span className="mono">{String(data.error).slice(0, 200)}</span></div>}
      <div className="card">
        <h3>Obligation {state.obligationId ? `#${state.obligationId}` : "(not registered yet)"}</h3>
        {ob ? (
          <table className="kv"><tbody>
            {row("Status", <span className={`status s-${ob.statusName}`}>{ob.statusName}</span>)}
            {row("Milestone (advance rate)", ob.milestoneName === "None" ? "— (not shipped)" : `${ob.milestoneName} · ${ob.milestoneName === "Accepted" ? data.rates?.accepted / 100 : data.rates?.shipped / 100}%`)}
            {row("Amount", D.fmtUsd(ob.amount))}
            {row("Fingerprint (double-financing key)", <span className="mono">{short(ob.fingerprint, 14)}</span>)}
            {row("Carrier shipped (ML-DSA)", ob.milestone >= 2 ? "✓ yes" : "no")}
            {data.approved && row("Carrier on the committee's approved list", data.approved.carrier ? "✓ approved (pool will lend)" : "✗ not approved (pool refuses; direct lenders decide)")}
            {data.approved && row("Buyer on the allowed list", data.approved.buyer ? "✓ allowed (counts toward Tier 1)" : "✗ not allowed")}
            {row("Buyer accepted (ML-DSA)", ob.milestone >= 3 ? "✓ yes" : "no")}
            {row("docHash = invoice container", <span className="mono">{short(ob.docHash, 14)} {state.invoice && (state.invoice.id === ob.docHash ? "✓ matches vault" : "✗")}</span>)}
            {row("blHash = bill of lading container", <span className="mono">{short(ob.blHash, 14)} {state.bl && (state.bl.id === ob.blHash ? "✓ matches vault" : "✗")}</span>)}
            {row("Accepted offer", data.acc && data.acc.offerId > 0n ? <>#{String(data.acc.offerId)} · {data.acc.rateBps / 100}% advance · {data.acc.feeBps / 100}% fee · terms <span className="mono">{short(data.acc.termsHash, 12)}</span></> : "—")}
            {row("Lockbox paid", data.lb ? `${D.fmtUsd(data.lb.paid)} (financier ${D.fmtUsd(data.lb.toFinancier)})` : "—")}
          </tbody></table>
        ) : <p className="muted">Register the invoice in step 1 (as Exporter).</p>}
      </div>
      <div className="card">
        <h3>Collateral controller · exporter</h3>
        {data?.lim ? (
          <div className="meters">
            <div><span>Available limit</span><b>{D.fmtUsd(data.lim.limit)}</b></div>
            <div><span>Outstanding</span><b>{D.fmtUsd(data.lim.outstanding)}</b></div>
            <div><span>Rule</span><b>Σ face × min(milestone 60/80% (+5% Tier 1, ≤85%), offer rate) − outstanding</b></div>
          </div>
        ) : "…"}
        {state.waterfall && <p>Waterfall: financier A received <b>{D.fmtUsd(BigInt(state.waterfall.toFinancier))}</b> first, exporter <b>{D.fmtUsd(BigInt(state.waterfall.toExporter))}</b>.</p>}
      </div>
      <div className="card">
        <h3>Portable credit history · exporter (CreditHistory)</h3>
        {data?.credit ? (
          <div className="meters">
            <div><span>Tier</span><b>{data.credit.tier === 1 ? "Tier 1 · +5%" : "Tier 0"}</b></div>
            <div><span>Paid on time / late / defaults</span><b>{data.credit.paidOnTime} / {data.credit.paidLate} / {data.credit.defaulted}</b></div>
            <div><span>Volume paid</span><b>${data.credit.volumePaidUsd.toLocaleString("en-US")}</b></div>
          </div>
        ) : "…"}
        <p className="muted small">Public numbers only. Includes labelled demo history. Details are shared by sealing a history pack to a lender (consent logged on chain).</p>
      </div>
      <div className="card">
        <h3>Lender pool · Asset Kit ERC-4626 vault (HarbrPoolVault)</h3>
        {data?.pool ? (
          <>
            <div className="meters">
              <div><span>Total assets</span><b>{D.fmtUsd(data.pool.totalAssets)}</b></div>
              <div><span>Idle / lent</span><b>{D.fmtUsd(data.pool.idle)} / {D.fmtUsd(data.pool.lent)}</b></div>
              <div><span>Share price</span><b>{(Number(data.pool.sharePrice) / 1e6).toFixed(6)} hUSD</b></div>
            </div>
            <p className="muted small">Limits (2-of-3 ML-DSA committee): per exporter {D.fmtUsd(data.pool.limits.maxPerExporter)} · per buyer {D.fmtUsd(data.pool.limits.maxPerBuyer)} · single pull {D.fmtUsd(data.pool.limits.maxSingle)} · risk nonce {String(data.pool.riskNonce)}</p>
          </>
        ) : "…"}
      </div>
      {state.naive && (
        <div className="card weak">
          <h3>Weak control · NaiveInvoiceRegistry (deliberately insecure)</h3>
          <p>Same invoice <b>{state.naive.invoiceNumber}</b> registered as #{state.naive.ids.join(" and #")} and financed by Financier A <b>and</b> Financier B. HARBR refused the same invoice on chain (step 3).</p>
        </div>
      )}
      <div className="card">
        <h3>Identity · ML-KEM-1024 key bound to ML-DSA-87 identity (KeyBinding, with expiry)</h3>
        <table className="kv"><tbody>
          {data?.parties?.map((p: any) => row(ROLE_LABEL[p.role as Role], <>{p.state === "Valid" ? "✓ bound" : `✗ ${p.state === "None" ? "no binding" : p.state.toLowerCase()}`}{p.validUntil ? <span className="muted"> · valid until {new Date(p.validUntil * 1000).toISOString().slice(0, 10)}</span> : null} <span className="mono muted">{short(p.evm, 8)}</span></>))}
        </tbody></table>
      </div>
      <div className="card">
        <h3>Sealed documents (public metadata only)</h3>
        <DocTable state={state} />
      </div>
    </div>
  );
}

function docsOf(state: RunState): { name: string; doc: D.DocMeta }[] {
  const out: { name: string; doc: D.DocMeta }[] = [];
  if (state.invoice) out.push({ name: "Commercial invoice (JSON) · FULL tier", doc: state.invoice });
  if (state.bl) out.push({ name: "Bill of lading (PDF, simulated)", doc: state.bl });
  if (state.summary) out.push({ name: "Summary for bidding financiers · SUMMARY tier", doc: state.summary });
  if (state.totals) out.push({ name: "Totals for the auditor · TOTALS tier", doc: state.totals });
  if (state.fullPack) out.push({ name: "Full pack (invoice + BL) · accepted financier", doc: state.fullPack });
  if (state.auditPack) out.push({ name: "Full pack on request · auditor", doc: state.auditPack });
  if (state.historyPack) out.push({ name: "Credit history pack · Financier B", doc: state.historyPack });
  if (state.offers.A) out.push({ name: "Financing offer · Financier A", doc: state.offers.A.doc });
  if (state.offers.B) out.push({ name: "Financing offer · Financier B", doc: state.offers.B.doc });
  if (state.forged) out.push({ name: `Second invoice (#${state.forged.obligationId})`, doc: state.forged.doc });
  return out;
}

function DocTable({ state }: { state: RunState }) {
  const docs = docsOf(state);
  if (!docs.length) return <p className="muted">No documents yet.</p>;
  return (
    <table className="docs"><thead><tr><th>Document</th><th>Signed by</th><th>Sealed to</th><th>Ciphertext</th><th>sha256 id</th></tr></thead><tbody>
      {docs.map(({ name, doc }) => (
        <tr key={doc.id}><td>{name}</td><td>{ROLE_LABEL[doc.sender as Role]}</td><td>{doc.recipients.map((r) => ROLE_LABEL[r as Role]).join(", ")}</td><td>{doc.containerBytes.toLocaleString()} B</td><td className="mono">{short(doc.id, 12)}</td></tr>
      ))}
    </tbody></table>
  );
}

// ------------------------------------------------------------------ Confidential mode

export function Confidential({ state, role, ctx }: { state: RunState; role: Role; ctx: D.Ctx }) {
  const docs = docsOf(state);
  return (
    <div>
      <h2>Confidential · sealed documents and offers</h2>
      <p className="muted">
        Sealed in the sender’s browser with QoreSeal (ML-KEM-1024 + X25519) to the recipients’ on-chain keys; the vault, relayer and
        chain only ever see ciphertext and hashes. Opening happens <b>here</b>, as <b>{ROLE_LABEL[role]}</b>, after checking the sender’s
        ML-DSA-87 signature against its on-chain key.
      </p>
      {!docs.length && <div className="card muted">No sealed documents yet. Run step 1.</div>}
      {docs.map(({ name, doc }) => <DocCard key={doc.id + role} name={name} doc={doc} role={role} ctx={ctx} />)}
      <p className="muted small">QoreSeal limits, stated honestly: it hides contents, not metadata (who sent to whom, sizes, timing), and cannot compute on encrypted data. Envelopes are not signed by QoreSeal, so HARBR signs every one with ML-DSA-87.</p>
    </div>
  );
}

function DocCard({ name, doc, role, ctx }: { name: string; doc: D.DocMeta; role: Role; ctx: D.Ctx }) {
  const [res, setRes] = useState<D.OpenResult | null>(null);
  const [busy, setBusy] = useState(false);
  const listed = doc.recipients.includes(role);
  async function open() {
    setBusy(true);
    setRes(await D.openFromVault(ctx, role, doc.id));
    setBusy(false);
  }
  let view: ReactNode = null;
  if (res?.ok) {
    if (doc.purpose === "harbr/bl") {
      const url = URL.createObjectURL(new Blob([res.plaintext as BlobPart], { type: "application/pdf" }));
      view = <iframe className="pdf" src={url} title="bill of lading" />;
    } else if (doc.purpose === "harbr/full-pack") {
      const pack = JSON.parse(new TextDecoder().decode(res.plaintext));
      const pdf = Uint8Array.from(atob(pack.billOfLadingPdfBase64), (c) => c.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([pdf], { type: "application/pdf" }));
      view = <><pre className="plain">{JSON.stringify(pack.invoice, null, 2)}</pre><iframe className="pdf" src={url} title="bill of lading (full pack)" /></>;
    } else {
      let text = new TextDecoder().decode(res.plaintext);
      try { text = JSON.stringify(JSON.parse(text), null, 2); } catch { /* raw */ }
      view = <pre className="plain">{text}</pre>;
    }
  }
  return (
    <div className="card doc">
      <div className="doc-head">
        <h3>{name}</h3>
        <button disabled={busy} onClick={open}>{busy ? "Opening…" : `Open in this browser as ${ROLE_LABEL[role]}`}</button>
      </div>
      <div className="doc-meta">
        <span>signed by <b>{ROLE_LABEL[doc.sender as Role]}</b> (ML-DSA-87)</span>
        <span>mode <b>{doc.mode === "hybrid" ? "ML-KEM-1024 + X25519" : "ML-KEM-1024"}</b></span>
        <span>sealed to <b>{doc.recipients.map((r) => ROLE_LABEL[r as Role]).join(", ")}</b></span>
        <span>ciphertext <b>{doc.containerBytes.toLocaleString()} B</b></span>
        <span>id <b className="mono">{short(doc.id, 14)}</b></span>
      </div>
      {res && (res.ok ? (
        <div className="opened">
          <div className="ok-line">✓ Decrypted in this browser in {res.ms.toFixed(0)} ms · sender signature verified against its on-chain ML-DSA key</div>
          {view}
        </div>
      ) : (
        <div className="denied">
          <b>✗ {ROLE_LABEL[role]} cannot open this document</b>
          <div className="mono">{res.error}</div>
          <div className="muted">{listed ? "Unexpected: this role is a listed recipient." : `${ROLE_LABEL[role]} is not a listed recipient: there is no key entry for it in the envelope.`}</div>
        </div>
      ))}
    </div>
  );
}
