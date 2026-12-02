"use client";
// My desk: pick who you are, see only what that party sees and does. A to-do list (actions that party can take now),
// what it is waiting for, what it has done, and the sealed documents it can try to open in this browser.
// Shares one run with the story (/dashboard) and the 16 scenarios (/scenarios).
import * as D from "@harbr/demo";
import { NET } from "@harbr/chain";
import { ROLE_LABEL, type Role } from "../../lib/keys";
import { useHarbr, useChain, ACTIONS, resultOf, type Action } from "../../lib/flow";
import { Confidential, LocalOnlyGuard } from "../components";
import { AppShell } from "../shell";

const PEOPLE: [Role, string, string][] = [
  ["EXPORTER", "EX", "Sells the cocoa and borrows against the invoice."],
  ["BUYER", "BU", "Receives the cocoa, accepts the invoice and pays it."],
  ["CARRIER", "CA", "Ships the cocoa and signs the bill of lading."],
  ["FIN_A", "FA", "A lender who bids to finance the invoice."],
  ["FIN_B", "FB", "A second, competing lender."],
  ["AUDITOR", "AU", "Checks totals; sees full documents only on a logged request."],
  ["OUTSIDER", "OU", "Not a party. Shows that sealed documents stay closed."],
];
const short = (h?: string) => (h ? `${h.slice(0, 10)}…${h.slice(-6)}` : "");
const txOf = (r?: { tx?: { txHash?: string }; txs?: { txHash: string }[] }) => r?.tx?.txHash ?? r?.txs?.at(-1)?.txHash;

export default function Desk() {
  const h = useHarbr("EXPORTER");
  const chain = useChain(h.state, h.tick);
  if (!h.state || !h.ctx) return <LocalOnlyGuard><main className="loading">Loading…</main></LocalOnlyGuard>;
  const s = h.state;
  const me = h.role;
  const mine = ACTIONS.filter((a) => a.who === me);
  const todo = mine.filter((a) => !a.done(s) && a.ready(s, chain));
  const waiting = mine.filter((a) => !a.done(s) && !a.ready(s, chain));
  const done = mine.filter((a) => a.done(s));
  const ob = chain?.ob;
  const lim = chain?.lim;

  const run = (a: Action) => h.act(a.key, a.label, a.who, a.run);

  return (
    <LocalOnlyGuard>
      <AppShell
        here="/desk"
        title="My desk"
        subtitle="Choose who you are. You see only that party's jobs and the documents it can open."
        role={me}
        session={h.session}
        notice={h.error && <div className="error-bar" onClick={() => h.setError(null)}>⚠ {h.error}</div>}
        footer={<>HARBR · QoreChain Diana testnet · all parties are <b>fictional</b> · hUSD is a <b>simulated</b> test token · testnet demo keys</>}
      >
        <div className="desk">
          <section>
            <h3 className="desk-h">I am…</h3>
            <div className="people" role="radiogroup" aria-label="I am">
              {PEOPLE.map(([r, ini, note]) => (
                <button key={r} role="radio" aria-checked={r === me} className={r === me ? "on" : ""} disabled={!!h.busy} onClick={() => h.setRole(r)}>
                  <span className="av">{ini}</span>
                  <span><b>{ROLE_LABEL[r]}</b><small>{note}</small></span>
                </button>
              ))}
            </div>
          </section>

          <div className="desk-grid">
            <div className="desk-main">
              <section className="card">
                <h3 className="desk-h">To do</h3>
                {todo.length === 0 && <p className="muted">Nothing for {ROLE_LABEL[me]} to do right now.{waiting.length ? " See what it is waiting for below." : ""}</p>}
                {todo.map((a) => (
                  <div key={a.id} className="todo">
                    <div>
                      <b>{a.verb}</b>
                      {a.refusal && <em className="ss-tag">should be refused</em>}
                      <p>{a.says}</p>
                    </div>
                    <button className="ss-go small" disabled={!!h.busy} onClick={() => run(a)}>{h.busy ?? "Do it"}</button>
                  </div>
                ))}
                {waiting.length > 0 && (
                  <>
                    <h4 className="desk-sub">Waiting for others</h4>
                    <ul className="plain-list muted">
                      {waiting.map((a) => <li key={a.id}>{a.verb}</li>)}
                    </ul>
                  </>
                )}
                {done.length > 0 && (
                  <>
                    <h4 className="desk-sub">Done</h4>
                    <ul className="done-list">
                      {done.map((a) => {
                        const r = resultOf(s, a);
                        const hash = txOf(r);
                        return (
                          <li key={a.id}>
                            <span className={a.refusal ? "refused" : "ok"}>{a.refusal ? "refused" : "✓"}</span>
                            <span>{a.verb}<small>{a.after}</small></span>
                            {hash && <a className="mono" href={`${NET.explorerTx}${hash}`} target="_blank" rel="noreferrer">{short(hash)}</a>}
                          </li>
                        );
                      })}
                    </ul>
                  </>
                )}
                {mine.length === 0 && <p className="muted small">This party takes no action in the cocoa story. Try opening the documents on the right.</p>}
              </section>
            </div>

            <aside className="desk-side">
              <section className="card">
                <h3 className="desk-h">The invoice</h3>
                <div className="pairs">
                  <span>Invoice</span><b>Cocoa · $100,000</b>
                  <span>Status</span><b>{ob ? ob.statusName : s.obligationId ? "…" : "not registered yet"}</b>
                  <span>Exporter can borrow</span><b>{lim ? D.fmtUsd(lim.limit) : "…"}</b>
                  <span>Borrowed</span><b>{lim ? D.fmtUsd(lim.outstanding) : "…"}</b>
                </div>
              </section>
              <section className="card">
                <h3 className="desk-h">Documents {ROLE_LABEL[me]} can try to open</h3>
                <p className="muted small">Opening happens in this browser with {ROLE_LABEL[me]}&apos;s key. Parties not on a document&apos;s list cannot open it.</p>
                <Confidential state={s} role={me} ctx={h.ctx} plain />
              </section>
            </aside>
          </div>
        </div>
      </AppShell>
    </LocalOnlyGuard>
  );
}
