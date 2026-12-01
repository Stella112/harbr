// Scenario 17 (description 5.9 / CLAUDE.md §8.5): auditor ROTATING GROUP (epoch) keys with QoreSeal's EpochKeyManager.
// The data owner (the exporter, in its own client) keeps the group's epoch keys. Epoch 1 = {AUDITOR, AUDITOR_B}; TOTALS
// for epoch 1 are encrypted under the epoch key (sealBatch). AUDITOR_B is removed → epoch 2 with a fresh key sealed to
// AUDITOR only; epoch-2 totals are unreadable to AUDITOR_B, which still reads epoch 1. Every epoch-key envelope and
// batch is an ML-DSA-signed HRBR container in the vault (ciphertext only). Browser-safe.
import { EpochKeyManager, openEpochKey, recipientOf, sealBatch } from "@qorechain/qoreseal";
import { signEnvelope, signEpochBatch, openEpochBatch, isHarbrSealError, SEAL_CHAIN_ID } from "@harbr/seal";
import { kemKeyHash } from "@harbr/pq";
import { publicClient, ADDRESSES, ABIS } from "@harbr/chain";
import type { Hex } from "viem";
import type { Ctx, Role } from "./flows.js";

const PURPOSE = "harbr/auditor-epoch";
const enc = (o: unknown) => new TextEncoder().encode(JSON.stringify(o));

async function upload(ctx: Ctx, container: Uint8Array): Promise<Hex> {
  const r = await fetch(`${ctx.vault}/v1/blob`, { method: "PUT", body: container as BodyInit });
  const j = await r.json();
  if (!r.ok) throw new Error(`vault refused: ${j.error}`);
  return j.id as Hex;
}
async function download(ctx: Ctx, id: Hex): Promise<Uint8Array> {
  const r = await fetch(`${ctx.vault}/v1/blob/${id}`);
  if (!r.ok) throw new Error(`vault ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}
const code = (e: unknown) => (isHarbrSealError(e) ? `${e.code}${e.qoresealCode ? ` / ${e.qoresealCode}` : ""}` : (e as Error).message);

/** A group member's ML-KEM key, only after checking it is the one bound (unexpired) to its ML-DSA identity on chain. */
async function boundRecipient(ctx: Ctx, role: Role) {
  const k = await ctx.keys(role);
  const ok = await publicClient.readContract({ address: ADDRESSES.KeyBinding, abi: ABIS.KeyBinding, functionName: "isBound", args: [k.evm, kemKeyHash(k.seal.mlkemPublicKey)] } as never);
  if (!ok) throw new Error(`refusing to add ${role} to the auditor group: no valid key binding`);
  return recipientOf(k.seal);
}

export async function scenario17(ctx: Ctx) {
  const owner = await ctx.keys("EXPORTER");
  const sender = { sender: owner.evm, dsa: owner.dsa };
  const mgr = new EpochKeyManager({
    chainId: SEAL_CHAIN_ID, purpose: PURPOSE,
    members: { AUDITOR: await boundRecipient(ctx, "AUDITOR"), AUDITOR_B: await boundRecipient(ctx, "AUDITOR_B") },
  });
  const epoch1 = mgr.epoch;
  const key1Id = await upload(ctx, signEnvelope(mgr.distribution(), { purpose: PURPOSE, ...sender }));
  const totals1Id = await upload(ctx, signEpochBatch(sealBatch({ epochKey: mgr.currentKey, context: "harbr/totals", batchIndex: 0, data: enc({ tier: "TOTALS", epoch: 1, obligations: 3, faceUsd: "250000.00", note: "fictional" }) }).blob, sender));

  const rot = mgr.removeMember("AUDITOR_B");
  const key2Id = await upload(ctx, signEnvelope(rot.envelope!, { purpose: PURPOSE, ...sender }));
  const totals2Id = await upload(ctx, signEpochBatch(sealBatch({ epochKey: mgr.currentKey, context: "harbr/totals", batchIndex: 1, data: enc({ tier: "TOTALS", epoch: 2, obligations: 5, faceUsd: "430000.00", note: "fictional" }) }).blob, sender));

  // each auditor, in its own client: fetch the epoch-key envelopes and the batches, open what it can
  const tryAs = async (role: Role) => {
    const keys = (await ctx.keys(role)).seal;
    const held = [];
    const out: Record<string, string> = {};
    for (const [label, id] of [["epoch-1 key", key1Id], ["epoch-2 key", key2Id]] as const) {
      try {
        held.push(openEpochKey({ chainId: SEAL_CHAIN_ID, purpose: PURPOSE, envelope: (await import("@harbr/seal")).parseContainer(await download(ctx, id)).envelope, keys }));
        out[label] = "opened";
      } catch (e) {
        out[label] = `✗ ${code(e)}`;
      }
    }
    for (const [label, id] of [["epoch-1 totals", totals1Id], ["epoch-2 totals", totals2Id]] as const) {
      try {
        const r = await openEpochBatch(await download(ctx, id), held);
        out[label] = `read: ${new TextDecoder().decode(r.plaintext)}`;
      } catch (e) {
        out[label] = `✗ ${code(e)}`;
      }
    }
    return out;
  };
  return { epoch1: epoch1.toString(), epoch2: rot.epoch.toString(), members2: rot.members, ids: { key1Id, totals1Id, key2Id, totals2Id }, AUDITOR: await tryAs("AUDITOR"), AUDITOR_B: await tryAs("AUDITOR_B") };
}
