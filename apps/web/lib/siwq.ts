"use client";
// Client side of Sign-In-With-QoreChain (change order 8.2.6): build the SIWQ message, sign it IN THE BROWSER with the
// role's secp256k1 key and ML-DSA-87 key (@qorechain/qoresign 0.2.0), and let the server verify it against the
// ML-DSA-87 key registered on chain.
import { createSiwqMessage, signSiwq, classicalKeyFromPrivate } from "@qorechain/qoresign";
import { hexToBytes } from "viem";
import { keysOf, type Role } from "./keys";

export async function currentSession(): Promise<{ address: string } | null> {
  return (await (await fetch("/api/siwq", { cache: "no-store" })).json()).session;
}

export async function signIn(role: Role): Promise<{ address: string }> {
  const k = await keysOf(role);
  const { nonce } = await (await fetch("/api/siwq", { cache: "no-store" })).json();
  const message = createSiwqMessage({
    domain: location.host,
    scheme: location.protocol.replace(":", ""),
    address: k.cosmos,
    statement: "Sign in to HARBR (QoreChain Diana testnet demo).",
    uri: location.origin,
    version: "1",
    chainId: "qorechain-diana",
    nonce,
    issuedAt: new Date().toISOString(),
  });
  const signature = signSiwq({
    message,
    classicalKey: classicalKeyFromPrivate(hexToBytes(k.evmPrivateKey as `0x${string}`), "eth_secp256k1"),
    pqKey: { secretKey: k.dsa.secretKey },
  });
  const r = await fetch("/api/siwq", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message, signature }) });
  const j = await r.json();
  if (!r.ok) throw new Error(`QoreSign sign-in refused: ${j.error}`);
  return j.session;
}
