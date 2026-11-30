// S4: register a role's ML-DSA-87 key (MsgRegisterPQCKeyV2, classical bootstrap + proof of possession) and its
// ML-KEM-1024 key (MsgRegisterKEMKey, hybrid-signed), then read both back:
//   REST /qorechain/pqc/v1/account/{addr}, REST /qorechain/pqc/v1/kem/{addr}, EVM pqcKeyStatus at 0x…0a02.
// Usage: npx tsx s4-register.ts RELAYER
import { buildRegisterPqcKeyMsg, signProofOfPossession, msg } from "@qorechain/sdk";
import { fetchKemKey } from "@qorechain/qoreseal/network";
import { deriveSealKeys } from "@qorechain/qoreseal";
import { createPublicClient, http, parseAbi } from "viem";
import { NET, mnemonicOf, type Role } from "./lib.ts";
import { account, getJson, send } from "./chain.ts";

const role = (process.argv[2] ?? "RELAYER") as Role;
const acct = await account(role);
const sealKeys = deriveSealKeys({ mnemonic: mnemonicOf(role), index: 0 });
const out: Record<string, unknown> = { role, address: acct.cosmos };

const pq0 = await getJson(`/qorechain/pqc/v1/account/${acct.cosmos}`);
if (!pq0.found) {
  const pop = signProofOfPossession({ chainId: NET.cosmosChainId, account: acct.cosmos, algorithmId: 1, keypair: acct.pqc });
  const m = buildRegisterPqcKeyMsg(acct.cosmos, {
    pqcKeypair: acct.pqc, ecdsaPubkey: Buffer.from(acct.publicKey.slice(2), "hex"), proofOfPossession: pop,
  });
  out.registerPqc = await send(acct, [m], { classical: true, gas: 800_000 });
  await new Promise((r) => setTimeout(r, 3000));
} else out.registerPqc = "already registered";

const kem0 = await fetchKemKey({ rest: NET.rest, address: acct.cosmos }).catch((e) => ({ registered: false, err: String(e) }));
const kemMatches = (k: any) => k.registered && Buffer.from(k.publicKey).equals(Buffer.from(sealKeys.mlkemPublicKey));
if (!kemMatches(kem0)) {
  const m = msg.pqc.registerKemKey({ sender: acct.cosmos, algorithmId: 2, publicKey: sealKeys.mlkemPublicKey });
  out.registerKem = await send(acct, [m], { gas: 800_000 });
  await new Promise((r) => setTimeout(r, 3000));
} else out.registerKem = "already registered (same key)";

const pq = await getJson(`/qorechain/pqc/v1/account/${acct.cosmos}`);
out.pqcRest = { found: pq.found, keys: Object.keys(pq.account ?? {}) };
const kem = await fetchKemKey({ rest: NET.rest, address: acct.cosmos });
const kemRaw = await getJson(`/qorechain/pqc/v1/kem/${acct.cosmos}`);
out.kemRawKeys = JSON.stringify(kemRaw).replace(/"public_key":"[^"]+"/, "\"public_key\":\"<omitted>\"").slice(0, 300);
out.kemRest = { registered: kem.registered, algorithm: kem.algorithmName, bytes: kem.publicKey?.length, height: kem.registeredHeight?.toString(), sameAsLocal: kemMatches(kem) };
const evm = createPublicClient({ transport: http(NET.evm) });
const [registered, algorithmId, pubkey, possessionProven] = await evm.readContract({
  address: "0x0000000000000000000000000000000000000a02",
  abi: parseAbi(["function pqcKeyStatus(address account) view returns (bool registered, uint8 algorithmId, bytes pubkey, bool possessionProven)"]),
  functionName: "pqcKeyStatus", args: [acct.evm as `0x${string}`],
});
out.pqcKeyStatusPrecompile = { registered, algorithmId, pubkeyBytes: (pubkey.length - 2) / 2,
  pubkeyMatchesLocal: pubkey.toLowerCase() === "0x" + Buffer.from(acct.pqc.publicKey).toString("hex"), possessionProven };
console.log(JSON.stringify(out, (_, v) => (typeof v === "bigint" ? v.toString() : v), 1));
