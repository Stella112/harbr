"use client";
// Lender pool page (description 5.6): HARBR's Asset Kit ERC-4626 vault. Live reads; deposit / withdraw / redeem as the
// acting financier. v5: deposit and redeem are ML-DSA-signed intents (depositPQ / redeemPQ) delivered by the relayer,
// so the financier never opens an EVM window (Q-Day drill W1, docs/QDAY_DRILL.md).
import { useEffect, useState } from "react";
import * as D from "@harbr/demo";
import { publicClient, ADDRESSES, ABIS, NET } from "@harbr/chain";
import type { Hex } from "viem";
import { keysOf, ROLE_LABEL, RELAYER_URL, VAULT_URL, type Role } from "../../lib/keys";
import { useActingRole } from "../../lib/role";
import { PageShell } from "../shell";

const read = <T,>(c: keyof typeof ADDRESSES, fn: string, args: unknown[] = []) =>
  publicClient.readContract({ address: ADDRESSES[c], abi: ABIS[c], functionName: fn, args } as never) as Promise<T>;
const short = (h?: string) => (h ? `${h.slice(0, 10)}…${h.slice(-6)}` : "—");
const FINANCIERS: Role[] = ["FIN_A", "FIN_B"];
const ctx: D.Ctx = { keys: (r) => keysOf(r as Role), relayer: RELAYER_URL, vault: VAULT_URL, run: "POOL0" };

export default function PoolPage() {
  const { role, setRole, session, signedIn } = useActingRole("FIN_A");
  const [data, setData] = useState<any>(null);
  const [amount, setAmount] = useState("1000");
  const [busy, setBusy] = useState<string | null>(null);
  const [last, setLast] = useState<{ label: string; txs: { txHash: string; status: string; decodedError?: string }[] } | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let live = true;
    (async () => {
      const keys = await Promise.all((["EXPORTER", "SUPPLIER_B", "BUYER", "FIN_A", "FIN_B"] as Role[]).map(async (r) => [r, await keysOf(r)] as const));
      const k = Object.fromEntries(keys);
      const [state, expE, expS, expB, members, posA, posB] = await Promise.all([
        D.poolState(),
        read<bigint>("HarbrPoolVault", "exposureOfExporter", [k.EXPORTER!.evm]),
        read<bigint>("HarbrPoolVault", "exposureOfExporter", [k.SUPPLIER_B!.evm]),
        read<bigint>("HarbrPoolVault", "exposureOfBuyer", [k.BUYER!.evm]),
        Promise.all([0, 1, 2].map((i) => read<Hex>("PoolCommittee", `member${i}`))),
        D.poolPosition(k.FIN_A!.evm),
        D.poolPosition(k.FIN_B!.evm),
      ]);
      const allowed = await read<boolean>("HarbrPoolVault", "allowedBuyer", [k.BUYER!.evm]);
      if (live) setData({ state, expE, expS, expB, members, posA, posB, allowed, k });
    })().catch((e) => live && setData({ error: String(e) }));
    return () => {
      live = false;
    };
  }, [tick]);

  async function act(label: string, f: () => Promise<{ txs: { txHash: string; status: string; decodedError?: string }[] }>) {
    setBusy(label);
    try {
      const r = await f();
      setLast({ label, txs: r.txs });
    } catch (e) {
      setLast({ label: `${label}: ${(e as Error).message}`, txs: [] });
    } finally {
      setBusy(null);
      setTick((t) => t + 1);
    }
  }
  const units = () => BigInt(Math.round(Number(amount) * 100)) * 10_000n; // dollars → 6-decimal hUSD, whole cents
  const isFin = FINANCIERS.includes(role);
  const can = isFin && signedIn && !busy && Number(amount) > 0;
  const s = data?.state;
  const mine = role === "FIN_A" ? data?.posA : role === "FIN_B" ? data?.posB : null;
  const usd = (v?: bigint) => (v === undefined ? "…" : D.fmtUsd(v));

  return (
    <PageShell here="/pool" title="Financiers pool hUSD in an Asset Kit ERC-4626 vault" role={role} setRole={setRole} session={session}>
      <p className="muted">
        Financiers deposit hUSD and receive pool shares (QoreChain Asset Kit <code>QoreChainRwaVault</code>, ERC-4626; share holders need a registered ML-DSA key).
        The pool funds draws and early payments for offers and programs that name it, within risk limits set by a 2-of-3 ML-DSA committee. Repayments and fees raise the share price.
        Withdrawals are limited to idle cash.
      </p>
      {data?.error && <div className="error-bar">{data.error}</div>}
      <div className="card">
        <h3>Pool · <span className="mono">{short(ADDRESSES.HarbrPoolVault)}</span></h3>
        <div className="meters">
          <div><span>Total assets (TVL)</span><b>{usd(s?.totalAssets)}</b></div>
          <div><span>Idle / lent</span><b>{usd(s?.idle)} / {usd(s?.lent)}</b></div>
          <div><span>Share price</span><b>{s ? (Number(s.sharePrice) / 1e6).toFixed(6) : "…"} hUSD</b></div>
        </div>
      </div>
      <div className="card">
        <h3>Outstanding (pool exposure)</h3>
        <table className="kv"><tbody>
          <tr><td>Exporter (Ghana, fictional)</td><td>{usd(data?.expE)}</td></tr>
          <tr><td>Supplier B (Nigeria, fictional)</td><td>{usd(data?.expS)}</td></tr>
          <tr><td>Buyer (Rotterdam, fictional) {data?.allowed ? "· allowed buyer ✓" : "· not allowed"}</td><td>{usd(data?.expB)}</td></tr>
        </tbody></table>
      </div>
      <div className="card">
        <h3>Risk limits · PoolCommittee (2 of 3 ML-DSA)</h3>
        <table className="kv"><tbody>
          <tr><td>Per exporter</td><td>{usd(s?.limits.maxPerExporter)}</td></tr>
          <tr><td>Per buyer</td><td>{usd(s?.limits.maxPerBuyer)}</td></tr>
          <tr><td>Single pull</td><td>{usd(s?.limits.maxSingle)}</td></tr>
          <tr><td>Committee</td><td className="mono">{data?.members?.map((m: string) => short(m)).join(" · ")} (Auditor, Financier A, Financier B — demo keys)</td></tr>
          <tr><td>Proposals used (risk nonce)</td><td>{s ? String(s.riskNonce) : "…"}</td></tr>
        </tbody></table>
      </div>
      <div className="card">
        <h3>Your position {isFin ? `· ${ROLE_LABEL[role]}` : ""}</h3>
        {!isFin ? <p className="muted">Switch to Financier A or Financier B to deposit or withdraw.</p> : (
          <>
            <div className="meters">
              <div><span>Shares</span><b>{mine ? (Number(mine.shares) / 1e6).toLocaleString("en-US") : "…"}</b></div>
              <div><span>Redeemable now</span><b>{usd(mine?.value)}</b></div>
              <div><span>Idle cash (withdraw cap)</span><b>{usd(s?.idle)}</b></div>
            </div>
            <div className="actions wide">
              <label>Amount (USD) <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" /></label>
              <button disabled={!can} onClick={() => act("Deposit", () => D.poolDepositPQ(ctx, role, units()))}>Deposit</button>
              <button disabled={!can} onClick={() => act("Withdraw", async () => D.poolRedeemPQ(ctx, role, await read<bigint>("HarbrPoolVault", "previewWithdraw", [units()])))}>Withdraw</button>
              <button disabled={!isFin || !signedIn || !!busy || !mine?.shares} onClick={() => act("Redeem all", () => D.poolRedeemPQ(ctx, role, mine.shares))}>Redeem all</button>
            </div>
          </>
        )}
        {busy && <div className="busy">⏳ {busy}… (ML-DSA-87 signature made in this browser, delivered by the relayer)</div>}
        {last && (
          <div className={`result ${last.txs.length && last.txs.every((t) => t.status === "success") ? "ok" : "bad"}`}>
            <b>{last.label}</b>
            {last.txs.map((t, i) => (
              <div key={i}>tx <a className="mono" href={`${NET.explorerTx}${t.txHash}`} target="_blank" rel="noreferrer">{short(t.txHash)}</a> · {t.status}{t.decodedError ? ` · ${t.decodedError}` : ""}</div>
            ))}
          </div>
        )}
      </div>
    </PageShell>
  );
}
