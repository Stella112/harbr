// HARBR signed envelope container.
//
// QoreSeal envelopes are not signed ("envelopes are not signed", @qorechain/qoreseal 0.1.0 README), so HARBR
// wraps each one with the sender's ML-DSA-87 signature. Binary layout (big-endian lengths):
//
//   magic "HRBR" (4) | version u8 = 1 | purposeLen u16 | purpose utf8 | sender 20 bytes (EVM address)
//   | pubkeyLen u16 | ML-DSA-87 pubkey (2592) | sigLen u16 | signature (4627) | envLen u32 | QoreSeal envelope
//
// id = sha256(entire container): the vault address and the on-chain docHash (bytes32).
// Signed message (32 bytes):
//   keccak256(abi.encode(keccak256("HARBR-ENVELOPE-v1"), uint256 chainId, address sender, string purpose,
//                        bytes32 sha256(qoresealEnvelope)))
import { encodeAbiParameters, keccak256, sha256, stringToHex, bytesToHex, hexToBytes, getAddress, type Hex } from "viem";
import { DIANA_CHAIN_ID, ML_DSA_87_PUBLIC_KEY_BYTES, ML_DSA_87_SIGNATURE_BYTES } from "@harbr/pq";
import { HarbrSealError } from "./errors.js";

export const CONTAINER_MAGIC = "HRBR";
export const CONTAINER_VERSION = 1;
export const ENVELOPE_DOMAIN: Hex = keccak256(stringToHex("HARBR-ENVELOPE-v1"));
export const MAX_PURPOSE_BYTES = 64;

export interface Container {
  version: number;
  purpose: string;
  sender: Hex;
  dsaPublicKey: Uint8Array;
  signature: Uint8Array;
  /** The QoreSeal envelope bytes (ciphertext only). */
  envelope: Uint8Array;
}

export function envelopeMessage(args: { chainId?: number; sender: Hex; purpose: string; envelope: Uint8Array }): Hex {
  return keccak256(
    encodeAbiParameters(
      [{ type: "bytes32" }, { type: "uint256" }, { type: "address" }, { type: "string" }, { type: "bytes32" }],
      [ENVELOPE_DOMAIN, BigInt(args.chainId ?? DIANA_CHAIN_ID), getAddress(args.sender), args.purpose, sha256(args.envelope)],
    ),
  );
}

export function encodeContainer(c: Container): Uint8Array {
  const purpose = new TextEncoder().encode(c.purpose);
  if (purpose.length === 0 || purpose.length > MAX_PURPOSE_BYTES) throw new HarbrSealError("INVALID_ARGUMENT", "purpose must be 1-64 bytes");
  const sender = hexToBytes(getAddress(c.sender));
  const parts: Uint8Array[] = [];
  const u8 = (n: number) => Uint8Array.of(n);
  const u16 = (n: number) => Uint8Array.of(n >> 8, n & 0xff);
  const u32 = (n: number) => Uint8Array.of(n >>> 24, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff);
  parts.push(new TextEncoder().encode(CONTAINER_MAGIC), u8(c.version), u16(purpose.length), purpose, sender);
  parts.push(u16(c.dsaPublicKey.length), c.dsaPublicKey, u16(c.signature.length), c.signature, u32(c.envelope.length), c.envelope);
  const total = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) (out.set(p, o), (o += p.length));
  return out;
}

/** Strict parse. Throws HarbrSealError NOT_HARBR_CONTAINER / MALFORMED_CONTAINER / UNSUPPORTED_VERSION. */
export function parseContainer(bytes: Uint8Array): Container {
  let o = 0;
  const need = (n: number) => {
    if (o + n > bytes.length) throw new HarbrSealError("MALFORMED_CONTAINER", "truncated container");
  };
  const take = (n: number) => (need(n), bytes.subarray(o, (o += n)));
  const r16 = () => { const b = take(2); return (b[0]! << 8) | b[1]!; };
  const r32 = () => { const b = take(4); return ((b[0]! << 24) >>> 0) + (b[1]! << 16) + (b[2]! << 8) + b[3]!; };

  if (bytes.length < 5 || new TextDecoder().decode(bytes.subarray(0, 4)) !== CONTAINER_MAGIC)
    throw new HarbrSealError("NOT_HARBR_CONTAINER", "missing HRBR magic");
  o = 4;
  const version = take(1)[0]!;
  if (version !== CONTAINER_VERSION) throw new HarbrSealError("UNSUPPORTED_VERSION", `container version ${version}`);
  const pLen = r16();
  if (pLen === 0 || pLen > MAX_PURPOSE_BYTES) throw new HarbrSealError("MALFORMED_CONTAINER", "bad purpose length");
  const purpose = new TextDecoder("utf-8", { fatal: true }).decode(take(pLen));
  const sender = getAddress(bytesToHex(take(20)));
  const pkLen = r16();
  if (pkLen !== ML_DSA_87_PUBLIC_KEY_BYTES) throw new HarbrSealError("MALFORMED_CONTAINER", `pubkey length ${pkLen}`);
  const dsaPublicKey = take(pkLen).slice();
  const sigLen = r16();
  if (sigLen !== ML_DSA_87_SIGNATURE_BYTES) throw new HarbrSealError("MALFORMED_CONTAINER", `signature length ${sigLen}`);
  const signature = take(sigLen).slice();
  const envLen = r32();
  const envelope = take(envLen).slice();
  if (o !== bytes.length) throw new HarbrSealError("MALFORMED_CONTAINER", "trailing bytes");
  return { version, purpose, sender, dsaPublicKey, signature, envelope };
}

/** sha256 of the whole container, 0x-hex: vault id and on-chain docHash. */
export const containerId = (bytes: Uint8Array): Hex => sha256(bytes);
