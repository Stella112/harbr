// sealDoc / openDoc / signEnvelope / verifyEnvelope (names from prompt §4 packages/seal).
// Everything here runs in the client (browser or CLI); only the resulting container leaves it.
// QoreSeal API source: @qorechain/qoreseal 0.1.0 dist/*.d.ts (spike S5, Node + browser + by address).
import {
  seal, open, parseEnvelope, isQoreSealError, parseBatchHeader, openBatch, type SealKeyPair, type SealRecipient, type SealMode, type EpochKeySource,
} from "@qorechain/qoreseal";
import { sealToAddresses } from "@qorechain/qoreseal/network";
import type { RecipientCard } from "@qorechain/qoreseal";
import { bytesToHex, hexToBytes, type Hex } from "viem";
import { signDigest, verifyDigest, type DsaKeyPair } from "@harbr/pq";
import { encodeContainer, parseContainer, envelopeMessage, containerId, type Container } from "./container.js";
import { HarbrSealError } from "./errors.js";

/** QoreSeal chain id for KDF binding (prompt §5: testnet Diana). */
export const SEAL_CHAIN_ID = "qorechain-diana";
export const DEFAULT_REST = "https://api-testnet.qore.host";

export type Recipient = { address: string; card?: RecipientCard } | { keys: SealRecipient; label?: string };

export interface SealDocArgs {
  plaintext: Uint8Array;
  recipients: Recipient[];
  /** Application purpose, e.g. "harbr/invoice", "harbr/bl", "harbr/offer". Bound into the KDF and the signature. */
  purpose: string;
  sender: { evm: Hex; dsa: DsaKeyPair };
  /** REST endpoint for on-chain key lookup (recipients given by address). */
  rest?: string;
  /** Force a mode. Default: "hybrid" when every recipient has X25519 (card or raw key), else "mlkem". */
  mode?: SealMode;
  fetch?: typeof fetch;
}

export interface SealedDoc {
  container: Uint8Array;
  /** sha256(container), 0x-hex: vault id and on-chain docHash. */
  id: Hex;
  mode: SealMode;
  recipients: number;
  envelopeBytes: number;
  containerBytes: number;
}

const hasX25519 = (r: Recipient) => ("keys" in r ? !!r.keys.x25519PublicKey : !!r.card);

export async function sealDoc(a: SealDocArgs): Promise<SealedDoc> {
  if (a.recipients.length === 0) throw new HarbrSealError("INVALID_ARGUMENT", "no recipients");
  const mode: SealMode = a.mode ?? (a.recipients.every(hasX25519) ? "hybrid" : "mlkem");
  const byAddr = a.recipients.filter((r): r is { address: string; card?: RecipientCard } => "address" in r);
  const byKey = a.recipients.filter((r): r is { keys: SealRecipient } => "keys" in r);
  if (byAddr.length && byKey.length) throw new HarbrSealError("INVALID_ARGUMENT", "mix of address and raw-key recipients");

  let envelope: Uint8Array;
  try {
    envelope = byAddr.length
      ? await sealToAddresses({
          rest: a.rest ?? DEFAULT_REST,
          chainId: SEAL_CHAIN_ID,
          purpose: a.purpose,
          plaintext: a.plaintext,
          mode,
          recipients: byAddr.map((r) => ({ address: r.address, card: mode === "hybrid" ? r.card : undefined })),
          ...(a.fetch ? { fetch: a.fetch as never } : {}),
        })
      : seal({ chainId: SEAL_CHAIN_ID, purpose: a.purpose, plaintext: a.plaintext, mode, recipients: byKey.map((r) => r.keys) });
  } catch (e) {
    if (isQoreSealError(e)) throw new HarbrSealError("INVALID_ARGUMENT", e.message, e.code);
    throw e;
  }
  const container = signEnvelope(envelope, { purpose: a.purpose, sender: a.sender.evm, dsa: a.sender.dsa });
  return { container, id: containerId(container), mode, recipients: a.recipients.length, envelopeBytes: envelope.length, containerBytes: container.length };
}

/** Wrap a QoreSeal envelope in a HARBR container signed with the sender's ML-DSA-87 key. */
export function signEnvelope(envelope: Uint8Array, a: { purpose: string; sender: Hex; dsa: DsaKeyPair }): Uint8Array {
  try {
    if (a.purpose === EPOCH_BATCH_PURPOSE) parseBatchHeader(envelope);
    else parseEnvelope(envelope);
  } catch {
    throw new HarbrSealError("NOT_QORESEAL_ENVELOPE", "refusing to sign bytes that are not a QoreSeal envelope or epoch batch");
  }
  const msg = envelopeMessage({ sender: a.sender, purpose: a.purpose, envelope });
  const sig = signDigest(a.dsa.secretKey, msg);
  return encodeContainer({
    version: 1, purpose: a.purpose, sender: a.sender, dsaPublicKey: a.dsa.publicKey,
    signature: hexToBytes(sig), envelope,
  });
}

export interface VerifyOptions {
  expectedSender?: Hex;
  expectedPurpose?: string;
  /** Returns the ML-DSA-87 key registered on chain for an EVM address (undefined when none). */
  registeredKey?: (sender: Hex) => Promise<Uint8Array | undefined>;
}

export interface VerifiedContainer extends Container {
  id: Hex;
  mode: SealMode | "epoch-batch";
  recipients: number;
}

/** v3 (description 5.9, auditor rotating group keys): a signed HRBR container whose payload is a QoreSeal batch blob
 *  encrypted under a group epoch key (sealBatch), not a per-recipient envelope. */
export const EPOCH_BATCH_PURPOSE = "harbr/epoch-batch";

/** Sign a QoreSeal epoch batch blob into an HRBR container (the vault stores it like any envelope). */
export function signEpochBatch(blob: Uint8Array, a: { sender: Hex; dsa: DsaKeyPair }): Uint8Array {
  return signEnvelope(blob, { purpose: EPOCH_BATCH_PURPOSE, sender: a.sender, dsa: a.dsa });
}

/** Verify the container's ML-DSA signature, then decrypt the batch with the epoch keys the reader holds. */
export async function openEpochBatch(bytes: Uint8Array, keys: EpochKeySource, opts: VerifyOptions = {}): Promise<{ plaintext: Uint8Array; epoch: bigint; meta: VerifiedContainer }> {
  const meta = await verifyEnvelope(bytes, { ...opts, expectedPurpose: EPOCH_BATCH_PURPOSE });
  try {
    const b = openBatch({ blob: meta.envelope, keys });
    return { plaintext: b.data, epoch: b.epoch, meta };
  } catch (e) {
    if (isQoreSealError(e)) throw new HarbrSealError("OPEN_FAILED", e.message, e.code);
    throw new HarbrSealError("OPEN_FAILED", (e as Error).message);
  }
}

/** Full check: structure, QoreSeal envelope parse, ML-DSA signature, optional sender/purpose/on-chain key binding. Throws coded errors. */
export async function verifyEnvelope(bytes: Uint8Array, opts: VerifyOptions = {}): Promise<VerifiedContainer> {
  const c = parseContainer(bytes);
  let parsed: { mode: VerifiedContainer["mode"]; entries: unknown[] };
  try {
    if (c.purpose === EPOCH_BATCH_PURPOSE) {
      // v3: data encrypted under a QoreSeal group EPOCH key (sealBatch); readable by the epoch's members only
      parseBatchHeader(c.envelope);
      parsed = { mode: "epoch-batch", entries: [] };
    } else {
      parsed = parseEnvelope(c.envelope);
    }
  } catch (e) {
    throw new HarbrSealError("NOT_QORESEAL_ENVELOPE", "inner bytes are not a QoreSeal envelope or epoch batch", isQoreSealError(e) ? e.code : undefined);
  }
  if (opts.expectedSender && opts.expectedSender.toLowerCase() !== c.sender.toLowerCase())
    throw new HarbrSealError("WRONG_SENDER", `sender ${c.sender} is not ${opts.expectedSender}`);
  if (opts.expectedPurpose && opts.expectedPurpose !== c.purpose)
    throw new HarbrSealError("INVALID_ARGUMENT", `purpose ${c.purpose} is not ${opts.expectedPurpose}`);
  const msg = envelopeMessage({ sender: c.sender, purpose: c.purpose, envelope: c.envelope });
  if (!verifyDigest(c.dsaPublicKey, msg, c.signature)) throw new HarbrSealError("BAD_SIGNATURE", "ML-DSA-87 envelope signature does not verify");
  if (opts.registeredKey) {
    const reg = await opts.registeredKey(c.sender);
    if (!reg) throw new HarbrSealError("KEY_NOT_REGISTERED", `no ML-DSA key registered on chain for ${c.sender}`);
    if (bytesToHex(reg) !== bytesToHex(c.dsaPublicKey)) throw new HarbrSealError("KEY_MISMATCH", "signing key is not the sender's registered ML-DSA key");
  }
  return { ...c, id: containerId(bytes), mode: parsed.mode, recipients: parsed.entries.length };
}

/** Verify, then decrypt with the reader's own seal keys. Runs client-side only. */
export async function openDoc(bytes: Uint8Array, keys: SealKeyPair, opts: VerifyOptions = {}): Promise<{ plaintext: Uint8Array; meta: VerifiedContainer }> {
  const meta = await verifyEnvelope(bytes, opts);
  try {
    return { plaintext: open({ chainId: SEAL_CHAIN_ID, purpose: meta.purpose, envelope: meta.envelope, keys }), meta };
  } catch (e) {
    if (isQoreSealError(e)) throw new HarbrSealError("OPEN_FAILED", e.message, e.code);
    throw e;
  }
}

/**
 * On-chain ML-DSA key lookup: GET {rest}/qorechain/pqc/v1/account/{address} (spike S4; public_key is base64,
 * 2592 bytes). Accepts the 0x sender; the REST path accepts qor1, so convert with evmToQor.
 */
export function registeredKeyFromChain(rest = DEFAULT_REST, toCosmos?: (evm: Hex) => string, f: typeof fetch = fetch) {
  return async (sender: Hex): Promise<Uint8Array | undefined> => {
    const addr = toCosmos ? toCosmos(sender) : sender;
    const r = await f(`${rest}/qorechain/pqc/v1/account/${addr}`);
    if (!r.ok) return undefined;
    const j = (await r.json()) as { found?: boolean; account?: { public_key?: string; algorithm_id?: number } };
    if (!j.found || !j.account?.public_key || j.account.algorithm_id !== 1) return undefined;
    return Uint8Array.from(atob(j.account.public_key), (ch) => ch.charCodeAt(0)); // browser-safe base64
  };
}
