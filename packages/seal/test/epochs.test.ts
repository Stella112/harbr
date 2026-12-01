// v3: auditor rotating group (epoch) keys with QoreSeal's EpochKeyManager / sealBatch (@qorechain/qoreseal 0.1.0
// dist/batch-*.d.ts: "removed members cannot read later epochs, new members cannot read earlier ones").
import { describe, it, expect } from "vitest";
import { generateSealKeys, recipientOf, EpochKeyManager, openEpochKey, sealBatch, type EpochKey } from "@qorechain/qoreseal";
import { dsaKeygen } from "@harbr/pq";
import { signEpochBatch, openEpochBatch, verifyEnvelope, isHarbrSealError, SEAL_CHAIN_ID, EPOCH_BATCH_PURPOSE } from "../src/index.js";

const PURPOSE = "harbr/auditor-epoch";
const sender = { evm: "0x00000000000000000000000000000000000000E1" as const, dsa: dsaKeygen() };
const totals = (n: number) => new TextEncoder().encode(JSON.stringify({ tier: "TOTALS", obligations: n }));
const code = (e: unknown) => (isHarbrSealError(e) ? e.code : String(e));

describe("auditor epoch keys", () => {
  const a = generateSealKeys();
  const b = generateSealKeys();
  const mgr = new EpochKeyManager({ chainId: SEAL_CHAIN_ID, purpose: PURPOSE, members: { AUDITOR: recipientOf(a), AUDITOR_B: recipientOf(b) } });
  const dist1 = mgr.distribution();
  const e1 = mgr.currentKey;
  const batch1 = signEpochBatch(sealBatch({ epochKey: e1, context: "harbr/totals", batchIndex: 0, data: totals(1) }).blob, { sender: sender.evm, dsa: sender.dsa });

  const rot = mgr.removeMember("AUDITOR_B");
  const e2 = mgr.currentKey;
  const batch2 = signEpochBatch(sealBatch({ epochKey: e2, context: "harbr/totals", batchIndex: 1, data: totals(2) }).blob, { sender: sender.evm, dsa: sender.dsa });

  it("both members open the epoch-1 key and read epoch-1 totals", async () => {
    for (const k of [a, b]) {
      const key = openEpochKey({ chainId: SEAL_CHAIN_ID, purpose: PURPOSE, envelope: dist1, keys: k });
      expect(key.epoch).toBe(e1.epoch);
      const r = await openEpochBatch(batch1, [key]);
      expect(JSON.parse(new TextDecoder().decode(r.plaintext)).obligations).toBe(1);
    }
  });

  it("after rotation the removed member cannot open the new key nor read epoch-2 totals", async () => {
    expect(rot.members).toEqual(["AUDITOR"]);
    expect(() => openEpochKey({ chainId: SEAL_CHAIN_ID, purpose: PURPOSE, envelope: rot.envelope!, keys: b })).toThrow();
    const oldKey: EpochKey = openEpochKey({ chainId: SEAL_CHAIN_ID, purpose: PURPOSE, envelope: dist1, keys: b });
    await expect(openEpochBatch(batch2, [oldKey])).rejects.toSatisfy((e) => code(e) === "OPEN_FAILED");
    const k2 = openEpochKey({ chainId: SEAL_CHAIN_ID, purpose: PURPOSE, envelope: rot.envelope!, keys: a });
    expect(k2.epoch).toBe(e2.epoch);
    const r = await openEpochBatch(batch2, [k2]);
    expect(JSON.parse(new TextDecoder().decode(r.plaintext)).obligations).toBe(2);
  });

  it("the vault-side check accepts a signed epoch batch and rejects a changed byte", async () => {
    const v = await verifyEnvelope(batch1);
    expect(v.purpose).toBe(EPOCH_BATCH_PURPOSE);
    expect(v.mode).toBe("epoch-batch");
    const bad = batch1.slice();
    bad[bad.length - 1] ^= 1;
    await expect(verifyEnvelope(bad)).rejects.toSatisfy((e) => code(e) === "BAD_SIGNATURE");
  });
});
