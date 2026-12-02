"use client";
// "Connect wallet" on every page: a button that opens one dialog. QoreX first (connect if found, otherwise install
// links), other browser wallets, and "Browse without a wallet" (the fictional demo parties). Connecting derives the
// visitor's HARBR test identity in this browser and opens /try, where they act as their own exporter.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { roleKeys } from "@harbr/pq";
import { findWallets, connectWallet, loadIdentity, QOREX_LINKS, WALLET_EVENT, type Wallet } from "../lib/wallet";
import { Anchor } from "./shell";

const short = (h: string) => `${h.slice(0, 6)}…${h.slice(-4)}`;

export function ConnectButton({ compact = false }: { compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const [who, setWho] = useState<{ wallet?: string; evm?: string } | null>(null);

  useEffect(() => {
    const read = () => {
      const s = loadIdentity();
      if (!s) return setWho(null);
      setWho({ wallet: s.wallet });
      roleKeys(s.mnemonic).then((k) => setWho({ wallet: s.wallet, evm: k.evm })).catch(() => {});
    };
    read();
    window.addEventListener(WALLET_EVENT, read);
    window.addEventListener("storage", read);
    return () => { window.removeEventListener(WALLET_EVENT, read); window.removeEventListener("storage", read); };
  }, []);

  return (
    <>
      {who ? (
        <a className={`cw-btn on${compact ? " compact" : ""}`} href="/try" title="Your HARBR test identity (derived in this browser from your wallet's signature)">
          <i className="cw-dot" />
          {who.wallet ? short(who.wallet) : "Test identity"}
        </a>
      ) : (
        <button className={`cw-btn${compact ? " compact" : ""}`} onClick={() => setOpen(true)}>Connect wallet</button>
      )}
      {open && <ConnectModal onClose={() => setOpen(false)} />}
    </>
  );
}

export function ConnectModal({ onClose }: { onClose: () => void }) {
  const [wallets, setWallets] = useState<Wallet[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const look = () => { setWallets(null); findWallets().then(setWallets).catch(() => setWallets([])); };
  useEffect(() => {
    look();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    box.current?.focus();
    return () => window.removeEventListener("keydown", esc);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function go(w: Wallet) {
    setErr(null);
    setBusy(w.name);
    try {
      await connectWallet(w.provider);
      window.location.href = "/try";
    } catch (e) {
      setErr((e as Error).message.split("\n")[0] ?? String(e));
      setBusy(null);
    }
  }

  const qx = wallets?.find((w) => w.qorex);
  const others = wallets?.filter((w) => !w.qorex) ?? [];

  // portal to <body>: the dialog must not inherit the styles of wherever the button sits (e.g. the landing nav)
  return createPortal(
    <div className="cw-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="cw-modal" role="dialog" aria-modal="true" aria-labelledby="cw-title" tabIndex={-1} ref={box}>
        <button className="cw-x" onClick={onClose} aria-label="Close">×</button>
        <div className="cw-logo"><Anchor /></div>
        <h2 id="cw-title">Connect to <em>harbr</em></h2>
        <p className="cw-lead">
          Act as your own exporter on the cocoa demo. QoreX is QoreChain&apos;s own wallet. HARBR asks it to sign one fixed message and
          builds your post-quantum test keys from it in this browser: no seed phrase, no sign-up, nothing sent to us.
        </p>

        {wallets === null ? (
          <div className="cw-wide cw-ghost">Looking for wallets…</div>
        ) : qx ? (
          <button className="cw-wide cw-main" disabled={!!busy} onClick={() => go(qx)}>
            <QorexMark /> {busy === qx.name ? "Waiting for QoreX…" : "Connect QoreX"}
          </button>
        ) : (
          <>
            <a className="cw-wide cw-main" href={QOREX_LINKS.chrome} target="_blank" rel="noreferrer"><QorexMark /> Install QoreX</a>
            <p className="cw-small">
              For <a href={QOREX_LINKS.chrome} target="_blank" rel="noreferrer">Chrome, Brave, Edge</a> ·{" "}
              <a href={QOREX_LINKS.firefox} target="_blank" rel="noreferrer">Firefox</a> ·{" "}
              <a href={QOREX_LINKS.safari} target="_blank" rel="noreferrer">Safari</a>. On a phone, open this page in the QoreX app (
              <a href={QOREX_LINKS.ios} target="_blank" rel="noreferrer">iPhone</a> ·{" "}
              <a href={QOREX_LINKS.android} target="_blank" rel="noreferrer">Android</a>). Then{" "}
              <button className="cw-link" onClick={look}>look again</button>.
            </p>
          </>
        )}

        {others.length > 0 && (
          <div className="cw-others">
            {others.map((w) => (
              <button key={w.name} className="cw-wide" disabled={!!busy} onClick={() => go(w)}>
                {busy === w.name ? `Waiting for ${w.name}…` : `Connect ${w.name}`}
              </button>
            ))}
          </div>
        )}
        {err && <div className="cw-err">{err}</div>}

        <div className="cw-or"><span>or</span></div>
        <a className="cw-wide" href="/dashboard">Browse without a wallet</a>
        <p className="cw-small">The story, the scenarios and the evidence run as fictional demo parties with testnet demo keys. No wallet needed.</p>

        <details className="cw-why">
          <summary>Why QoreX first?</summary>
          <p>
            QoreChain accounts carry a post-quantum ML-DSA-87 key next to the usual one, and QoreX is the wallet built for that.
            Any other browser wallet also works here, because HARBR derives your test keys from the wallet&apos;s signature.
            That root is a classical signature, so treat it as a test identity, not a quantum-safe key ceremony (LIMITS.md).
          </p>
        </details>
        <p className="cw-foot">QoreChain Diana testnet · hUSD is a testnet token with no value · your keys stay in this browser</p>
      </div>
    </div>,
    document.body,
  );
}

const QorexMark = () => (
  <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><circle cx="10" cy="10" r="6.5" fill="none" stroke="currentColor" strokeWidth="2.6" /></svg>
);

/** The same dialog from a text link (landing hero). */
export function ConnectLink() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="cw-link" onClick={() => setOpen(true)}>connect your wallet</button>
      {open && <ConnectModal onClose={() => setOpen(false)} />}
    </>
  );
}
