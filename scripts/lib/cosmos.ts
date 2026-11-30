// Cosmos-lane sends from a unified eth-native account, hybrid-signed (classical + ML-DSA-87).
// Sources: @qorechain/sdk 0.14.0 README ("Send a transfer", "Unified eth-native wallet") and dist d.ts
// (EthNativeSigner, buildRegisterPqcKeyMsg, signProofOfPossession, msg.pqc.registerKemKey). Proven in spike S4.
import { StargateClient } from "@cosmjs/stargate";
import { EthNativeSigner, deriveUnifiedAccount, buildRegisterPqcKeyMsg, signProofOfPossession, msg } from "@qorechain/sdk";
import { fetchKemKey } from "@qorechain/qoreseal/network";
import { hexToBytes, bytesToHex } from "viem";
import type { RoleKeys } from "@harbr/pq";
import { NET, sleep } from "./env.ts";

type Unified = Awaited<ReturnType<typeof deriveUnifiedAccount>>;

/** EthNativeSigner wants the SDK's UnifiedAccount shape; rebuild it from our RoleKeys. */
function unified(k: RoleKeys): Unified {
  return {
    cosmos: k.cosmos, evm: k.evm, svm: "", addressBytes: hexToBytes(k.evm),
    privateKey: k.evmPrivateKey, publicKey: k.evmPublicKey, pqc: { publicKey: k.dsa.publicKey, secretKey: k.dsa.secretKey },
  } as Unified;
}

export async function getJson(path: string): Promise<any> {
  const r = await fetch(NET.rest + path);
  return r.json();
}

export async function authInfo(addr: string) {
  const j = await getJson(`/cosmos/auth/v1beta1/accounts/${addr}`);
  const a = j.account?.base_account ?? j.account;
  if (!a) throw new Error(`account ${addr} not found`);
  return { accountNumber: BigInt(a.account_number), sequence: BigInt(a.sequence) };
}

// 0.2 uqor/gas: docs example `--gas 400000 --fees 80000uqor` (evm-window-reference); floor 0.1 (sdk).
export const fee = (gas: number) => ({ amount: [{ denom: "uqor", amount: String(Math.ceil(gas * 0.2)) }], gas: String(gas) });

export async function cosmosSend(k: RoleKeys, messages: any[], opts: { classical?: boolean; gas?: number; memo?: string } = {}) {
  const signer = new EthNativeSigner(unified(k), { signMode: opts.classical ? "classical" : "hybrid", rest: NET.rest });
  const client = await StargateClient.connect(NET.rpc);
  try {
    const { accountNumber, sequence } = await authInfo(k.cosmos);
    const res = await signer.signAndBroadcast(client, {
      chainId: NET.cosmosChainId, accountNumber, sequence, messages, fee: fee(opts.gas ?? 600_000), memo: opts.memo ?? "harbr",
    });
    if (res.code !== 0) throw new Error(`tx ${res.transactionHash} failed code ${res.code}: ${res.rawLog}`);
    await sleep(2500); // let the next read see the new sequence
    return { txHash: res.transactionHash, height: res.height, gasUsed: res.gasUsed?.toString() };
  } finally {
    client.disconnect();
  }
}

export async function pqcAccount(addr: string): Promise<{ found: boolean; publicKeyHex?: string; possessionProven?: boolean }> {
  const j = await getJson(`/qorechain/pqc/v1/account/${addr}`);
  if (!j.found) return { found: false };
  return { found: true, publicKeyHex: bytesToHex(Uint8Array.from(atob(j.account.public_key), (c) => c.charCodeAt(0))), possessionProven: j.account.possession_proven };
}

/** Idempotent: registers the ML-DSA-87 key (classical bootstrap + proof of possession) and the ML-KEM-1024 key. */
export async function ensureKeys(k: RoleKeys) {
  const out: { pqcTx?: string; kemTx?: string; pqc: string; kem: string } = { pqc: "already", kem: "already" };
  const pq = await pqcAccount(k.cosmos);
  if (!pq.found) {
    const pop = signProofOfPossession({ chainId: NET.cosmosChainId, account: k.cosmos, algorithmId: 1, keypair: k.dsa });
    const m = buildRegisterPqcKeyMsg(k.cosmos, { pqcKeypair: k.dsa, ecdsaPubkey: hexToBytes(k.evmPublicKey), proofOfPossession: pop });
    out.pqcTx = (await cosmosSend(k, [m], { classical: true, gas: 800_000, memo: "harbr register ML-DSA-87" })).txHash;
    out.pqc = "registered";
  } else if (pq.publicKeyHex !== bytesToHex(k.dsa.publicKey)) {
    throw new Error(`${k.cosmos}: a different ML-DSA key is registered on chain`);
  }
  const kem = await fetchKemKey({ rest: NET.rest, address: k.cosmos }).catch(() => ({ registered: false }) as { registered: false });
  const same = kem.registered && "publicKey" in kem && bytesToHex(kem.publicKey!) === bytesToHex(k.seal.mlkemPublicKey);
  if (!same) {
    const m = msg.pqc.registerKemKey({ sender: k.cosmos, algorithmId: 2, publicKey: k.seal.mlkemPublicKey });
    out.kemTx = (await cosmosSend(k, [m], { gas: 800_000, memo: "harbr register ML-KEM-1024" })).txHash;
    out.kem = "registered";
  }
  return out;
}
