import { describe, it, expect } from "vitest";
import { generateSealKeys, recipientOf, seal, parseEnvelope, verifyRecipientCard } from "@qorechain/qoreseal";
import { dsaKeygen, roleKeys } from "@harbr/pq";
import { sealDoc, openDoc, verifyEnvelope, signEnvelope, parseContainer, encodeContainer, containerId, isHarbrSealError, makeRecipientCard, SEAL_CHAIN_ID } from "../src/index.js";

const MARKER = "PLAINTEXT-MARKER-cocoa-INV-001";
const plaintext = new TextEncoder().encode(JSON.stringify({ marker: MARKER, invoice: "INV-001", amount: "100000.00", note: "fictional" }));
const buyer = generateSealKeys(), finA = generateSealKeys(), auditor = generateSealKeys(), outsider = generateSealKeys();
const exporterDsa = dsaKeygen(), otherDsa = dsaKeygen();
const EXPORTER = "0xbE6393dbAaD7B4985069655F333283304641f7a7" as const;
const OTHER = "0x104456304833B21508815998df2f8A35d0C7E888" as const;
const sender = { evm: EXPORTER, dsa: exporterDsa };

async function sealed(mode?: "hybrid" | "mlkem") {
  return sealDoc({ plaintext, purpose: "harbr/invoice", sender, mode,
    recipients: [buyer, finA, auditor].map((k) => ({ keys: mode === "mlkem" ? { mlkemPublicKey: k.mlkemPublicKey } : recipientOf(k) })) });
}
const code = async (p: Promise<unknown>) => p.then(() => "OK", (e) => (isHarbrSealError(e) ? e.code + (e.qoresealCode ? `/${e.qoresealCode}` : "") : String(e)));

describe("sealDoc / openDoc", () => {
  it("recipients open; mode defaults to hybrid when all have X25519", async () => {
    const d = await sealed();
    expect(d.mode).toBe("hybrid");
    expect(d.recipients).toBe(3);
    for (const k of [buyer, finA, auditor]) {
      const { plaintext: pt, meta } = await openDoc(d.container, k, { expectedSender: EXPORTER, expectedPurpose: "harbr/invoice" });
      expect(new TextDecoder().decode(pt)).toContain(MARKER);
      expect(meta.id).toBe(d.id);
    }
  });
  it("mlkem-only mode works and is reported", async () => {
    const d = await sealDoc({ plaintext, purpose: "harbr/invoice", sender, recipients: [{ keys: { mlkemPublicKey: buyer.mlkemPublicKey } }] });
    expect(d.mode).toBe("mlkem");
    expect(new TextDecoder().decode((await openDoc(d.container, buyer)).plaintext)).toContain(MARKER);
  });
  it("non-recipient open fails (NOT_A_RECIPIENT)", async () => {
    const d = await sealed();
    expect(await code(openDoc(d.container, outsider))).toBe("OPEN_FAILED/NOT_A_RECIPIENT");
  });
  it("plaintext never appears in the container", async () => {
    const d = await sealed();
    expect(Buffer.from(d.container).includes(Buffer.from(MARKER))).toBe(false);
    expect(Buffer.from(d.container).includes(Buffer.from("INV-001"))).toBe(false);
  });
  it("id is sha256 of the container", async () => {
    const d = await sealed();
    expect(d.id).toBe(containerId(d.container));
    expect(d.containerBytes).toBe(d.container.length);
  });
});

describe("tampering", () => {
  it("tampered ciphertext: signature check fails first", async () => {
    const d = await sealed();
    const t = d.container.slice(); t[t.length - 3]! ^= 1;
    expect(await code(openDoc(t, buyer))).toBe("BAD_SIGNATURE");
  });
  it("tampered ciphertext with a fresh valid signature still fails to decrypt", async () => {
    const d = await sealed();
    const c = parseContainer(d.container);
    const env = c.envelope.slice(); env[env.length - 3]! ^= 1;
    const resigned = signEnvelope(env, { purpose: c.purpose, sender: EXPORTER, dsa: exporterDsa });
    expect(await code(openDoc(resigned, buyer))).toBe("OPEN_FAILED/DECRYPTION_FAILED");
  });
  it("a changed byte anywhere in the container never verifies", async () => {
    const d = await sealed();
    // sample positions across header, purpose, sender, pubkey, signature, length and envelope
    const positions = [0, 4, 6, 8, 20, 30, 40, 2000, 3000, 6000, 7300, d.container.length - 1];
    for (const p of positions) {
      const t = d.container.slice(); t[p]! ^= 0x01;
      const r = await code(verifyEnvelope(t));
      expect(r, `byte ${p}`).not.toBe("OK");
    }
  });
  it("signature by another key over the same envelope fails the registered-key check", async () => {
    const d = await sealed();
    const c = parseContainer(d.container);
    const forged = signEnvelope(c.envelope, { purpose: c.purpose, sender: EXPORTER, dsa: otherDsa });
    expect(await code(verifyEnvelope(forged))).toBe("OK"); // self-consistent...
    const registeredKey = async () => exporterDsa.publicKey; // ...but not the exporter's on-chain key
    expect(await code(verifyEnvelope(forged, { registeredKey }))).toBe("KEY_MISMATCH");
    expect(await code(verifyEnvelope(d.container, { registeredKey }))).toBe("OK");
    expect(await code(verifyEnvelope(d.container, { registeredKey: async () => undefined }))).toBe("KEY_NOT_REGISTERED");
  });
  it("wrong expected sender / purpose are refused", async () => {
    const d = await sealed();
    expect(await code(verifyEnvelope(d.container, { expectedSender: OTHER }))).toBe("WRONG_SENDER");
    expect(await code(verifyEnvelope(d.container, { expectedPurpose: "harbr/offer" }))).toBe("INVALID_ARGUMENT");
  });
  it("relabelled purpose breaks the signature (purpose is signed)", async () => {
    const d = await sealed();
    const c = parseContainer(d.container);
    const relabelled = encodeContainer({ ...c, purpose: "harbr/offerX" });
    expect(await code(verifyEnvelope(relabelled))).toBe("BAD_SIGNATURE");
  });
});

describe("container format", () => {
  it("non-containers are rejected with stable codes", async () => {
    expect(await code(verifyEnvelope(new Uint8Array([1, 2, 3])))).toBe("NOT_HARBR_CONTAINER");
    expect(await code(verifyEnvelope(new TextEncoder().encode("{\"invoice\":\"plaintext\"}")))).toBe("NOT_HARBR_CONTAINER");
    const d = await sealed();
    expect(await code(verifyEnvelope(d.container.subarray(0, 100)))).toBe("MALFORMED_CONTAINER");
    const extra = new Uint8Array(d.container.length + 1); extra.set(d.container);
    expect(await code(verifyEnvelope(extra))).toBe("MALFORMED_CONTAINER");
  });
  it("a bare QoreSeal envelope (unsigned) is not a container", async () => {
    const env = seal({ chainId: SEAL_CHAIN_ID, purpose: "harbr/invoice", plaintext, recipients: [recipientOf(buyer)] });
    expect(await code(verifyEnvelope(env))).toBe("NOT_HARBR_CONTAINER");
  });
  it("signEnvelope refuses non-envelope bytes (nothing plaintext gets signed and shipped)", () => {
    expect(() => signEnvelope(plaintext, { purpose: "harbr/invoice", sender: EXPORTER, dsa: exporterDsa })).toThrow(/QoreSeal envelope/);
  });
  it("round-trips through encode/parse", async () => {
    const d = await sealed();
    const c = parseContainer(d.container);
    expect(parseEnvelope(c.envelope).entries.length).toBe(3);
    expect(encodeContainer(c)).toEqual(d.container);
  });
});

describe("recipient cards (hybrid by address)", () => {
  it("a role's card verifies against its own keys", async () => {
    const m = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about"; // public BIP-39 vector
    const k = await roleKeys(m);
    const card = makeRecipientCard(k, new Date("2026-11-30T00:00:00Z"));
    expect(card.address).toBe(k.cosmos);
    const r = verifyRecipientCard({ card, chainId: SEAL_CHAIN_ID, pqPublicKey: k.dsa.publicKey, mlkemPublicKey: k.seal.mlkemPublicKey });
    expect(Buffer.from(r.x25519PublicKey!).equals(Buffer.from(k.seal.x25519PublicKey))).toBe(true);
  });
});
