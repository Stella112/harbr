import { describe, it, expect } from "vitest";
import { encodeFunctionData, encodeErrorResult, keccak256, stringToHex, getAddress, type Hex } from "viem";
import { INTENT_NAMES, intentFields, dsaKeygen } from "@harbr/pq";
import { encodeIntentCall, decodeHarbrError, signIntent, INTENT_CALLS, ABIS, ADDRESSES, IntentError, RELAYED_TARGETS, windowValueUqor } from "../src/index.js";

const SIG = ("0x" + "ab".repeat(4627)) as Hex;
function sample(type: string, i: number): string {
  if (type === "address") return getAddress(`0x${(0x1000 + i).toString(16).padStart(40, "0")}`);
  if (type === "bytes32") return keccak256(stringToHex(`v${i}`));
  if (type === "uint16") return String(1000 + i);
  if (type === "uint64") return String(1_800_000_000 + i);
  return String(100_000_000_000n + BigInt(i));
}
function request(intent: (typeof INTENT_NAMES)[number]) {
  const fields: Record<string, string> = {};
  intentFields(intent).forEach((f, i) => (fields[f.name] = sample(f.type, i)));
  const extra = INTENT_CALLS[intent].extra ? { maxAmount: "80000000000", salt: keccak256(stringToHex("salt")) } : undefined;
  return { intent, fields, extra, sig: SIG };
}

describe("encodeIntentCall", () => {
  it.each(INTENT_NAMES)("%s encodes exactly the contract call", (intent) => {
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
  it("never targets the Lockbox or the token (holder-only)", () => {
    expect(RELAYED_TARGETS).not.toContain(getAddress(ADDRESSES.Lockbox));
    expect(RELAYED_TARGETS).not.toContain(getAddress(ADDRESSES.HarbrTestUSD));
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
