// Server side of Sign-In-With-QoreChain (change order 8.2.6) using @qorechain/qoresign 0.2.0:
// one-time nonces, verification of the hybrid (secp256k1 + ML-DSA-87) signature against the account's ML-DSA-87 key
// REGISTERED ON CHAIN (REST /qorechain/pqc/v1/account/{qor1}), and an HMAC-signed session cookie.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const REST = process.env.REST_API ?? "https://api-testnet.qore.host";
export const CHAIN_ID = "qorechain-diana";
export const COOKIE = "harbr_siwq";
const SECRET = process.env.HARBR_SESSION_SECRET ?? randomBytes(32).toString("hex"); // per process if unset
// Stateless nonces (serverless-safe, e.g. Vercel): nonce = <issued-at ms, base36><HMAC prefix>. Valid for 10 minutes;
// a best-effort in-memory set stops reuse within one instance. Set HARBR_SESSION_SECRET in production.
const used = new Set<string>();
const NONCE_TTL_MS = 10 * 60_000;
const mac = (v: string) => createHmac("sha256", SECRET).update(`siwq-nonce|${v}`).digest("hex").slice(0, 24);

export function issueNonce(): string {
  const ts = Date.now().toString(36);
  return `${ts}x${mac(ts)}`; // alphanumeric, as SIWQ requires
}

/** One-time within an instance; always bound to this server's secret and a 10-minute window. */
export function consumeNonce(n: string): boolean {
  const m = /^([0-9a-z]+)x([0-9a-f]{24})$/.exec(n);
  if (!m || mac(m[1]!) !== m[2]) return false;
  const age = Date.now() - parseInt(m[1]!, 36);
  if (!(age >= 0 && age <= NONCE_TTL_MS) || used.has(n)) return false;
  used.add(n);
  if (used.size > 10_000) used.clear();
  return true;
}

export async function registeredPqKey(qor1: string): Promise<Uint8Array> {
  const r = await fetch(`${REST}/qorechain/pqc/v1/account/${qor1}`, { cache: "no-store" });
  const j = await r.json();
  if (!j.found || !j.account?.public_key) throw new Error("no ML-DSA-87 key registered on chain for this account");
  if (j.account.possession_proven === false) throw new Error("ML-DSA-87 key possession not proven on chain");
  return Uint8Array.from(Buffer.from(j.account.public_key, "base64"));
}

const sign = (payload: string) => createHmac("sha256", SECRET).update(payload).digest("base64url");

export function sessionCookie(address: string, ttlSeconds = 8 * 3600): string {
  const payload = Buffer.from(JSON.stringify({ address, exp: Date.now() + ttlSeconds * 1000 })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function readSession(cookie: string | undefined): { address: string } | null {
  if (!cookie) return null;
  const [payload, mac] = cookie.split(".");
  if (!payload || !mac) return null;
  const want = Buffer.from(sign(payload));
  const got = Buffer.from(mac);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  const s = JSON.parse(Buffer.from(payload, "base64url").toString());
  return s.exp > Date.now() ? { address: s.address } : null;
}
