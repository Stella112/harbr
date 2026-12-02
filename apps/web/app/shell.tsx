"use client";
// The app frame shared by every page after the landing: a left sidebar (pages, the party you are acting as, live system
// status) and one top bar (page title, your identity, page tools). On narrow screens the sidebar folds into a top block.
import { useEffect, useState, type ReactNode } from "react";
import { NET } from "@harbr/chain";
import { keysOf, ROLES, ROLE_LABEL, RELAYER_URL, VAULT_URL, type Role } from "../lib/keys";
import type { Session } from "../lib/role";
import { ThemeToggle } from "./theme";
import { ConnectButton } from "./connect";

export const NAV_GROUPS: [string, [string, string][]][] = [
  ["Start here", [["/judges", "Judge in 3 minutes"]]],
  ["Workspace", [["/dashboard", "Overview"], ["/desk", "My desk"], ["/assets", "Trade assets"]]],
  ["Financing", [["/market", "Marketplace"], ["/pool", "Lender pool"], ["/program", "Buyer programs"], ["/profile", "Credit profile"]]],
  ["Risk & compliance", [["/collateral", "Collateral"], ["/disputes", "Disputes"], ["/evidence", "Verify & evidence"]]],
  ["Settlement", [["/settlement", "Payments & repayments"]]],
  ["Explore", [["/industries", "Industries"], ["/lab", "Live test lab"], ["/scenarios", "All scenarios"]]],
  ["Settings", [["/try", "QoreX wallet"], ["/account", "Account"]]],
];
export const NAV: [string, string][] = NAV_GROUPS.flatMap(([, items]) => items);

const ROLE_NOTE: Record<Role, string> = {
  EXPORTER: "sells the cocoa",
  BUYER: "receives and pays",
  CARRIER: "ships the goods",
  FIN_A: "lender",
  FIN_B: "lender",
  AUDITOR: "auditor · committee",
  SUPPLIER_B: "second supplier",
  BUYER_B: "second allowed buyer",
  OUTSIDER: "not a party",
};
const initials = (r: Role) => ({ FIN_A: "FA", FIN_B: "FB", SUPPLIER_B: "SB", BUYER_B: "BB" } as Record<string, string>)[r] ?? r.slice(0, 2);
const short = (h: string, n = 8) => `${h.slice(0, n)}…${h.slice(-6)}`;

/** Kept for pages that only need the page links. */
export function Nav({ here }: { here: string }) {
  return (
    <nav className="side-nav">
      {NAV_GROUPS.map(([group, items]) => (
        <div key={group} className="side-group">
          <div className="side-label">{group}</div>
          {items.map(([href, label]) => (
            <a key={href} href={href} className={href === here ? "on" : ""} aria-current={href === here ? "page" : undefined}><span>{label}</span></a>
          ))}
        </div>
      ))}
    </nav>
  );
}

export function useHealth() {
  const [h, setH] = useState<{ relayer: boolean | null; vault: boolean | null }>({ relayer: null, vault: null });
  useEffect(() => {
    const check = async () => {
      const ping = (u: string) => fetch(`${u}/health`).then((r) => r.ok).catch(() => false);
      setH({ relayer: await ping(RELAYER_URL), vault: await ping(VAULT_URL) });
    };
    check();
    const t = setInterval(check, 15_000);
    return () => clearInterval(t);
  }, []);
  return h;
}

export function SessionBadge({ session }: { session: Session }) {
  if (!session) return <span className="sess">signing in…</span>;
  if ("address" in session)
    return <span className="sess up" title="Sign-In-With-QoreChain: secp256k1 + ML-DSA-87, verified by the server against the key registered on chain">QoreSign ✓</span>;
  return <span className="sess down" title={session.error}>QoreSign refused</span>;
}

export const Anchor = () => (
  <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="4.2" r="2.2" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="M10 6.4V17M5.5 9.5h9M3.5 12.5c.8 3 3.4 4.7 6.5 4.7s5.7-1.7 6.5-4.7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
);

const Dot = ({ on }: { on: boolean | null }) => <i className={`dot ${on === null ? "" : on ? "up" : "down"}`} />;

export function AppShell(p: {
  here: string; title: ReactNode; subtitle?: ReactNode;
  role?: Role; setRole?: (r: Role) => void; roles?: readonly Role[]; session?: Session;
  tools?: ReactNode; notice?: ReactNode; footer?: ReactNode; children: ReactNode;
}) {
  const h = useHealth();
  const [addr, setAddr] = useState<{ cosmos: string; evm: string } | null>(null);
  useEffect(() => {
    if (!p.role) return;
    setAddr(null);
    keysOf(p.role).then((k) => setAddr({ cosmos: k.cosmos, evm: k.evm })).catch(() => setAddr(null));
  }, [p.role]);
  const roles = p.setRole ? (p.roles ?? ROLES) : [];

  return (
    <div className="app">
      <aside className="side">
        <div className="side-top">
          <a className="side-brand" href="/" title="HARBR home">
            <Anchor />
            harbr
          </a>
          <ThemeToggle />
        </div>

        <Nav here={p.here} />

        {roles.length > 0 && (
          <>
            <div className="side-label">Acting as</div>
            <div className="side-roles" role="radiogroup" aria-label="Acting as">
              {roles.map((r) => (
                <button key={r} role="radio" aria-checked={r === p.role} className={r === p.role ? "on" : ""} onClick={() => p.setRole!(r)}>
                  <span className="av">{initials(r)}</span>
                  <span className="rl"><b>{ROLE_LABEL[r]}</b><small>{ROLE_NOTE[r]}</small></span>
                </button>
              ))}
            </div>
          </>
        )}

        <div className="side-status">
          <div><span>Network</span><b>Diana · {NET.chainId}</b></div>
          <div title="If the relayer is down, actions go from the signer's own account (same signed intent)"><span>Relayer</span><b><Dot on={h.relayer} />{h.relayer === null ? "…" : h.relayer ? "up" : "down · own account"}</b></div>
          <div><span>Vault</span><b><Dot on={h.vault} />{h.vault === null ? "…" : h.vault ? "up" : "down"}</b></div>
          <div title="HarbrTestUSD: a deployed testnet token with real on-chain balances and no monetary value. It stands in for fUSD (OPEN_QUESTIONS Q7)."><span>Token</span><b className="sim">hUSD · testnet, no value</b></div>
          <div><span>Keys</span><b>testnet demo</b></div>
        </div>
      </aside>

      <div className="main">
        <header className="bar">
          <div className="bar-title">
            <h1>{p.title}</h1>
            {p.subtitle && <p>{p.subtitle}</p>}
          </div>
          <div className="bar-right">
          {p.here !== "/try" && <ConnectButton />}
          {p.role && (
            <div className="who-chip">
              <span className="av">{initials(p.role)}</span>
              <span className="wc-text">
                <b>{ROLE_LABEL[p.role]}</b>
                <span className="mono">{addr ? `${addr.cosmos.slice(0, 10)}… · ${short(addr.evm)}` : "deriving keys…"}</span>
              </span>
              {p.session !== undefined && <SessionBadge session={p.session} />}
            </div>
          )}
          </div>
        </header>
        {p.tools && <div className="toolbar">{p.tools}</div>}
        {p.notice}
        <main className="content">{p.children}</main>
        <footer className="foot">
          {p.footer ?? <>HARBR · QoreChain Diana testnet · hUSD is a <b>testnet token with no value</b> (stands in for fUSD) · all parties are <b>fictional</b> · testnet demo keys</>}
        </footer>
      </div>
    </div>
  );
}

/** The pool / program / profile pages. */
export function PageShell(p: { here: string; title: string; role: Role; setRole: (r: Role) => void; session: Session; roles?: readonly Role[]; children: ReactNode }) {
  const name = NAV.find(([h]) => h === p.here)?.[1] ?? "HARBR";
  return (
    <AppShell here={p.here} title={name} subtitle={p.title} role={p.role} setRole={p.setRole} roles={p.roles} session={p.session}>
      {p.children}
    </AppShell>
  );
}

/** A two-option segmented control with a label. */
export function Segmented<T extends string>(p: { label: string; value: T; options: [T, string, string][]; onChange: (v: T) => void; title?: string }) {
  return (
    <div className="seg-wrap" title={p.title}>
      <span className="seg-label">{p.label}</span>
      <div className="seg" role="radiogroup" aria-label={p.label}>
        {p.options.map(([v, label, hint]) => (
          <button key={v} role="radio" aria-checked={p.value === v} className={p.value === v ? "on" : ""} title={hint} onClick={() => p.onChange(v)}>{label}</button>
        ))}
      </div>
    </div>
  );
}
