// Sign-In-With-QoreChain (change order 8.2.6, @qorechain/qoresign 0.2.0).
//   GET  /api/siwq            → { nonce, session }   (fresh one-time nonce; current session if any)
//   POST /api/siwq            ← { message, signature } → verifies, sets the session cookie
//   DELETE /api/siwq          → signs out
import { NextResponse, type NextRequest } from "next/server";
import { verifySiwq, parseSiwqMessage, type SiwqSignature } from "@qorechain/qoresign";
import { issueNonce, consumeNonce, registeredPqKey, sessionCookie, readSession, COOKIE, CHAIN_ID } from "../../../lib/siwq-server";

export const dynamic = "force-dynamic";
const noStore = { "cache-control": "no-store" };

export function GET(req: NextRequest) {
  return NextResponse.json({ nonce: issueNonce(), session: readSession(req.cookies.get(COOKIE)?.value) }, { headers: noStore });
}

export async function POST(req: NextRequest) {
  try {
    const { message, signature } = (await req.json()) as { message: string; signature: SiwqSignature };
    const fields = parseSiwqMessage(message);
    if (!consumeNonce(fields.nonce)) return NextResponse.json({ error: "unknown or used nonce" }, { status: 401, headers: noStore });
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "";
    // Requires the ML-DSA-87 part (requirePq defaults to true) and checks it against the key registered on chain.
    const ok = verifySiwq({ message, signature, domain: host, nonce: fields.nonce, chainId: CHAIN_ID, pqPublicKey: await registeredPqKey(fields.address) });
    const res = NextResponse.json({ session: { address: ok.address }, verified: "secp256k1 + ML-DSA-87 (registered on chain)" }, { headers: noStore });
    res.cookies.set(COOKIE, sessionCookie(ok.address), { httpOnly: true, sameSite: "strict", secure: req.nextUrl.protocol === "https:", path: "/" });
    return res;
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 401, headers: noStore });
  }
}

export function DELETE() {
  const res = NextResponse.json({ session: null }, { headers: noStore });
  res.cookies.delete(COOKIE);
  return res;
}
