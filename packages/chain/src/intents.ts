// Intent → contract call table. The relayer accepts ONLY these calls on ONLY these contracts (no free-form
// to/data). Field lists come from @harbr/pq INTENT_TYPES (the signed message); some calls also take revealed
// values that are bound by a signed hash rather than signed directly (AcceptOffer: maxAmount, salt).
import {
  encodeFunctionData, decodeErrorResult, parseEventLogs, getAddress, keccak256, encodePacked, encodeAbiParameters,
  type Abi, type Hex, type Log,
} from "viem";
import { intentFields, intentDigest, signDigest, type IntentName, type IntentValues } from "@harbr/pq";
import { NET } from "./net.js";
import {
  ADDRESSES, KeyBindingAbi, ObligationRegistryAbi, OfferBookAbi, CollateralControllerAbi, LockboxAbi, HarbrTestUSDAbi,
  CreditHistoryAbi, BuyerProgramAbi, HarbrPoolVaultAbi, DisclosureLogAbi, NaiveInvoiceRegistryAbi, PoolCommitteeAbi,
} from "./generated.js";

export type RelayedContract =
  | "KeyBinding" | "ObligationRegistry" | "OfferBook" | "CollateralController"
  | "CreditHistory" | "BuyerProgram" | "PoolCommittee" | "DisclosureLog"
  | "Lockbox" | "HarbrPoolVault" | "HarbrTestUSD";

interface CallSpec {
  contract: RelayedContract;
  fn: string;
  /** Call arguments in order: intent field names, extra names, or "sig". */
  args: string[];
  /** Extra (revealed, not signed) values required by the call. */
  extra?: string[];
  /** Intent field holding the address whose ML-DSA key must have signed. */
  signer: string;
  /** Two-signature intents (CreateProgram, SetRisk): the request carries `sig2` as well. */
  twoSigs?: true;
  /** v5: the contract whose address the signature is made for, when it is not `contract` (the token checks
   *  receiveWithPQAuth signatures while the relayer calls the receiving contract). */
  domain?: RelayedContract;
  /** Builds the argument list when it is not a flat list of names (tuples, arrays, derived checks). */
  build?: (v: Record<string, unknown>) => unknown[];
}

const big = (v: unknown, name: string) => {
  if (typeof v === "bigint") return v;
  if ((typeof v === "string" && /^\d+$/.test(v)) || (typeof v === "number" && Number.isSafeInteger(v) && v >= 0)) return BigInt(v);
  throw new IntentError("BAD_FIELDS", `${name}: not an integer`);
};
const addrList = (v: unknown, name: string) => {
  if (!Array.isArray(v)) throw new IntentError("BAD_FIELDS", `${name}: not an array`);
  return v.map((a) => getAddress(String(a)));
};

/** Relayed intents. AgentCall is not relayed: the operator submits it to the per-token MultisigAgent (erc3643/). */
export type RelayedIntent = Exclude<IntentName, "AgentCall">;
export const INTENT_CALLS: Record<RelayedIntent, CallSpec> = {
  BindKey: { contract: "KeyBinding", fn: "bind", args: ["party", "kemKeyHash", "validUntil", "nonce", "deadline", "sig"], signer: "party" },
  RegisterObligation: {
    contract: "ObligationRegistry", fn: "registerObligation",
    args: ["fingerprint", "invoiceKey", "irnHash", "exporter", "buyer", "carrier", "amount", "dueDate", "docHash", "nonce", "deadline", "sig"], signer: "exporter",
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
  // ---- v2 ----
  ShareHistory: {
    contract: "CreditHistory", fn: "shareHistory", args: ["exporter", "lender", "packHash", "nonce", "deadline", "sig"], signer: "exporter",
  },
  CreateProgram: {
    contract: "BuyerProgram", fn: "createProgram", args: [], signer: "buyer", twoSigs: true,
    build: (v) => [
      {
        programId: v.programId, buyer: getAddress(String(v.buyer)), financier: getAddress(String(v.financier)),
        rateBpsPerYear: Number(big(v.rateBpsPerYear, "rateBpsPerYear")), programLimit: big(v.programLimit, "programLimit"),
        maxTenorDays: Number(big(v.maxTenorDays, "maxTenorDays")), termsHash: v.termsHash,
        buyerNonce: big(v.buyerNonce, "buyerNonce"), financierNonce: big(v.financierNonce, "financierNonce"), deadline: big(v.deadline, "deadline"),
      },
      v.sig, v.sig2,
    ],
  },
  ApprovePayables: {
    contract: "BuyerProgram", fn: "approvePayables", args: [], extra: ["ids"], signer: "buyer",
    build: (v) => {
      if (!Array.isArray(v.ids) || v.ids.length === 0) throw new IntentError("BAD_FIELDS", "ids: non-empty array");
      const ids = v.ids.map((x, i) => big(x, `ids[${i}]`));
      if (keccak256(encodePacked(ids.map(() => "uint256"), ids)) !== String(v.idsHash).toLowerCase())
        throw new IntentError("BAD_FIELDS", "ids do not match the signed idsHash");
      return [v.programId, ids, big(v.nonce, "nonce"), big(v.deadline, "deadline"), v.sig];
    },
  },
  RequestEarlyPayment: {
    contract: "BuyerProgram", fn: "requestEarlyPayment", args: ["obligationId", "nonce", "deadline", "sig"], signer: "supplier",
  },
  SetRisk: {
    contract: "PoolCommittee", fn: "setRisk", args: [], extra: ["buyers", "allowed", "signerA", "signerB"], signer: "signerA", twoSigs: true,
    build: (v) => {
      const buyers = addrList(v.buyers, "buyers");
      if (!Array.isArray(v.allowed) || v.allowed.length !== buyers.length || v.allowed.some((x) => typeof x !== "boolean"))
        throw new IntentError("BAD_FIELDS", "allowed: booleans, one per buyer");
      const allowed = v.allowed as boolean[];
      const h = keccak256(encodeAbiParameters([{ type: "address[]" }, { type: "bool[]" }], [buyers, allowed]));
      if (h !== String(v.buyersHash).toLowerCase()) throw new IntentError("BAD_FIELDS", "buyers/allowed do not match the signed buyersHash");
      return [
        { maxPerExporter: big(v.maxPerExporter, "maxPerExporter"), maxPerBuyer: big(v.maxPerBuyer, "maxPerBuyer"), maxSingle: big(v.maxSingle, "maxSingle") },
        buyers, allowed, getAddress(String(v.signerA)), getAddress(String(v.signerB)), big(v.deadline, "deadline"), v.sig, v.sig2,
      ];
    },
  },
  // v4: committee approves carriers for pool lending (2 distinct members).
  SetCarriers: {
    contract: "PoolCommittee", fn: "setCarriers", args: [], extra: ["carriers", "allowed", "signerA", "signerB"], signer: "signerA", twoSigs: true,
    build: (v) => {
      const carriers = addrList(v.carriers, "carriers");
      if (!Array.isArray(v.allowed) || v.allowed.length !== carriers.length || v.allowed.some((x) => typeof x !== "boolean"))
        throw new IntentError("BAD_FIELDS", "allowed: booleans, one per carrier");
      const allowed = v.allowed as boolean[];
      const h = keccak256(encodeAbiParameters([{ type: "address[]" }, { type: "bool[]" }], [carriers, allowed]));
      if (h !== String(v.carriersHash).toLowerCase()) throw new IntentError("BAD_FIELDS", "carriers/allowed do not match the signed carriersHash");
      return [carriers, allowed, getAddress(String(v.signerA)), getAddress(String(v.signerB)), big(v.deadline, "deadline"), v.sig, v.sig2];
    },
  },
  Disclose: {
    contract: "DisclosureLog", fn: "disclose",
    args: ["obligationId", "from", "to", "envelopeHash", "kind", "requestId", "nonce", "deadline", "sig"], signer: "from",
  },
  RequestFullPack: {
    contract: "DisclosureLog", fn: "requestFullPack", args: ["obligationId", "requester", "reasonHash", "nonce", "deadline", "sig"], signer: "requester",
  },
  // ---- v3 ----
  ConfirmDelivery: {
    contract: "ObligationRegistry", fn: "confirmDelivery", args: ["obligationId", "podHash", "nonce", "deadline", "sig"], signer: "carrier",
  },
  // seller (exporter) signs `sig`, buyer signs `sig2`; `seller` (extra) names the first signer for the logs
  IssueCreditNote: {
    contract: "ObligationRegistry", fn: "issueCreditNote", args: [], extra: ["seller"], signer: "seller", twoSigs: true,
    build: (v) => [
      big(v.obligationId, "obligationId"), big(v.amount, "amount"), v.reasonHash,
      big(v.sellerNonce, "sellerNonce"), big(v.buyerNonce, "buyerNonce"), big(v.deadline, "deadline"), v.sig, v.sig2,
    ],
  },
  ResolveDispute: {
    contract: "ObligationRegistry", fn: "resolveDispute", args: [], extra: ["seller"], signer: "seller", twoSigs: true,
    build: (v) => [
      big(v.obligationId, "obligationId"), Number(big(v.outcome, "outcome")), big(v.amountAdjust, "amountAdjust"), v.resolutionHash,
      big(v.sellerNonce, "sellerNonce"), big(v.buyerNonce, "buyerNonce"), big(v.deadline, "deadline"), v.sig, v.sig2,
    ],
  },
  // ---- v5: ML-DSA token moves (no holder EVM window) ----
  FundCredit: { contract: "CollateralController", domain: "HarbrTestUSD", fn: "fundPQ", args: ["from", "value", "nonce", "deadline", "sig"], signer: "from" },
  FundProgram: { contract: "BuyerProgram", domain: "HarbrTestUSD", fn: "fundPQ", args: ["from", "value", "nonce", "deadline", "sig"], signer: "from" },
  // obligationId is revealed, bound by the signed purpose = Lockbox.payPurpose(obligationId)
  PayInvoice: {
    contract: "Lockbox", domain: "HarbrTestUSD", fn: "payPQ", args: ["obligationId", "from", "value", "nonce", "deadline", "sig"],
    extra: ["obligationId"], signer: "from",
  },
  PoolDeposit: { contract: "HarbrPoolVault", domain: "HarbrTestUSD", fn: "depositPQ", args: ["from", "value", "nonce", "deadline", "sig"], signer: "from" },
  TokenTransfer: { contract: "HarbrTestUSD", fn: "transferPQ", args: ["from", "to", "value", "nonce", "deadline", "sig"], signer: "from" },
  PoolRedeem: { contract: "HarbrPoolVault", fn: "redeemPQ", args: ["owner", "shares", "nonce", "deadline", "sig"], signer: "owner" },
  AcceptSyndicate: {
    contract: "OfferBook", fn: "acceptSyndicate", args: [], extra: ["reveals"], signer: "exporter",
    build: (v) => {
      if (!Array.isArray(v.reveals) || v.reveals.length < 2) throw new IntentError("BAD_FIELDS", "reveals: at least 2 members");
      const reveals = (v.reveals as Record<string, unknown>[]).map((r, i) => ({
        offerId: big(r.offerId, `reveals[${i}].offerId`), rateBps: Number(big(r.rateBps, "rateBps")), feeBps: Number(big(r.feeBps, "feeBps")),
        maxAmount: big(r.maxAmount, "maxAmount"), salt: String(r.salt) as Hex, shareBps: Number(big(r.shareBps, "shareBps")),
      }));
      const h = keccak256(encodeAbiParameters([{ type: "tuple[]", components: REVEAL_COMPONENTS }], [reveals]));
      if (h !== String(v.revealsHash).toLowerCase()) throw new IntentError("BAD_FIELDS", "reveals do not match the signed revealsHash");
      return [big(v.obligationId, "obligationId"), reveals, big(v.nonce, "nonce"), big(v.deadline, "deadline"), v.sig];
    },
  },
};

/** OfferBook.Reveal (v3 syndication): revealsHash = keccak256(abi.encode(Reveal[])). */
export const REVEAL_COMPONENTS = [
  { name: "offerId", type: "uint256" }, { name: "rateBps", type: "uint16" }, { name: "feeBps", type: "uint16" },
  { name: "maxAmount", type: "uint256" }, { name: "salt", type: "bytes32" }, { name: "shareBps", type: "uint16" },
] as const;

export const ABIS: Record<string, Abi> = {
  KeyBinding: KeyBindingAbi as Abi,
  ObligationRegistry: ObligationRegistryAbi as Abi,
  OfferBook: OfferBookAbi as Abi,
  CollateralController: CollateralControllerAbi as Abi,
  Lockbox: LockboxAbi as Abi,
  HarbrTestUSD: HarbrTestUSDAbi as Abi,
  CreditHistory: CreditHistoryAbi as Abi,
  BuyerProgram: BuyerProgramAbi as Abi,
  HarbrPoolVault: HarbrPoolVaultAbi as Abi,
  DisclosureLog: DisclosureLogAbi as Abi,
  NaiveInvoiceRegistry: NaiveInvoiceRegistryAbi as Abi,
  PoolCommittee: PoolCommitteeAbi as Abi,
};
export const RELAYED_CONTRACTS = [
  "KeyBinding", "ObligationRegistry", "OfferBook", "CollateralController", "CreditHistory", "BuyerProgram", "PoolCommittee", "DisclosureLog",
  "Lockbox", "HarbrPoolVault", "HarbrTestUSD",
] as const satisfies readonly RelayedContract[];
export const RELAYED_TARGETS: Hex[] = RELAYED_CONTRACTS.map((n) => getAddress(ADDRESSES[n]));

export class IntentError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
  }
}

export interface IntentRequest {
  intent: RelayedIntent;
  fields: IntentValues;
  extra?: Record<string, unknown>;
  sig: Hex;
  /** Second ML-DSA signature for two-signer intents (CreateProgram: financier/pool manager; SetRisk: signerB). */
  sig2?: Hex;
}

const isSig = (s: unknown) => typeof s === "string" && /^0x[0-9a-fA-F]*$/.test(s) && (s.length - 2) / 2 === 4627;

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
  if (!isSig(req.sig)) throw new IntentError("BAD_SIGNATURE_LENGTH", "ML-DSA-87 signature must be 4,627 bytes");
  if (spec.twoSigs && !isSig(req.sig2)) throw new IntentError("BAD_SIGNATURE_LENGTH", "this intent needs a second 4,627-byte ML-DSA-87 signature (sig2)");
  if (!spec.twoSigs && req.sig2 !== undefined) throw new IntentError("BAD_FIELDS", "sig2 not allowed for this intent");

  // v5 receive intents: the signed `to` must be the contract the relayer will call (it is the token's msg.sender)
  if (spec.domain && getAddress(String(req.fields.to)) !== getAddress(ADDRESSES[spec.contract]))
    throw new IntentError("BAD_FIELDS", `to must be ${spec.contract}`);
  const abi = ABIS[spec.contract]!;
  const fnAbi = abi.find((x) => x.type === "function" && x.name === spec.fn) as unknown as { inputs: { type: string }[] };
  const pool: Record<string, unknown> = { ...req.fields, ...(req.extra ?? {}), sig: req.sig, sig2: req.sig2 };
  let args: unknown[];
  try {
    args = spec.build ? spec.build(pool) : spec.args.map((name, i) => coerce(fnAbi.inputs[i]!.type, pool[name], name));
  } catch (e) {
    if (e instanceof IntentError) throw e;
    throw new IntentError("BAD_FIELDS", (e as Error).message);
  }
  const data = encodeFunctionData({ abi, functionName: spec.fn, args } as never);
  return { to: getAddress(ADDRESSES[spec.contract]), data, signer: getAddress(String(pool[spec.signer])), contract: spec.contract };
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
export function signIntent(intent: RelayedIntent, fields: IntentValues, dsaSecretKey: Uint8Array): { digest: Hex; sig: Hex } {
  const spec = INTENT_CALLS[intent];
  const to = ADDRESSES[spec.domain ?? spec.contract];
  const digest = intentDigest(intent, fields, { chainId: NET.chainId, verifyingContract: to as Hex });
  return { digest, sig: signDigest(dsaSecretKey, digest) };
}
