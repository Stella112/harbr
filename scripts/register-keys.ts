// P3 step 2: register (idempotently) every party's ML-DSA-87 and ML-KEM-1024 keys, then read all back.
// OUTSIDER deliberately gets no keys (demo scenario 2: a non-recipient). Prints public data only.
import { createPublicClient, http, parseAbi, bytesToHex } from "viem";
import { fetchKemKey } from "@qorechain/qoreseal/network";
import { PARTIES, keysOf, NET } from "./lib/env.ts";
import { ensureKeys } from "./lib/cosmos.ts";

const evm = createPublicClient({ transport: http(NET.evm, { timeout: 60_000, retryCount: 5 }) });
const statusAbi = parseAbi(["function pqcKeyStatus(address account) view returns (bool registered, uint8 algorithmId, bytes pubkey, bool possessionProven)"]);

const rows: Record<string, unknown>[] = [];
for (const role of [...PARTIES, "RELAYER"] as const) {
  const k = await keysOf(role);
  const r = await ensureKeys(k);
  const kem = await fetchKemKey({ rest: NET.rest, address: k.cosmos });
  const [registered, alg, pk, proven] = await evm.readContract({ address: "0x0000000000000000000000000000000000000a02", abi: statusAbi, functionName: "pqcKeyStatus", args: [k.evm] });
  rows.push({
    role, qor1: k.cosmos, evm: k.evm, ...r,
    kemBytes: kem.publicKey?.length, kemMatches: kem.publicKey ? bytesToHex(kem.publicKey) === bytesToHex(k.seal.mlkemPublicKey) : false,
    dsaRegistered: registered, alg, dsaMatches: pk === bytesToHex(k.dsa.publicKey), possessionProven: proven,
  });
  console.log(JSON.stringify(rows.at(-1)));
}
const ok = rows.every((r) => r.kemMatches && r.dsaMatches && r.possessionProven && r.alg === 1);
console.log(ok ? "ALL KEYS OK" : "KEY CHECK FAILED");
process.exit(ok ? 0 : 1);
