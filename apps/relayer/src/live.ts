// Live RelayerChain on QoreChain Diana, using the RELAYER operator key from the git-ignored .env.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Hex } from "viem";
import { roleKeys } from "@harbr/pq";
import {
  publicClient, fees, sendTx, withMargin, windowStatus, openWindow, windowValueUqor, decodeHarbrError, decodeHarbrEvents,
  RELAYED_TARGETS,
} from "@harbr/chain";
import type { RelayerChain } from "./server.js";

// Relayer window: max length (17,280 blocks ≈ 5 h on Diana, sdk README), 100 txs, value sized for 100 × 700k gas.
const WINDOW_BLOCKS = 17_280;
const WINDOW_TXS = 100;
const WINDOW_GAS_EACH = 700_000n;

function relayerMnemonic(): string {
  const env = readFileSync(resolve(import.meta.dirname, "../../../.env"), "utf8");
  const m = env.match(/^RELAYER_MNEMONIC="?([^"\r\n]+)"?/m);
  if (!m) throw new Error("RELAYER_MNEMONIC missing in .env");
  return m[1]!;
}

export async function liveChain(): Promise<RelayerChain> {
  const k = await roleKeys(relayerMnemonic());
  const revertData = async (to: Hex, data: Hex) => {
    try {
      await publicClient.call({ account: k.evm, to, data });
      return undefined;
    } catch (e: any) {
      return decodeHarbrError(e?.cause?.data ?? e?.data ?? e?.cause?.cause?.data) ?? String(e?.shortMessage ?? "revert").slice(0, 120);
    }
  };
  return {
    address: k.evm,
    allowedTargets: RELAYED_TARGETS,
    async simulate(to, data) {
      const err = await revertData(to, data);
      if (err) return { ok: false, error: err };
      return { ok: true, gas: withMargin(await publicClient.estimateGas({ account: k.evm, to, data })) };
    },
    send: (to, data, gas) => sendTx(k.evmPrivateKey, to, data, gas),
    decodeRevert: revertData,
    window: () => windowStatus(k.cosmos),
    async openWindow() {
      const { maxFeePerGas } = await fees();
      const r = await openWindow(k, {
        blocks: WINDOW_BLOCKS, maxTxs: WINDOW_TXS, allowedTargets: RELAYED_TARGETS,
        maxValueUqor: windowValueUqor(Array(WINDOW_TXS).fill(WINDOW_GAS_EACH), maxFeePerGas),
      });
      return { txHash: r.txHash };
    },
    maxFeePerGas: async () => (await fees()).maxFeePerGas,
    async receipt(hash) {
      const r = await publicClient.getTransactionReceipt({ hash });
      return { txHash: hash, status: r.status, block: r.blockNumber.toString(), gasUsed: r.gasUsed.toString(), to: r.to, events: decodeHarbrEvents(r.logs) };
    },
    balanceWei: () => publicClient.getBalance({ address: k.evm }),
  };
}
