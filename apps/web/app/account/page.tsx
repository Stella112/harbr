"use client";
// Account: who you are acting as (QoreSign session), your own test identity from a wallet, and the network.
import { useEffect, useState } from "react";
import { NET, ADDRESSES } from "@harbr/chain";
import { roleKeys } from "@harbr/pq";
import { useActingRole } from "../../lib/role";
import { ROLES, ROLE_LABEL, RELAYER_URL, VAULT_URL, type Role } from "../../lib/keys";
import { loadIdentity, saveIdentity, WALLET_EVENT } from "../../lib/wallet";
import { AppShell, SessionBadge } from "../shell";
import { ConnectButton } from "../connect";
import { ThemeToggle } from "../theme";

export default function Account() {
  const { role, setRole, session } = useActingRole("EXPORTER");
  const [me, setMe] = useState<{ wallet?: string; cosmos: string; evm: string; source: string } | null>(null);
  useEffect(() => {
    const read = () => {
      const s = loadIdentity();
      if (!s) return setMe(null);
      roleKeys(s.mnemonic).then((k) => setMe({ wallet: s.wallet, cosmos: k.cosmos, evm: k.evm, source: s.source })).catch(() => setMe(null));
    };
    read();
    window.addEventListener(WALLET_EVENT, read);
    return () => window.removeEventListener(WALLET_EVENT, read);
  }, []);

  return (
    <AppShell here="/account" title="Account" subtitle="Your wallet, the demo party you act as, and where this app connects." role={role} setRole={setRole} roles={ROLES.filter((r) => r !== "OUTSIDER") as Role[]} session={session}>
      <div className="card">
        <h3>Your own identity</h3>
        {me ? (
          <table className="kv"><tbody>
            <tr><td>Source</td><td>{me.source === "wallet" ? `derived in this browser from wallet ${me.wallet}` : "generated in this browser"}</td></tr>
            <tr><td>qor1 address</td><td className="mono" style={{ wordBreak: "break-all" }}>{me.cosmos}</td></tr>
            <tr><td>EVM address</td><td className="mono" style={{ wordBreak: "break-all" }}>{me.evm}</td></tr>
            <tr><td></td><td><a href="/try">Open your exporter flow →</a> · <button className="cw-link" onClick={() => saveIdentity(null)}>Forget this identity</button></td></tr>
          </tbody></table>
        ) : (
          <><p className="muted">No wallet connected. Connect QoreX (or another browser wallet) to act as your own exporter.</p><ConnectButton /></>
        )}
      </div>
      <div className="card">
        <h3>Acting as a demo party</h3>
        <table className="kv"><tbody>
          <tr><td>Party</td><td>{ROLE_LABEL[role]} (fictional, testnet demo key)</td></tr>
          <tr><td>Sign-In-With-QoreChain</td><td><SessionBadge session={session} /> secp256k1 + ML-DSA-87, checked by the server against the key on chain</td></tr>
          <tr><td></td><td className="muted small">Switch party in the sidebar.</td></tr>
        </tbody></table>
      </div>
      <div className="card">
        <h3>Network & services</h3>
        <table className="kv"><tbody>
          <tr><td>Chain</td><td>QoreChain Diana testnet · EVM {NET.chainId} · {NET.cosmosChainId}</td></tr>
          <tr><td>Relayer</td><td className="mono" style={{ wordBreak: "break-all" }}>{RELAYER_URL}</td></tr>
          <tr><td>Vault (ciphertext only)</td><td className="mono" style={{ wordBreak: "break-all" }}>{VAULT_URL}</td></tr>
          <tr><td>Obligation registry</td><td className="mono" style={{ wordBreak: "break-all" }}>{ADDRESSES.ObligationRegistry}</td></tr>
          <tr><td>Theme</td><td><ThemeToggle /></td></tr>
        </tbody></table>
      </div>
    </AppShell>
  );
}
