"use client";
// Live test lab (moved from /dashboard, which is now the Overview). Story player: the cocoa invoice from sealing to repayment, one step at a time. One sentence and one button per
// step; the button switches to the right party, signs in this browser and sends the action. The full 16 scenarios
// are on /scenarios; the role-by-role view is /desk. All three share one run.
import { useEffect, useState } from "react";
import * as D from "@harbr/demo";
import { NET } from "@harbr/chain";
import { ROLE_LABEL, type Role } from "../../lib/keys";
import { useHarbr, useChain, ACTIONS, STORY, actionById, resultOf, type Action } from "../../lib/flow";
import { LocalOnlyGuard } from "../components";
import { AppShell, Segmented } from "../shell";

const INITIALS: Partial<Record<Role, string>> = { FIN_A: "FA", FIN_B: "FB" };
const ini = (r: Role) => INITIALS[r] ?? r.slice(0, 2);
const short = (h?: string) => (h ? `${h.slice(0, 10)}…${h.slice(-6)}` : "");
const txOf = (r?: { tx?: { txHash?: string }; txs?: { txHash: string }[] }) => r?.tx?.txHash ?? r?.txs?.at(-1)?.txHash;

export default function Story() {
  const h = useHarbr("EXPORTER");
  const chain = useChain(h.state, h.tick);
  const [auto, setAuto] = useState(false);
  const s0 = h.state;
  const next0 = s0 ? STORY.map(actionById).find((a) => !a.done(s0)) : undefined;

  // "play all": after each step finishes (state saved, busy cleared), start the next one
  useEffect(() => {
    if (!auto || h.busy || !s0) return;
    if (!next0 || !next0.ready(s0, null) || h.error) { setAuto(false); return; }
    const t = setTimeout(() => { h.act(next0.key, next0.label, next0.who, next0.run).then((ok) => { if (!ok) setAuto(false); }); }, 400);
    return () => clearTimeout(t);
  }, [auto, h.busy, s0, next0?.id, h.error]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!h.state || !h.ctx) return <LocalOnlyGuard><main className="loading">Loading…</main></LocalOnlyGuard>;
  const s = h.state;

  const steps = STORY.map(actionById);
  const next = next0;
  const doneCount = steps.filter((a) => a.done(s)).length;
  const last = [...steps].reverse().find((a) => a.done(s));
  const lastRes = last ? resultOf(s, last) : undefined;

  async function runOne(a: Action) {
    return h.act(a.key, a.label, a.who, a.run);
  }
  const playAll = () => setAuto(true);

  // where the invoice is
  const ob = chain?.ob;
  const stages: [string, boolean][] = [
    ["Sealed", !!s.obligationId],
    ["Shipped", !!ob && ob.milestone >= 2],
    ["Accepted", !!ob && ob.milestone >= 3],
    ["Financed", ACTIONS.find((a) => a.id === "fund")!.done(s)],
    ["Paid", !!s.waterfall],
  ];
  const lim = chain?.lim;
  const limit = lim ? Number(lim.limit) : 0;
  const out = lim ? Number(lim.outstanding) : 0;
  const total = limit + out;
  const blocked = next && !next.ready(s, chain);

  return (
    <LocalOnlyGuard>
      <AppShell
        here="/lab"
        title="Live test lab · the cocoa invoice story"
        subtitle="Watch a $100,000 invoice get sealed, shipped, financed and paid on QoreChain testnet. Press the button; each step signs as the right party in this browser."
        tools={<>
          <span className="muted small">{next ? `Step ${doneCount + 1} of ${steps.length}` : `All ${steps.length} steps done`}</span>
          <div className="progress" style={{ marginLeft: 0 }}><i style={{ width: `${(doneCount / steps.length) * 100}%` }} /></div>
          <Segmented label="Send via" value={h.submit} onChange={h.setSubmit}
            title="Who delivers the signed actions. The contracts check the post-quantum signature, never the sender, so both are equally safe."
            options={[["fallback", "Relayer", "HARBR's relayer; your own account if it is down"], ["direct", "My account", "Skip the relayer; the signer's account pays gas"]]} />
          <button className="ghost" style={{ marginLeft: "auto" }} disabled={!!h.busy} onClick={() => { if (confirm("Start the story again with a new invoice? Past transactions stay on chain.")) h.reset(); }}>Start again</button>
        </>}
        notice={<><div className="lab-links">Also in the lab: <a href="/scenarios">all scenarios</a> · <a href="/try">your own wallet as the exporter</a> · <a href="https://github.com/Stella112/harbr/blob/main/docs/QDAY_DRILL.md" target="_blank" rel="noreferrer">the Q-Day drill</a> · <a href="/evidence">verify in your browser</a></div>{h.error && <div className="error-bar" onClick={() => h.setError(null)}>⚠ {h.error}</div>}</>}
        footer={<>HARBR · QoreChain Diana testnet · all parties are <b>fictional</b> · hUSD is a <b>testnet token with no value</b> · testnet demo keys</>}
      >
        <div className="story">
          {/* the invoice */}
          <section className="story-invoice card">
            <div className="si-head">
              <div>
                <small>Cocoa invoice · INV-2026-{s.run}</small>
                <div className="big-num">$100,000</div>
              </div>
              {ob && <span className={`status s-${ob.statusName}`}>{ob.statusName}</span>}
            </div>
            <ol className="track" aria-label="Where the invoice is">
              {stages.map(([name, on], i) => (
                <li key={name} className={on ? "on" : ""}><i>{on ? "✓" : i + 1}</i><span>{name}</span></li>
              ))}
            </ol>
            <div className="si-limit">
              <div><small>Exporter can still borrow</small><b>{lim ? D.fmtUsd(lim.limit) : "…"}</b></div>
              <div><small>Borrowed</small><b>{lim ? D.fmtUsd(lim.outstanding) : "…"}</b></div>
              {lim && limit === 0 && out === 0 && !ACTIONS.find((a) => a.id === "acceptA")!.done(s) && <div className="si-hint"><small>Borrowing opens once the exporter accepts a lender&apos;s offer (step 7). The milestone then sets how much: 60% when shipped, 80% when accepted.</small></div>}
            </div>
            <div className="bar-meter" aria-hidden="true">
              <i className="used" style={{ width: total ? `${(out / total) * 100}%` : "0%" }} />
              <i className="free" style={{ width: total ? `${(limit / total) * 100}%` : "0%" }} />
            </div>
          </section>

          {/* what just happened */}
          {last && lastRes && (
            <div className={`story-last ${lastRes.ok ? (last.refusal ? "refused" : "ok") : "bad"}`} role="status">
              <b>{lastRes.ok ? (last.refusal ? "Refused, as it should be." : "Done.") : "That did not work."}</b>{" "}
              {lastRes.ok ? last.after : (lastRes.tx?.decodedError ?? lastRes.tx?.error ?? lastRes.note ?? "See the log below.")}
              {txOf(lastRes) && <> <a href={`${NET.explorerTx}${txOf(lastRes)}`} target="_blank" rel="noreferrer">View transaction ↗</a></>}
            </div>
          )}

          {/* the next step */}
          {next ? (
            <section className="story-step card">
              <div className="ss-who">
                <span className="av">{ini(next.who)}</span>
                <span>Step {doneCount + 1} · <b>{ROLE_LABEL[next.who]}</b></span>
                {next.refusal && <em className="ss-tag">should be refused</em>}
              </div>
              <p className="ss-says">{next.says}</p>
              {blocked ? (
                <p className="muted">This step can&apos;t run on this invoice any more (other pages changed it). Press <b>Start again</b> for a fresh invoice.</p>
              ) : (
                <div className="ss-actions">
                  <button className="ss-go" disabled={!!h.busy} onClick={() => runOne(next)}>
                    {h.busy ? h.busy : next.verb}
                  </button>
                  {!h.busy && !auto && doneCount < steps.length - 1 && <button className="link" onClick={playAll}>or play all remaining steps</button>}
                  {auto && <button className="link" onClick={() => setAuto(false)}>stop after this step</button>}
                </div>
              )}
              {h.busy && <p className="muted small" style={{ margin: "10px 0 0" }}>Signing as {ROLE_LABEL[next.who]} in this browser and sending to QoreChain Diana{auto ? " · playing all steps" : ""}…</p>}
            </section>
          ) : (
            <section className="story-step card done">
              <p className="ss-says">The story is complete. The lender was repaid first, the exporter received the rest, and every refusal is on chain.</p>
              {s.waterfall && <div className="pairs" style={{ marginBottom: 18 }}>
                <span>Lender repaid first</span><b>{D.fmtUsd(BigInt(s.waterfall.toFinancier))}</b>
                <span>Exporter received</span><b>{D.fmtUsd(BigInt(s.waterfall.toExporter))}</b>
              </div>}
              <div className="ss-actions">
                <a className="ss-go" href="/desk">Explore as each party</a>
                <a className="ghost" href="/scenarios">All 16 scenarios</a>
                <a className="ghost" href="/evidence">Evidence</a>
              </div>
            </section>
          )}

          {/* the log */}
          {doneCount > 0 && (
            <section className="story-log">
              <h3>What has happened</h3>
              <ol>
                {[...steps].filter((a) => a.done(s)).reverse().map((a) => {
                  const r = resultOf(s, a);
                  const hash = txOf(r);
                  return (
                    <li key={a.id} className={a.refusal ? "refused" : "ok"}>
                      <span className="av">{ini(a.who)}</span>
                      <span className="sl-text"><b>{a.verb}</b><small>{ROLE_LABEL[a.who]} · {a.refusal ? "refused on chain" : "done"}{r?.at ? ` · ${r.at}` : ""}</small></span>
                      {hash && <a className="mono" href={`${NET.explorerTx}${hash}`} target="_blank" rel="noreferrer">{short(hash)}</a>}
                    </li>
                  );
                })}
              </ol>
            </section>
          )}
        </div>
      </AppShell>
    </LocalOnlyGuard>
  );
}
