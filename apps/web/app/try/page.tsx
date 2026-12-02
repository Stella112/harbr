"use client";
// "Try with your wallet (test)": the visitor acts as an exporter with their OWN HARBR identity, beside the demo-role
// mode (unchanged). The wallet (any EIP-1193 browser wallet, via @qorechain/evm) signs one fixed message; this browser
// derives the visitor's ML-DSA-87 + ML-KEM-1024 keys from it (packages/demo/src/selfserve.ts explains why). Buyer,
// carrier and Financier A remain the fictional demo parties. Every signature and every seal happens in this browser.
import { useCallback, useEffect, useState } from "react";
import * as D from "@harbr/demo";
import { NET } from "@harbr/chain";
import { discoverEvmProviders, getEvmWalletClient, addQoreChainNetwork, type Eip1193Provider } from "@qorechain/evm";
import type { RoleKeys } from "@harbr/pq";
import type { Hex } from "viem";
import { keysOf, RELAYER_URL, VAULT_URL, type Role } from "../../lib/keys";
import { AppShell } from "../shell";

type Ident = { mnemonic: string; keys: RoleKeys; source: "wallet" | "random"; wallet?: Hex };
type Log = { label: string; hash?: string; status?: string; error?: string };
const STORE = "harbr.try.identity"; // test identity only: Diana testnet, no value
const usd = (v?: bigint) => (v === undefined ? "—" : `$${(Number(v) / 1e6).toLocaleString("en-US", { maximumFractionDigits: 2 })}`);
const qor = (u: bigint) => `${(Number(u) / 1e6).toFixed(3)} QOR`;
const short = (h?: string) => (h ? `${h.slice(0, 10)}…${h.slice(-6)}` : "—");
const load = <T,>(k: string): T | null => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : null; } catch { return null; } };
const save = (k: string, v: unknown) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };

export default function TryPage() {
  const [providers, setProviders] = useState<{ name: string; provider: Eip1193Provider; qorex: boolean }[]>([]);
  const [me, setMe] = useState<Ident | null>(null);
  const [bal, setBal] = useState<bigint>(0n);
  const [st, setSt] = useState<D.SelfStatus | null>(null);
  const [ob, setOb] = useState<{ id: string; milestone: string; financed: boolean } | null>(null);
  const [limit, setLimit] = useState<bigint | undefined>();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [log, setLog] = useState<Log[]>([]);
  const [dupDone, setDupDone] = useState(false);
  const [tick, setTick] = useState(0);

  // restore the test identity kept in this browser (testnet only); a wallet identity can always be re-derived by signing again
  useEffect(() => {
    const s = load<{ mnemonic: string; source: "wallet" | "random"; wallet?: Hex; log?: Log[]; dup?: boolean }>(STORE);
    if (s) D.identityFromMnemonic(s.mnemonic).then((i) => { setMe({ ...i, source: s.source, wallet: s.wallet }); setLog(s.log ?? []); setDupDone(!!s.dup); });
    findWallets();
  }, []);
  /** EIP-6963 discovery, with window.ethereum as the fallback (wallet extensions sometimes inject late). */
  function findWallets() {
    // QoreX (QoreChain's wallet) announces itself via EIP-6963 with rdns "network.qore.qorex", exposes window.qorex.evm and
    // never sets window.ethereum (found in Maris's BRONT project, github.com/Stella112/bront commit 837e3c9). List it first.
    const QOREX_RDNS = "network.qore.qorex";
    discoverEvmProviders(400).then((ps) => {
      const list = ps
        .map((p) => ({ name: p.info.rdns === QOREX_RDNS ? "QoreX" : p.info.name, provider: p.provider, qorex: p.info.rdns === QOREX_RDNS }))
        .sort((a, b) => Number(b.qorex) - Number(a.qorex));
      const qorexEvm = (window as any).qorex?.evm as Eip1193Provider | undefined;
      if (qorexEvm && !list.some((p) => p.qorex)) list.unshift({ name: "QoreX", provider: qorexEvm, qorex: true });
      const eth = (window as any).ethereum as Eip1193Provider | undefined;
      if (!list.length && eth) list.push({ name: "Browser wallet", provider: eth, qorex: false });
      setProviders(list);
    });
  }

  const ctx: D.Ctx | null = me ? { keys: (r) => (r === D.ME ? Promise.resolve(me.keys) : keysOf(r as Role)), relayer: RELAYER_URL, vault: VAULT_URL, run: `T${me.keys.evm.slice(2, 8).toUpperCase()}` } : null;

  // live state from the chain
  useEffect(() => {
    if (!me) return;
    let live = true;
    const read = async () => {
      const [b, s, l] = await Promise.all([D.qorBalanceUqor(me.keys.cosmos), D.selfStatus(me.keys), D.limitOf(me.keys.evm)]);
      const ids = (await D.obligationsOf(me.keys.evm).catch(() => [] as bigint[])) as bigint[];
      const lastId = ids.length ? String(ids[ids.length - 1]) : null;
      const last = lastId ? await D.getObligation(lastId) : null;
      if (!live) return;
      setBal(b); setSt(s); setLimit(l.limit);
      setOb(last && lastId ? { id: lastId, milestone: last.milestoneName, financed: last.financed } : null);
    };
    read().catch((e) => live && setErr(String(e)));
    const t = setInterval(() => read().catch(() => {}), 8000);
    return () => { live = false; clearInterval(t); };
  }, [me, tick]);

  const remember = useCallback((i: Ident, l: Log[], dup: boolean) => save(STORE, { mnemonic: i.mnemonic, source: i.source, wallet: i.wallet, log: l, dup }), []);
  const push = (entries: Log[]) => setLog((prev) => { const next = [...prev, ...entries]; if (me) remember(me, next, dupDone); return next; });
  const tx = (label: string, t?: D.TxResult): Log => ({ label, hash: t?.txHash, status: t?.status ?? (t?.http ? `http ${t.http}` : undefined), error: t?.decodedError ?? t?.error });

  async function step(name: string, f: () => Promise<void>) {
    setBusy(name); setErr(null);
    try { await f(); } catch (e) { setErr((e as Error).message ?? String(e)); } finally { setBusy(null); setTick((t) => t + 1); }
  }

  const connect = (p: Eip1193Provider) => step("connect", async () => {
    const { walletClient, address } = await getEvmWalletClient({ provider: p, chainId: NET.chainId });
    const sig = (await walletClient.signMessage({ account: address, message: D.WALLET_MESSAGE })) as Hex;
    const i = await D.identityFromWalletSignature(sig);
    const id: Ident = { ...i, source: "wallet", wallet: address };
    setMe(id); setLog([]); setDupDone(false); remember(id, [], false);
  });
  const randomId = () => step("random", async () => {
    const i = await D.randomIdentity();
    const id: Ident = { ...i, source: "random" };
    setMe(id); setLog([]); setDupDone(false); remember(id, [], false);
  });
  const addNetwork = (p: Eip1193Provider) => step("network", async () => {
    await addQoreChainNetwork(p, { endpoints: { evmRpc: NET.evm }, coin: { display: "QOR" } }, { chainId: NET.chainId, blockExplorerUrl: "https://dashboard.qorechain.io/explorer" });
  });
  const forget = () => { save(STORE, null); setMe(null); setLog([]); setOb(null); setSt(null); setDupDone(false); };

  const funded = bal >= D.MIN_UQOR || !!st?.pqc;
  const keysDone = !!st?.pqc && !!st?.kem && !!st?.bound;
  const shipped = !!ob && (ob.milestone === "Shipped" || ob.milestone === "Accepted");
  const financed = !!ob?.financed;
  const accepted = !!ob && ob.milestone === "Accepted";

  return (
    <AppShell here="/try" title="Try with your wallet" subtitle="You are the exporter, with your own post-quantum keys derived in this browser. Test identity."
      footer={<>HARBR · QoreChain Diana testnet · <b>test identity</b> · buyer, carrier and financier are <b>fictional</b> demo parties · hUSD is a <b>simulated</b> test token</>}>
      <div className="narrow">
        <p className="muted">
          The <a href="/dashboard">Story</a> and <a href="/desk">My desk</a> pages let you act as any fictional party. Here you are the <b>exporter</b>, with your own keys.
          Your wallet signs one message; this browser turns that signature into your own ML-DSA-87 and ML-KEM-1024 keys, registers them on
          QoreChain, and uses them to sign every step. <b>Why not the wallet key itself?</b> Browser wallets sign with classical secp256k1 only,
          while HARBR checks ML-DSA-87 signatures on chain, and QoreChain lets an account send EVM transactions only after it registers a
          post-quantum key. So this is a <b>test identity</b>: convenient, but its root is a classical signature.
        </p>
        {err && <div className="error-bar">{err}</div>}

        <div className="card">
          <h3>1 · Your identity</h3>
          {!me ? (
            <>
              {(() => {
                const qx = providers.find((p) => p.qorex);
                return (
                  <div className={`qorex-row${qx ? " found" : ""}`}>
                    <span className="qx-logo" aria-hidden="true">Q</span>
                    <div>
                      <b>QoreX wallet</b>
                      <small>{qx ? "Found in this browser. Recommended: it is QoreChain's own wallet." : "Not found in this browser. Open this page inside the QoreX app's dApp browser, or add the QoreX extension to this browser, then press \u201cLook again\u201d."}</small>
                    </div>
                    {qx
                      ? <button className="primary" disabled={!!busy} onClick={() => connect(qx.provider)}>{busy === "connect" ? "Waiting for QoreX\u2026" : "Connect QoreX"}</button>
                      : <button disabled={!!busy} onClick={findWallets}>Look again</button>}
                  </div>
                );
              })()}
              <div className="actions">
                {providers.filter((p) => !p.qorex).map((p) => (
                  <button key={p.name} className="primary" disabled={!!busy} onClick={() => connect(p.provider)}>{busy === "connect" ? "Waiting for your wallet…" : `Connect ${p.name}`}</button>
                ))}
                <button disabled={!!busy} onClick={randomId}>{providers.length ? "Or: generate a test identity" : "No wallet? Generate a test identity"}</button>
              </div>
              <p className="muted small">The wallet only signs a message: no transaction, no funds move, nothing is sent to a server. A generated identity is kept in this browser only.</p>
            </>
          ) : (
            <table className="docs"><tbody>
              <tr><td>Source</td><td>{me.source === "wallet" ? <>derived from wallet <span className="mono">{short(me.wallet)}</span></> : "generated in this browser"}</td></tr>
              <tr><td>Your qor1 address</td><td className="mono" style={{ wordBreak: "break-all" }}>{me.keys.cosmos}</td></tr>
              <tr><td>Your EVM address</td><td className="mono" style={{ wordBreak: "break-all" }}>{me.keys.evm}</td></tr>
              <tr><td>On chain</td><td>{st ? `ML-DSA-87 ${st.pqc ? "✓" : "—"} · ML-KEM-1024 ${st.kem ? "✓" : "—"} · bound ${st.bound ? "✓" : "—"}` : "…"}</td></tr>
              <tr><td></td><td><button onClick={forget} disabled={!!busy}>Forget this identity</button>{me.source === "wallet" && providers[0] && <> <button onClick={() => addNetwork(providers[0]!.provider)} disabled={!!busy}>Add Diana to my wallet</button></>}</td></tr>
            </tbody></table>
          )}
        </div>

        {me && (
          <div className="card">
            <h3>2 · Fund it with testnet QOR {funded && "✓"}</h3>
            <p>Registering your two keys costs about 0.3 QOR in fees, paid by <b>your</b> account. Claim testnet QOR to your qor1 address:</p>
            <ol className="small">
              <li>Copy <span className="mono" style={{ wordBreak: "break-all" }}>{me.keys.cosmos}</span> <button onClick={() => navigator.clipboard?.writeText(me.keys.cosmos)}>Copy</button></li>
              <li>Open the <a href="https://dashboard.qorechain.io/faucet" target="_blank" rel="noreferrer">QoreChain faucet</a>, sign in, paste it and claim.</li>
            </ol>
            <p className="muted small">Balance: <b>{qor(bal)}</b> (refreshes every few seconds; need {qor(D.MIN_UQOR)}). Your wallet cannot send QOR here directly: on QoreChain an EVM sender needs a registered post-quantum key first.</p>
          </div>
        )}

        {me && ctx && (
          <div className="card">
            <h3>3 · Register and bind your keys {keysDone && "✓"}</h3>
            <p>Two hybrid-signed transactions from your account register your ML-DSA-87 and ML-KEM-1024 keys; then you sign a <code>BindKey</code> intent tying the KEM key to your ML-DSA identity in <code>KeyBinding</code> (relayed, gas paid by the relayer).</p>
            <button className="primary" disabled={!!busy || !funded || keysDone} onClick={() => step("keys", async () => {
              const r = await D.registerSelfKeys(me.keys);
              const entries: Log[] = [];
              if (r.pqcTx) entries.push({ label: "register ML-DSA-87 key (Cosmos)", hash: r.pqcTx, status: "success" });
              if (r.kemTx) entries.push({ label: "register ML-KEM-1024 key (Cosmos)", hash: r.kemTx, status: "success" });
              const s = await D.selfStatus(me.keys);
              if (!s.bound) entries.push(tx("bind KEM key to ML-DSA identity", await D.bindSelf(ctx)));
              push(entries);
            })}>{busy === "keys" ? "Registering… (about 30 s)" : keysDone ? "Done" : "Register and bind my keys"}</button>
          </div>
        )}

        {me && ctx && keysDone && (
          <div className="card">
            <h3>4 · Your $100,000 cocoa invoice {ob && "✓"}</h3>
            <p>Sealed in this browser to the buyer only (ML-KEM-1024), signed by you (ML-DSA-87), registered under your key with its canonical fingerprint.</p>
            <button className="primary" disabled={!!busy || !!ob} onClick={() => step("register", async () => {
              const r = await D.registerOwnInvoice(ctx);
              push([{ label: `sealed invoice → buyer (vault id ${short(r.doc.id)})` }, tx(`register obligation #${r.obligationId ?? "?"}`, r.tx)]);
            })}>{busy === "register" ? "Sealing and registering…" : ob ? `Registered: obligation #${ob.id}` : "Seal and register my invoice"}</button>
          </div>
        )}

        {me && ctx && ob && (
          <div className="card">
            <h3>5 · Shipment, financing, acceptance</h3>
            <div className="meters">
              <div><span>Milestone</span><b>{shipped ? ob.milestone : "Registered (not shipped)"}{ob.financed ? " · financed" : ""}</b></div>
              <div><span>Your borrowing limit</span><b>{usd(limit)}</b></div>
            </div>
            <div className="actions">
              <button disabled={!!busy || shipped} onClick={() => step("ship", async () => push([tx("carrier seals the BL and confirms shipment (demo carrier)", (await D.carrierShips(ctx, ob.id)).tx)]))}>{shipped ? "Shipped ✓" : busy === "ship" ? "…" : "a · Carrier confirms shipment"}</button>
              <button disabled={!!busy || !shipped || financed} onClick={() => step("offer", async () => {
                const o = await D.financierOffers(ctx, ob.id);
                push([tx("Financier A posts a sealed offer to you (80%, 2% fee)", o.post), tx("you open it here and accept it (ML-DSA)", o.accept)]);
              })}>{financed ? "Offer accepted ✓" : busy === "offer" ? "…" : "b · Financier A offers; you accept"}</button>
              <button disabled={!!busy || !financed || accepted} onClick={() => step("accept", async () => push([tx("buyer accepts the goods (demo buyer)", await D.buyerAccepts(ctx, ob.id))]))}>{accepted ? "Accepted ✓" : busy === "accept" ? "…" : "c · Buyer accepts"}</button>
            </div>
            <p className="muted small">Expected: Shipped with the offer accepted → limit $60,000 (60% milestone); after the buyer accepts → $80,000 (80%).</p>
          </div>
        )}

        {me && ctx && ob && (
          <div className="card">
            <h3>6 · Try to finance the same invoice twice {dupDone && "✓"}</h3>
            <p>Register the same invoice again under a new id. HARBR refuses it on chain (<code>DuplicateFingerprint</code>); the transaction is mined as a revert so you can see it on the explorer.</p>
            <button disabled={!!busy || dupDone} onClick={() => step("dup", async () => {
              const { identity } = await D.ownInvoice(ctx);
              const o = await D.getObligation(ob.id);
              push([tx("register the same invoice again", await D.registerAgain(ctx, identity, o.docHash))]);
              setDupDone(true); remember(me, log, true);
            })}>{dupDone ? "Refused on chain ✓" : busy === "dup" ? "…" : "Register it again"}</button>
          </div>
        )}

        {log.length > 0 && (
          <div className="card">
            <h3>Your transactions</h3>
            <table className="docs"><tbody>
              {log.map((l, i) => (
                <tr key={i}>
                  <td>{l.label}</td>
                  <td>{l.hash ? <a className="mono" href={`${NET.explorerTx}${l.hash}`} target="_blank" rel="noreferrer">{short(l.hash)}</a> : ""}</td>
                  <td className={l.status === "reverted" ? "rev" : ""}>{l.status ?? ""}</td>
                  <td className="mono">{l.error ?? ""}</td>
                </tr>
              ))}
            </tbody></table>
          </div>
        )}
      </div>
    </AppShell>
  );
}
