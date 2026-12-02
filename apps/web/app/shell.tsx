"use client";
import type { ReactNode } from "react";
import { NET } from "@harbr/chain";
import { ROLES, ROLE_LABEL, type Role } from "../lib/keys";
import type { Session } from "../lib/role";

export const NAV: [string, string][] = [
  ["/dashboard", "Demo"],
  ["/pool", "Pool"],
  ["/program", "Buyer program"],
  ["/profile", "Profile"],
  ["/evidence", "Evidence"],
  ["/try", "Try with your wallet (test)"],
];

export function Nav({ here }: { here: string }) {
  return (
    <nav className="pages">
      {NAV.map(([href, label]) => (
        <a key={href} href={href} className={href === here ? "on" : ""}>{label}</a>
      ))}
    </nav>
  );
}

export function SessionBadge({ session }: { session: Session }) {
  if (!session) return <span className="badge">QoreSign: signing in…</span>;
  if ("address" in session)
    return <span className="badge up" title="Sign-In-With-QoreChain: secp256k1 + ML-DSA-87, verified by the server against the key registered on chain">✓ QoreSign session</span>;
  return <span className="badge down" title={session.error}>QoreSign refused</span>;
}

/** Header for the pool / program / profile pages: brand, page nav, role switcher, QoreSign status. */
export function PageShell(p: { here: string; title: string; role: Role; setRole: (r: Role) => void; session: Session; roles?: readonly Role[]; children: ReactNode }) {
  return (
    <>
      <header className="top">
        <div className="brand">
          <a className="logo" href="/">⚓ HARBR</a>
          <span className="tag">{p.title}</span>
        </div>
        <div className="badges">
          <span className="badge net">Diana testnet · chain {NET.chainId}</span>
          <span className="badge sim">hUSD · simulated test token</span>
          <SessionBadge session={p.session} />
        </div>
        <Nav here={p.here} />
        <nav className="roles">
          {(p.roles ?? ROLES).map((r) => (
            <button key={r} className={r === p.role ? "on" : ""} onClick={() => p.setRole(r)}>{ROLE_LABEL[r]}</button>
          ))}
        </nav>
      </header>
      <main className="page">{p.children}</main>
      <footer className="foot">HARBR · QoreChain Diana testnet · hUSD is a <b>simulated</b> test token · all parties are <b>fictional</b> · testnet demo keys</footer>
    </>
  );
}
