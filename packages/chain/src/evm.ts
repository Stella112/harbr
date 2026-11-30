// EVM lane helpers. Facts (BUILD_LOG / OPEN_QUESTIONS):
//  - every EVM sender needs a registered PQC key + an open authorisation window (sdk README);
//  - window max_value is charged gasLimit × maxFeePerGas per tx; viem's default fee cap (~2× base) wastes it (P3);
//  - the chain bills ≥ 50% of the gas limit (Q6), so limits must be tight;
//  - failing calls sent without simulation are mined as reverted txs with hashes (P3 live test).
import { createPublicClient, createWalletClient, http, defineChain, getAddress, type Hex, type PublicClient, type Chain, type WalletClient, type Account, type Transport } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { NET, WEI_PER_UQOR } from "./net.js";

export const diana: Chain = defineChain({
  id: NET.chainId,
  name: "QoreChain Diana",
  nativeCurrency: { name: "QOR", symbol: "QOR", decimals: 18 },
  rpcUrls: { default: { http: [NET.evm] } },
});

const transport = () => http(NET.evm, { timeout: 60_000, retryCount: 5, retryDelay: 1500 });
export const publicClient: PublicClient = createPublicClient({ chain: diana, transport: transport() }) as PublicClient;

export function walletFor(privateKey: Hex): WalletClient<Transport, Chain, Account> {
  return createWalletClient({ chain: diana, transport: transport(), account: privateKeyToAccount(privateKey) }) as WalletClient<Transport, Chain, Account>;
}

export async function fees(pc: PublicClient = publicClient) {
  const gp = await pc.getGasPrice(); // 112.5 gwei on Diana
  return { maxFeePerGas: (gp * 11n) / 10n, maxPriorityFeePerGas: 0n };
}

/** Window max_value (uqor) for txs with these gas limits at `maxFeePerGas`, +25% headroom. */
export function windowValueUqor(gasLimits: bigint[], maxFeePerGas: bigint): bigint {
  const wei = gasLimits.reduce((s, g) => s + g * maxFeePerGas, 0n);
  return (wei * 125n) / 100n / WEI_PER_UQOR + 1n;
}

export interface SentTx {
  txHash: Hex;
  status: "success" | "reverted";
  gasUsed: string;
  block: string;
}

/** Send to a contract with an explicit gas limit and real fee caps (no simulation: reverts are mined). */
export async function sendTx(privateKey: Hex, to: Hex, data: Hex, gas: bigint, pc: PublicClient = publicClient): Promise<SentTx> {
  const w = walletFor(privateKey);
  const nonce = await pc.getTransactionCount({ address: w.account.address, blockTag: "pending" });
  const hash = await w.sendTransaction({ to: getAddress(to), data, gas, nonce, ...(await fees(pc)) } as never);
  const r = await pc.waitForTransactionReceipt({ hash, timeout: 120_000 });
  return { txHash: hash, status: r.status, gasUsed: r.gasUsed.toString(), block: r.blockNumber.toString() };
}

export const withMargin = (est: bigint) => (est * 12n) / 10n;
