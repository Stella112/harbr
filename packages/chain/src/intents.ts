// Intent → contract call table. The relayer accepts ONLY these calls on ONLY these contracts (no free-form
// to/data). Field lists come from @harbr/pq INTENT_TYPES (the signed message); some calls also take revealed
// values that are bound by a signed hash rather than signed directly (AcceptOffer: maxAmount, salt).
import { encodeFunctionData, decodeErrorResult, parseEventLogs, getAddress, type Abi, type Hex, type Log } from "viem";
import { intentFields, intentDigest, signDigest, type IntentName, type IntentValues } from "@harbr/pq";
import { NET } from "./net.js";
import {
  ADDRESSES, KeyBindingAbi, ObligationRegistryAbi, OfferBookAbi, CollateralControllerAbi, LockboxAbi, HarbrTestUSDAbi,
} from "./generated.js";

export type RelayedContract = "KeyBinding" | "ObligationRegistry" | "OfferBook" | "CollateralController";

interface CallSpec {
  contract: RelayedContract;
  fn: string;
  /** Call arguments in order: intent field names, extra names, or "sig". */
  args: string[];
  /** Extra (revealed, not signed) values required by the call. */
  extra?: string[];
  /** Intent field holding the address whose ML-DSA key must have signed. */
  signer: string;
}

export const INTENT_CALLS: Record<IntentName, CallSpec> = {
  BindKey: { contract: "KeyBinding", fn: "bind", args: ["party", "kemKeyHash", "nonce", "deadline", "sig"], signer: "party" },
  RegisterObligation: {
    contract: "ObligationRegistry", fn: "registerObligation",
    args: ["fingerprint", "exporter", "buyer", "carrier", "amount", "dueDate", "docHash", "nonce", "deadline", "sig"], signer: "exporter",
  },
  ConfirmByBuyer: { contract: "ObligationRegistry", fn: "confirmByBuyer", args: ["obligationId", "nonce", "deadline", "sig"], signer: "buyer" },
  ConfirmShipment: { contract: "ObligationRegistry", fn: "confirmShipment", args: ["obligationId", "blHash", "nonce", "deadline", "sig"], signer: "carrier" },
  MarkDisputed: { contract: "ObligationRegistry", fn: "markDisputed", args: ["obligationId", "party", "reasonHash", "nonce", "deadline", "sig"], signer: "party" },
  PostOffer: {
    contract: "OfferBook", fn: "postOffer",
    args: ["obligationId", "sealedOfferHash", "termsHash", "financier", "nonce", "deadline", "sig"], signer: "financier",
  },
  AcceptOffer: {
    contract: "OfferBook", fn: "acceptOffer",
    args: ["obligationId", "offerId", "termsHash", "rateBps", "feeBps", "maxAmount", "salt", "nonce", "deadline", "sig"],
    extra: ["maxAmount", "salt"], signer: "exporter",
  },
  Draw: { contract: "CollateralController", fn: "draw", args: ["exporter", "amount", "to", "nonce", "deadline", "sig"], signer: "exporter" },
};

export const ABIS: Record<string, Abi> = {
  KeyBinding: KeyBindingAbi as Abi,
  ObligationRegistry: ObligationRegistryAbi as Abi,
  OfferBook: OfferBookAbi as Abi,
  CollateralController: CollateralControllerAbi as Abi,
  Lockbox: LockboxAbi as Abi,
  HarbrTestUSD: HarbrTestUSDAbi as Abi,
};
export const RELAYED_TARGETS: Hex[] = (["KeyBinding", "ObligationRegistry", "OfferBook", "CollateralController"] as const).map(
  (n) => getAddress(ADDRESSES[n]),
);

export class IntentError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
  }
}

export interface IntentRequest {
  intent: IntentName;
  fields: IntentValues;
  extra?: Record<string, string | number | bigint>;
  sig: Hex;
}

/** Validates the request shape against @harbr/pq and encodes the one allowed call. Throws IntentError. */
export function encodeIntentCall(req: IntentRequest): { to: Hex; data: Hex; signer: Hex; contract: RelayedContract } {
  const spec = INTENT_CALLS[req.intent];
  if (!spec) throw new IntentError("UNKNOWN_INTENT", `intent not allowed: ${String(req.intent)}`);
  const want = intentFields(req.intent).map((f) => f.name);
  const got = Object.keys(req.fields ?? {});
  const missing = want.filter((k) => !got.includes(k));
  const unknown = got.filter((k) => !want.includes(k));
  if (missing.length || unknown.length) throw new IntentError("BAD_FIELDS", `missing [${missing}] unknown [${unknown}]`);
  const extraGot = Object.keys(req.extra ?? {});
  const extraWant = spec.extra ?? [];
  if (extraWant.some((k) => !extraGot.includes(k)) || extraGot.some((k) => !extraWant.includes(k)))
    throw new IntentError("BAD_FIELDS", `extra must be exactly [${extraWant}]`);
  if (typeof req.sig !== "string" || !/^0x[0-9a-fA-F]*$/.test(req.sig) || (req.sig.length - 2) / 2 !== 4627)
    throw new IntentError("BAD_SIGNATURE_LENGTH", "ML-DSA-87 signature must be 4,627 bytes");

  const abi = ABIS[spec.contract]!;
  const fnAbi = abi.find((x) => x.type === "function" && x.name === spec.fn) as unknown as { inputs: { type: string }[] };
  const pool: Record<string, unknown> = { ...req.fields, ...(req.extra ?? {}), sig: req.sig };
  const args = spec.args.map((name, i) => coerce(fnAbi.inputs[i]!.type, pool[name], name));
  const data = encodeFunctionData({ abi, functionName: spec.fn, args } as never);
  return { to: getAddress(ADDRESSES[spec.contract]), data, signer: getAddress(String(req.fields[spec.signer])), contract: spec.contract };
}

function coerce(type: string, v: unknown, name: string): unknown {
  try {
    if (type.startsWith("uint") || type.startsWith("int")) {
      if (typeof v === "string" && !/^\d+$/.test(v)) throw new Error("not an integer");
      return BigInt(v as string);
    }
    if (type === "address") return getAddress(String(v));
    if (type === "bytes32") {
      if (!/^0x[0-9a-fA-F]{64}$/.test(String(v))) throw new Error("not bytes32");
      return v;
    }
    return v;
  } catch (e) {
    throw new IntentError("BAD_FIELDS", `${name}: ${(e as Error).message}`);
  }
}

/** Decode revert data against every HARBR ABI, e.g. "OverLimit(60000000000, 50000000000)". */
export function decodeHarbrError(data: Hex | undefined): string | undefined {
  if (!data || data === "0x") return undefined;
  for (const abi of Object.values(ABIS)) {
    try {
      const d = decodeErrorResult({ abi, data });
      return `${d.errorName}(${(d.args ?? []).map((a) => String(a)).join(", ")})`;
    } catch {
      /* try next */
    }
  }
  return `unknown revert ${data.slice(0, 10)}`;
}

/** Decode HARBR events in a receipt's logs (all contract ABIs). */
export function decodeHarbrEvents(logs: Log[]) {
  const out: { contract: string; event: string; args: Record<string, string> }[] = [];
  for (const [name, abi] of Object.entries(ABIS)) {
    const addr = getAddress(ADDRESSES[name as keyof typeof ADDRESSES]);
    for (const ev of parseEventLogs({ abi, logs: logs.filter((l) => getAddress(l.address) === addr) }) as any[]) {
      out.push({ contract: name, event: ev.eventName, args: Object.fromEntries(Object.entries(ev.args ?? {}).map(([k, v]) => [k, String(v)])) });
    }
  }
  return out;
}

/** Client side: digest + ML-DSA-87 signature for an intent on the deployed contract (runs in the browser). */
export function signIntent(intent: IntentName, fields: IntentValues, dsaSecretKey: Uint8Array): { digest: Hex; sig: Hex } {
  const to = ADDRESSES[INTENT_CALLS[intent].contract];
  const digest = intentDigest(intent, fields, { chainId: NET.chainId, verifyingContract: to as Hex });
  return { digest, sig: signDigest(dsaSecretKey, digest) };
}
