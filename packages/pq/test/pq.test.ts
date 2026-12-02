import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { keccak256, stringToHex } from "viem";
import {
  INTENT_NAMES, INTENT_TYPES, intentFields, typehash, structHash, intentDigest,
  fingerprint, invoiceKey, irnKey, toCents, isoDate, normText,
  signDigest, verifyDigest, dsaKeygen, ML_DSA_87_SIGNATURE_BYTES, ML_DSA_87_PUBLIC_KEY_BYTES,
  roleKeys, kemKeyHash,
} from "../src/index.js";

const base = { sellerId: "GH-EXP-0001", buyerId: "NL-BUY-0002", amount: "100000.00", currency: "USD", issueDate: "2026-11-30" };
const domain = { chainId: 9800, verifyingContract: "0x00000000000000000000000000000000000a11ce" as const };

describe("fingerprint normalisation (CLAUDE.md required test)", () => {
  it('"INV-001 " and "inv-001" give the same fingerprint', () => {
    expect(fingerprint({ ...base, invoiceNumber: "INV-001 " })).toBe(fingerprint({ ...base, invoiceNumber: "inv-001" }));
  });
  it("case, spacing and currency case don't change it; a different invoice does", () => {
    const a = fingerprint({ ...base, invoiceNumber: "INV-001" });
    expect(fingerprint({ ...base, sellerId: " gh-exp-0001 ", currency: "usd", invoiceNumber: "inv-001" })).toBe(a);
    expect(fingerprint({ ...base, invoiceNumber: "INV-002" })).not.toBe(a);
    expect(fingerprint({ ...base, invoiceNumber: "INV-001", amount: "100000.01" })).not.toBe(a);
  });
  it("amounts are integer cents parsed from strings", () => {
    expect(toCents("100000.00")).toBe(10_000_000n);
    expect(toCents("100000")).toBe(10_000_000n);
    expect(toCents("100,000.5")).toBe(10_000_050n);
    expect(toCents(" 0.07 ")).toBe(7n);
    for (const bad of ["1e5", "100.001", "-5", "", "12.3.4", "abc"]) expect(() => toCents(bad)).toThrow();
  });
  it("dates are ISO YYYY-MM-DD and real", () => {
    expect(isoDate("2026-11-30")).toBe("2026-11-30");
    expect(isoDate("2026-11-30T15:00:00Z")).toBe("2026-11-30");
    for (const bad of ["30/11/2026", "2026-02-30", "2026-13-01", "20261130"]) expect(() => isoDate(bad)).toThrow();
  });
  it("normText trims, collapses spaces, upper-cases", () => {
    expect(normText("  inv   001 ")).toBe("INV 001");
  });
});

describe("intents", () => {
  it("typehash = keccak256(type string), stable", () => {
    for (const n of INTENT_NAMES) expect(typehash(n)).toBe(keccak256(stringToHex(INTENT_TYPES[n])));
    // v4 changed the RegisterObligation string (invoiceKey, irnHash); the spike S10 value 0x283d27be… is the v1-v3 one.
    expect(typehash("RegisterObligation")).not.toBe("0x283d27be32c8a2b1119356818977c9f2f712aa1081f98371e64b5eb257277b58");
  });
  it("every single-signer intent ends with nonce and deadline; multi-signer ones carry their own replay guard", () => {
    // CreateProgram: both signers' nonces are inside the message; SetRisk: the pool's riskNonce (2-of-3 committee).
    const multi: Record<string, string[]> = {
      CreateProgram: ["financierNonce", "deadline"], SetRisk: ["riskNonce", "deadline"], SetCarriers: ["riskNonce", "deadline"],
      IssueCreditNote: ["buyerNonce", "deadline"], ResolveDispute: ["buyerNonce", "deadline"], AgentCall: ["agentNonce", "deadline"],
    };
    for (const n of INTENT_NAMES) {
      const f = intentFields(n).map((x) => x.name);
      expect(f.slice(-2)).toEqual(multi[n] ?? ["nonce", "deadline"]);
    }
    expect(intentFields("CreateProgram").map((x) => x.name)).toContain("buyerNonce");
  });
  it("IRN feeds the fingerprint, normalised; absent IRN differs from present", () => {
    const base = { sellerId: "S", buyerId: "B", invoiceNumber: "INV-003", amount: "1.00", currency: "USD", issueDate: "2026-12-01" };
    expect(fingerprint({ ...base, irn: " ngirn-1 " })).toBe(fingerprint({ ...base, irn: "NGIRN-1" }));
    expect(fingerprint({ ...base, irn: "NGIRN-1" })).not.toBe(fingerprint(base));
    expect(fingerprint({ ...base, irn: "  " })).toBe(fingerprint(base));
  });
  it("spike S10 vector is the v1-v3 RegisterObligation; v4 adds invoiceKey and irnHash only", () => {
    const v = JSON.parse(readFileSync(resolve(__dirname, "../../../fixtures/vectors.json"), "utf8"));
    expect(INTENT_TYPES.RegisterObligation).toBe(
      v.typeString.replace("bytes32 fingerprint,", "bytes32 fingerprint,bytes32 invoiceKey,bytes32 irnHash,"),
    );
  });
  it("invoiceKey ignores amount, currency and date (split-invoice guard); irnKey normalises", () => {
    const a = { sellerId: "S", buyerId: "B", invoiceNumber: "INV-009", amount: "60000.00", currency: "USD", issueDate: "2026-12-01" };
    const b = { ...a, invoiceNumber: " inv-009", amount: "40000.00", issueDate: "2026-12-02" };
    expect(fingerprint(a)).not.toBe(fingerprint(b));
    expect(invoiceKey(a)).toBe(invoiceKey(b));
    expect(invoiceKey({ ...a, invoiceNumber: "INV-010" })).not.toBe(invoiceKey(a));
    expect(invoiceKey({ ...a, buyerId: "B2" })).not.toBe(invoiceKey(a));
    expect(irnKey({ irn: " ngirn-1 " })).toBe(irnKey({ irn: "NGIRN-1" }));
    expect(irnKey({})).toBe("0x" + "00".repeat(32));
  });
  it("missing / unknown fields and non-integer amounts are rejected", () => {
    const ok = { exporter: "0x0000000000000000000000000000000000000001", amount: 1n, to: "0x0000000000000000000000000000000000000002", nonce: 0n, deadline: 1n };
    expect(() => structHash("Draw", { ...ok, amount: undefined as never })).toThrow();
    expect(() => structHash("Draw", { ...ok, extra: 1n })).toThrow(/unknown field/);
    expect(() => structHash("Draw", { ...ok, amount: "1.5" })).toThrow(/not an integer/);
  });
  it("digest changes with chain id and contract (domain separation)", () => {
    const v = { exporter: "0x0000000000000000000000000000000000000001", amount: 1n, to: "0x0000000000000000000000000000000000000002", nonce: 0n, deadline: 1n };
    const d = intentDigest("Draw", v, domain);
    expect(intentDigest("Draw", v, { ...domain, chainId: 1 })).not.toBe(d);
    expect(intentDigest("Draw", v, { ...domain, verifyingContract: "0x00000000000000000000000000000000000b0b00" })).not.toBe(d);
  });
});

describe("ML-DSA-87 sign/verify", () => {
  const kp = dsaKeygen();
  const other = dsaKeygen();
  const digest = intentDigest("Draw", { exporter: "0x0000000000000000000000000000000000000001", amount: 30_000000n, to: "0x0000000000000000000000000000000000000001", nonce: 0n, deadline: 2n }, domain);
  const sig = signDigest(kp.secretKey, digest);

  it("sizes match the chain (S1)", () => {
    expect(kp.publicKey.length).toBe(ML_DSA_87_PUBLIC_KEY_BYTES);
    expect((sig.length - 2) / 2).toBe(ML_DSA_87_SIGNATURE_BYTES);
  });
  it("valid passes", () => expect(verifyDigest(kp.publicKey, digest, sig)).toBe(true));
  it("tampered digest fails", () => {
    const t = (digest.slice(0, -1) + (digest.endsWith("0") ? "1" : "0")) as `0x${string}`;
    expect(verifyDigest(kp.publicKey, t, sig)).toBe(false);
  });
  it("wrong key fails", () => expect(verifyDigest(other.publicKey, digest, sig)).toBe(false));
  it("flipped signature byte fails", () => {
    const b = Buffer.from(sig.slice(2), "hex"); b[100]! ^= 1;
    expect(verifyDigest(kp.publicKey, digest, "0x" + b.toString("hex") as `0x${string}`)).toBe(false);
  });
  it("garbage never throws", () => expect(verifyDigest("0x00", digest, "0x00")).toBe(false));
  it("only 32-byte digests are signed", () => expect(() => signDigest(kp.secretKey, "0x00")).toThrow());
});

describe("role keys", () => {
  it("derive deterministically from a mnemonic (fixed public test mnemonic)", async () => {
    // BIP-39 test vector mnemonic (all 'abandon' + 'about'); public, never funded.
    const m = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
    const a = await roleKeys(m), b = await roleKeys(m);
    expect(a.evm).toBe(b.evm);
    expect(a.cosmos.startsWith("qor1")).toBe(true);
    expect(a.dsa.publicKey.length).toBe(2592);
    expect(a.seal.mlkemPublicKey.length).toBe(1568);
    expect(kemKeyHash(a.seal.mlkemPublicKey)).toMatch(/^0x[0-9a-f]{64}$/);
  });
});
