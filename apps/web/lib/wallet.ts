"use client";
// Wallet connection shared by the "Connect wallet" button (every page) and /try. QoreX is QoreChain's own wallet: it
// announces itself via EIP-6963 with rdns "network.qore.qorex" and exposes window.qorex.evm (found in Maris's BRONT
// project, github.com/Stella112/bront commit 837e3c9), so it is listed first. Other EIP-1193 wallets work too.
// Connecting signs one fixed message; this browser derives the visitor's HARBR test identity (ML-DSA-87 + ML-KEM-1024)
// from that signature (packages/demo/src/selfserve.ts, LIMITS.md "/try uses a test identity"). Testnet only.
import { discoverEvmProviders, getEvmWalletClient, type Eip1193Provider } from "@qorechain/evm";
import * as D from "@harbr/demo";
import { NET } from "@harbr/chain";
import type { Hex } from "viem";

export const QOREX_RDNS = "network.qore.qorex";
/** Official QoreX listings, all published by the QoreChain Team / Qore Chain Association (linked from qorechain.io, 2 Dec 2026). */
export const QOREX_LINKS = {
  chrome: "https://chromewebstore.google.com/detail/qorex/cflpnggbnnifibblifgbeobogdpfjpcg", // Chrome, Brave, Edge
  firefox: "https://addons.mozilla.org/firefox/addon/qorex/",
  safari: "https://apps.apple.com/us/app/qorex-wallet/id6794132220", // Safari extension (io.qorechain.qorex.safari)
  ios: "https://apps.apple.com/us/app/qorex/id6791256626", // iPhone app with dApp browser (io.qorechain.qorex)
  android: "https://play.google.com/store/apps/details?id=network.qore.qorex",
};

export type Wallet = { name: string; provider: Eip1193Provider; qorex: boolean };
export type StoredIdentity = { mnemonic: string; source: "wallet" | "random"; wallet?: Hex; log?: unknown[]; dup?: boolean };
export const STORE = "harbr.try.identity"; // test identity only: Diana testnet, no value
export const WALLET_EVENT = "harbr:wallet"; // fired on connect / forget so every button updates

export function loadIdentity(): StoredIdentity | null {
  try {
    const v = localStorage.getItem(STORE);
    return v ? (JSON.parse(v) as StoredIdentity) : null;
  } catch {
    return null;
  }
}
export function saveIdentity(v: StoredIdentity | null) {
  try {
    v === null ? localStorage.removeItem(STORE) : localStorage.setItem(STORE, JSON.stringify(v));
  } catch {
    /* private mode: the identity lives for this page only */
  }
  try { window.dispatchEvent(new Event(WALLET_EVENT)); } catch { /* SSR */ }
}

/** EIP-6963 discovery, QoreX first; window.qorex.evm and window.ethereum as fallbacks (extensions sometimes inject late). */
export async function findWallets(waitMs = 400): Promise<Wallet[]> {
  const ps = await discoverEvmProviders(waitMs);
  const list = ps
    .map((p) => ({ name: p.info.rdns === QOREX_RDNS ? "QoreX" : p.info.name, provider: p.provider, qorex: p.info.rdns === QOREX_RDNS }))
    .sort((a, b) => Number(b.qorex) - Number(a.qorex));
  const qorexEvm = (window as any).qorex?.evm as Eip1193Provider | undefined;
  if (qorexEvm && !list.some((p) => p.qorex)) list.unshift({ name: "QoreX", provider: qorexEvm, qorex: true });
  const eth = (window as any).ethereum as Eip1193Provider | undefined;
  if (!list.length && eth) list.push({ name: "Browser wallet", provider: eth, qorex: false });
  return list;
}

/** Ask the wallet to sign HARBR's fixed message and derive the test identity from it. Nothing leaves this browser. */
export async function connectWallet(p: Eip1193Provider) {
  const { walletClient, address } = await getEvmWalletClient({ provider: p, chainId: NET.chainId });
  const sig = (await walletClient.signMessage({ account: address, message: D.WALLET_MESSAGE })) as Hex;
  const i = await D.identityFromWalletSignature(sig);
  saveIdentity({ mnemonic: i.mnemonic, source: "wallet", wallet: address, log: [], dup: false });
  return { ...i, wallet: address as Hex };
}
