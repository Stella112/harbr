// ML-DSA-87 signing of 32-byte intent digests with @qorechain/pqc 0.2.3 (spike S1: 4,627-byte signatures,
// deterministic by default; verified on-chain by the pqcVerify precompile in spike S2).
import { mldsa87 } from "@qorechain/pqc";
import { hexToBytes, bytesToHex, type Hex } from "viem";

export const ML_DSA_87_PUBLIC_KEY_BYTES = 2592;
export const ML_DSA_87_SIGNATURE_BYTES = 4627;

export interface DsaKeyPair {
  publicKey: Uint8Array;
  secretKey: Uint8Array;
}

const asBytes = (d: Hex | Uint8Array) => (typeof d === "string" ? hexToBytes(d) : d);

export function signDigest(secretKey: Uint8Array, digest: Hex | Uint8Array): Hex {
  const d = asBytes(digest);
  if (d.length !== 32) throw new Error("digest must be 32 bytes");
  return bytesToHex(mldsa87.sign(secretKey, d));
}

/** Never throws: malformed input returns false (like @qorechain/pqc verify). */
export function verifyDigest(publicKey: Hex | Uint8Array, digest: Hex | Uint8Array, signature: Hex | Uint8Array): boolean {
  try {
    return mldsa87.verify(asBytes(publicKey), asBytes(digest), asBytes(signature));
  } catch {
    return false;
  }
}

export function dsaKeygen(seed?: Uint8Array): DsaKeyPair {
  return mldsa87.keygen(seed);
}
