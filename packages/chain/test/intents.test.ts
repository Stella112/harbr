import { describe, it, expect } from "vitest";
import { encodeFunctionData, encodeErrorResult, keccak256, stringToHex, getAddress, encodePacked, encodeAbiParameters, type Hex } from "viem";
import { INTENT_NAMES, intentFields, dsaKeygen } from "@harbr/pq";
import { encodeIntentCall, decodeHarbrError, signIntent, INTENT_CALLS, ABIS, ADDRESSES, IntentError, RELAYED_TARGETS, windowValueUqor } from "../src/index.js";

const SIG = ("0x" + "ab".repeat(4627)) as Hex;
function sample(type: string, i: number): string {
  if (type === "address") return getAddress(`0x${(0x1000 + i).toString(16).padStart(40, "0")}`);
  if (type === "bytes32") return keccak256(stringToHex(`v${i}`));
  if (type === "uint8") return String(1 + (i % 4));
  if (type === "uint16") return String(1000 + i);
  if (type === "uint64") return String(1_800_000_000 + i);
  return String(100_000_000_000n + BigInt(i));
}
function request(intent: keyof typeof INTENT_CALLS) {
  const fields: Record<string, string> = {};
  intentFields(intent).forEach((f, i) => (fields[f.name] = sample(f.type, i)));
  const extra = intent === "AcceptOffer" ? { maxAmount: "80000000000", salt: keccak256(stringToHex("salt")) }
    : intent === "PayInvoice" ? { obligationId: "22" } : undefined;
  // v5 receive intents: the signed `to` is the contract the relayer calls
  if (INTENT_CALLS[intent].domain) fields.to = getAddress(ADDRESSES[INTENT_CALLS[intent].contract]);
  return { intent, fields, extra, sig: SIG };
}

describe("encodeIntentCall", () => {
  const RELAYED = INTENT_NAMES.filter((n): n is keyof typeof INTENT_CALLS => n in INTENT_CALLS);
  const FLAT = RELAYED.filter((n) => !INTENT_CALLS[n].build);
  it.each(FLAT)("%s encodes exactly the contract call", (intent) => {
    const req = request(intent);
    const spec = INTENT_CALLS[intent];
    const out = encodeIntentCall(req);
    const pool: Record<string, unknown> = { ...req.fields, ...(req.extra ?? {}), sig: SIG };
    const abi = ABIS[spec.contract]!;
    const fn = abi.find((x: any) => x.type === "function" && x.name === spec.fn) as any;
    const args = spec.args.map((n, i) => {
      const t = fn.inputs[i].type as string;
      return t.startsWith("uint") ? BigInt(pool[n] as string) : pool[n];
    });
    expect(out.data).toBe(encodeFunctionData({ abi, functionName: spec.fn, args } as never));
    expect(out.to).toBe(getAddress(ADDRESSES[spec.contract]));
    expect(RELAYED_TARGETS).toContain(out.to);
    expect(out.signer).toBe(getAddress(req.fields[spec.signer]!));
  });

  const code = (f: () => unknown) => {
    try {
      f();
      return "OK";
    } catch (e) {
      return e instanceof IntentError ? e.code : String(e);
    }
  };

  it("CreateProgram builds the terms tuple and needs sig2", () => {
    const req = request("CreateProgram");
    const out = encodeIntentCall({ ...req, sig2: SIG });
    const f = req.fields;
    const t = {
      programId: f.programId, buyer: f.buyer, financier: f.financier, rateBpsPerYear: Number(f.rateBpsPerYear), programLimit: BigInt(f.programLimit!),
      maxTenorDays: Number(f.maxTenorDays), termsHash: f.termsHash, buyerNonce: BigInt(f.buyerNonce!), financierNonce: BigInt(f.financierNonce!), deadline: BigInt(f.deadline!),
    };
    expect(out.data).toBe(encodeFunctionData({ abi: ABIS.BuyerProgram!, functionName: "createProgram", args: [t, SIG, SIG] } as never));
    expect(out.to).toBe(getAddress(ADDRESSES.BuyerProgram));
    expect(code(() => encodeIntentCall(req))).toBe("BAD_SIGNATURE_LENGTH");
  });

  it("ApprovePayables checks the ids against the signed idsHash", () => {
    const req = request("ApprovePayables");
    const ids = [7n, 8n, 9n];
    const idsHash = keccak256(encodePacked(["uint256", "uint256", "uint256"], ids));
    const ok = { ...req, fields: { ...req.fields, idsHash }, extra: { ids: ids.map(String) } };
    const out = encodeIntentCall(ok);
    expect(out.data).toBe(
      encodeFunctionData({ abi: ABIS.BuyerProgram!, functionName: "approvePayables", args: [req.fields.programId, ids, BigInt(req.fields.nonce!), BigInt(req.fields.deadline!), SIG] } as never),
    );
    expect(code(() => encodeIntentCall({ ...ok, extra: { ids: ["7", "8"] } }))).toBe("BAD_FIELDS");
  });

  it("SetRisk checks buyers/allowed against buyersHash and needs two signatures", () => {
    const req = request("SetRisk");
    const buyers = [getAddress("0x00000000000000000000000000000000000000b1")];
    const allowed = [true];
    const buyersHash = keccak256(encodeAbiParameters([{ type: "address[]" }, { type: "bool[]" }], [buyers, allowed]));
    const a = getAddress("0x00000000000000000000000000000000000000a1"), b = getAddress("0x00000000000000000000000000000000000000a2");
    const ok = { ...req, fields: { ...req.fields, buyersHash }, extra: { buyers, allowed, signerA: a, signerB: b }, sig2: SIG };
    const out = encodeIntentCall(ok);
    const f = req.fields;
    const l = { maxPerExporter: BigInt(f.maxPerExporter!), maxPerBuyer: BigInt(f.maxPerBuyer!), maxSingle: BigInt(f.maxSingle!) };
    expect(out.data).toBe(encodeFunctionData({ abi: ABIS.PoolCommittee!, functionName: "setRisk", args: [l, buyers, allowed, a, b, BigInt(f.deadline!), SIG, SIG] } as never));
    expect(out.signer).toBe(a);
    expect(code(() => encodeIntentCall({ ...ok, extra: { ...ok.extra, allowed: [false] } }))).toBe("BAD_FIELDS");
    expect(code(() => encodeIntentCall({ ...ok, sig2: undefined }))).toBe("BAD_SIGNATURE_LENGTH");
  });

  it("refuses sig2 on single-signer intents", () => {
    expect(code(() => encodeIntentCall({ ...request("Draw"), sig2: SIG }))).toBe("BAD_FIELDS");
  });


  it("rejects unknown intents, missing/unknown fields, bad extras, bad sig length, bad values", () => {
    const r = request("Draw");
    expect(code(() => encodeIntentCall({ ...r, intent: "Transfer" as never }))).toBe("UNKNOWN_INTENT");
    const { amount, ...missing } = r.fields;
    expect(code(() => encodeIntentCall({ ...r, fields: missing }))).toBe("BAD_FIELDS");
    expect(code(() => encodeIntentCall({ ...r, fields: { ...r.fields, to2: "x" } }))).toBe("BAD_FIELDS");
    expect(code(() => encodeIntentCall({ ...r, extra: { salt: "0x00" } }))).toBe("BAD_FIELDS");
    expect(code(() => encodeIntentCall({ ...r, sig: "0x1234" }))).toBe("BAD_SIGNATURE_LENGTH");
    expect(code(() => encodeIntentCall({ ...r, fields: { ...r.fields, amount: "1.5" } }))).toBe("BAD_FIELDS");
    expect(code(() => encodeIntentCall({ ...r, fields: { ...r.fields, to: "not-an-address" } }))).toBe("BAD_FIELDS");
    const a = request("AcceptOffer");
    expect(code(() => encodeIntentCall({ ...a, extra: undefined }))).toBe("BAD_FIELDS");
    expect(code(() => encodeIntentCall(a))).toBe("OK");
  });
  // v5 (Q-Day drill W1): token moves are relayed ML-DSA intents, so the Lockbox, pool and token are relayed targets,
  // but only through their PQ functions; the classical pay/fund/transfer are never encoded.
  it("reaches the Lockbox, pool and token only through their ML-DSA functions", () => {
    expect(RELAYED_TARGETS).toContain(getAddress(ADDRESSES.Lockbox));
    expect(RELAYED_TARGETS).toContain(getAddress(ADDRESSES.HarbrTestUSD));
    const fns = Object.values(INTENT_CALLS).filter((s) => ["Lockbox", "HarbrTestUSD", "HarbrPoolVault"].includes(s.contract)).map((s) => s.fn);
    expect(fns.sort()).toEqual(["depositPQ", "payPQ", "redeemPQ", "transferPQ"]);
  });
  it("refuses a receive intent whose signed `to` is not the called contract", () => {
    const req = request("FundCredit");
    req.fields.to = getAddress(ADDRESSES.Lockbox);
    expect(() => encodeIntentCall(req as never)).toThrow(/to must be CollateralController/);
  });
});

describe("decodeHarbrError", () => {
  it("decodes custom errors from any HARBR contract", () => {
    const over = encodeErrorResult({ abi: ABIS.CollateralController!, errorName: "OverLimit", args: [60_000_000_000n, 50_000_000_000n] } as never);
    expect(decodeHarbrError(over)).toBe("OverLimit(60000000000, 50000000000)");
    const bad = encodeErrorResult({ abi: ABIS.KeyBinding!, errorName: "BadSignature" } as never);
    expect(decodeHarbrError(bad)).toBe("BadSignature()");
    expect(decodeHarbrError("0x")).toBeUndefined();
  });
});

describe("signIntent", () => {
  it("produces a 4,627-byte ML-DSA-87 signature over the deployed-contract digest", () => {
    const kp = dsaKeygen();
    const r = request("Draw");
    const { digest, sig } = signIntent("Draw", r.fields, kp.secretKey);
    expect(digest).toMatch(/^0x[0-9a-f]{64}$/);
    expect((sig.length - 2) / 2).toBe(4627);
    expect(() => encodeIntentCall({ ...r, sig })).not.toThrow();
  });
});

describe("windowValueUqor", () => {
  it("sizes a window from gas limits at the fee cap, +25%", () => {
    // 2 × 600k gas at 123.75 gwei = 148.5e15 wei = 148,500 uqor → ×1.25 = 185,625 (+1)
    expect(windowValueUqor([600_000n, 600_000n], 123_750_000_000n)).toBe(185_626n);
  });
});
