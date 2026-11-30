// Build + sign HARBR intents client-side (ML-DSA-87 via @harbr/pq), using deployed addresses.
import { encodeFunctionData, type Hex } from "viem";
import { intentDigest, signDigest, kemKeyHash, dsaPubkeyHash, type RoleKeys } from "@harbr/pq";
import { NET } from "./env.ts";
import { pub } from "./evm.ts";
import { artifact, loadDeployments } from "./deployments.ts";

export function deployed() {
  const d = loadDeployments();
  if (!d) throw new Error("deployments/diana.json missing: run deploy:diana first");
  return d;
}

export const KB_ABI = artifact("KeyBinding").abi;

export async function chainDeadline(seconds = 3600): Promise<bigint> {
  const b = await pub.getBlock();
  return b.timestamp + BigInt(seconds);
}

export async function kbNonce(party: Hex): Promise<bigint> {
  return (await pub.readContract({ address: deployed().contracts.KeyBinding!.address, abi: KB_ABI, functionName: "nonces", args: [party] })) as bigint;
}

/** Signed KeyBinding.bind calldata for `k`. Overrides let the live test build tampered variants. */
export async function bindCalldata(k: RoleKeys, o: { nonce?: bigint; kemHash?: Hex; deadline?: bigint } = {}) {
  const kb = deployed().contracts.KeyBinding!.address;
  const nonce = o.nonce ?? (await kbNonce(k.evm));
  const deadline = o.deadline ?? (await chainDeadline());
  const kem = o.kemHash ?? kemKeyHash(k.seal.mlkemPublicKey);
  const digest = intentDigest(
    "BindKey",
    { party: k.evm, kemKeyHash: kem, dsaPubkeyHash: dsaPubkeyHash(k.dsa.publicKey), nonce, deadline },
    { chainId: NET.chainId, verifyingContract: kb },
  );
  const sig = signDigest(k.dsa.secretKey, digest); // client-side ML-DSA-87
  return {
    to: kb,
    digest,
    sig,
    data: (sig2: Hex = sig) => encodeFunctionData({ abi: KB_ABI, functionName: "bind", args: [k.evm, kem, nonce, Number(deadline), sig2] }),
  };
}
