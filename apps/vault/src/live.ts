// Live chain lookups for the vault (QoreChain Diana REST; paths verified in spike S4):
//   ML-DSA-87 key: GET /qorechain/pqc/v1/account/{qor1}   (bech32 only; 0x is refused by this endpoint)
//   ML-KEM-1024:   GET /qorechain/pqc/v1/kem/{qor1|0x}    (via @qorechain/qoreseal/network)
import { evmToQor } from "@qorechain/sdk";
import { fetchMlkemPublicKey } from "@qorechain/qoreseal/network";
import { registeredKeyFromChain } from "@harbr/seal";
import type { VaultOptions } from "./server.js";

export function liveLookups(rest: string): Pick<VaultOptions, "registeredKey" | "chainKeys"> {
  const byQor = registeredKeyFromChain(rest);
  return {
    registeredKey: registeredKeyFromChain(rest, (evm) => evmToQor(evm)),
    chainKeys: async (address) => {
      const pq = await byQor(address as `0x${string}`); // address is qor1 here; the REST path takes it as-is
      if (!pq) return undefined;
      try {
        return { pqPublicKey: pq, mlkemPublicKey: await fetchMlkemPublicKey({ rest, address }) };
      } catch {
        return undefined;
      }
    },
  };
}
