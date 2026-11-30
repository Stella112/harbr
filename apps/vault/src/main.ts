// Starts the vault against QoreChain Diana: senders' ML-DSA keys and recipients' ML-KEM keys are read from
// the chain REST API (paths verified in spike S4: /qorechain/pqc/v1/account/{qor1}, /qorechain/pqc/v1/kem/{addr}).
import { resolve } from "node:path";
import { evmToQor } from "@qorechain/sdk";
import { fetchMlkemPublicKey } from "@qorechain/qoreseal/network";
import { registeredKeyFromChain } from "@harbr/seal";
import { createVault } from "./server.js";

const rest = process.env.REST_API ?? "https://api-testnet.qore.host";
const port = Number(process.env.VAULT_PORT ?? 8787);
const storeDir = resolve(process.env.VAULT_STORE ?? resolve(import.meta.dirname, "../../../vault-store"));
const registeredKey = registeredKeyFromChain(rest, (evm) => evmToQor(evm));

const server = createVault({
  storeDir,
  registeredKey,
  chainKeys: async (address) => {
    const pq = await registeredKeyFromChain(rest)(address as `0x${string}`); // REST takes qor1 directly
    if (!pq) return undefined;
    try {
      return { pqPublicKey: pq, mlkemPublicKey: await fetchMlkemPublicKey({ rest, address }) };
    } catch {
      return undefined;
    }
  },
  corsOrigin: process.env.VAULT_CORS_ORIGIN ?? "*",
});
server.listen(port, () => console.log(JSON.stringify({ service: "harbr-vault", port, storeDir, rest })));
