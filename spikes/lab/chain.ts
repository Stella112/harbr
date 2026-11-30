// Cosmos-lane helpers for spikes. Sources: @qorechain/sdk 0.14.0 README ("Send a transfer",
// "Unified eth-native wallet", "EVM authorisation window") and dist/index.d.ts (EthNativeSigner,
// buildRegisterPqcKeyMsg, signProofOfPossession, msg.pqc.*). Never prints secrets.
import { StargateClient } from "@cosmjs/stargate";
import { EthNativeSigner, deriveUnifiedAccount, type UnifiedAccount } from "@qorechain/sdk";
import { NET, mnemonicOf, type Role } from "./lib.ts";

export async function account(role: Role): Promise<UnifiedAccount> { return deriveUnifiedAccount(mnemonicOf(role)); }

export async function getJson(path: string): Promise<any> {
  const r = await fetch(NET.rest + path);
  return r.json();
}

export async function authInfo(addr: string) {
  const j = await getJson(`/cosmos/auth/v1beta1/accounts/${addr}`);
  const a = j.account?.base_account ?? j.account;
  if (!a) throw new Error(`account ${addr} not found: ${JSON.stringify(j).slice(0, 200)}`);
  return { accountNumber: BigInt(a.account_number), sequence: BigInt(a.sequence) };
}

// Gas price 0.2 uqor/gas: docs example `--gas 400000 --fees 80000uqor` (evm-window-reference); floor 0.1 (sdk MIN_GAS_PRICE_FLOOR_UQOR).
export function fee(gas: number) { return { amount: [{ denom: "uqor", amount: String(Math.ceil(gas * 0.2)) }], gas: String(gas) }; }

export async function send(acct: UnifiedAccount, messages: any[], opts: { classical?: boolean; gas?: number; memo?: string } = {}) {
  const signer = new EthNativeSigner(acct, { signMode: opts.classical ? "classical" : "hybrid", rest: NET.rest });
  const client = await StargateClient.connect(NET.rpc);
  const { accountNumber, sequence } = await authInfo(acct.cosmos);
  const res = await signer.signAndBroadcast(client, {
    chainId: NET.cosmosChainId, accountNumber, sequence, messages, fee: fee(opts.gas ?? 600_000), memo: opts.memo ?? "harbr-spike",
  });
  client.disconnect();
  return { txHash: res.transactionHash, code: res.code, height: res.height, gasUsed: res.gasUsed?.toString(), rawLog: res.code ? res.rawLog : undefined };
}
