// QoreSign MESSAGE PROOF (description §6 "login and message proofs"; @qorechain/qoresign 0.2.0 verifyMessage).
//   POST /api/proof ← { signer: qor1…, data: string, signature: MessageSignature }
// Verifies the hybrid signature (secp256k1 ADR-36 + ML-DSA-87) and requires the ML-DSA-87 part to match the key
// REGISTERED ON CHAIN for `signer`. Example: an exporter proves it controls the account whose credit record it shares.
import { NextResponse, type NextRequest } from "next/server";
import { verifyMessage, type MessageSignature } from "@qorechain/qoresign";
import { registeredPqKey, CHAIN_ID } from "../../../lib/siwq-server";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const { signer, data, signature } = (await req.json()) as { signer: string; data: string; signature: MessageSignature };
    if (typeof data !== "string" || data.length > 4000) throw new Error("data: a string up to 4,000 characters");
    verifyMessage({ chainId: CHAIN_ID, signer, data, signature, pqPublicKey: await registeredPqKey(signer) });
    return NextResponse.json({ verified: true, signer, checks: "secp256k1 (ADR-36) + ML-DSA-87 against the key registered on chain" }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    return NextResponse.json({ verified: false, error: (e as Error).message }, { status: 400, headers: { "cache-control": "no-store" } });
  }
}
