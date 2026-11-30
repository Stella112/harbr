// P3 step 6 / spike S11: convert faucet fUSD (bank denom erc20:0x9714…) into the ERC-20 the contracts use.
// MsgConvertCoin, cosmos/evm x/erc20 (chain module answers at /cosmos/evm/erc20/v1/params, enable_erc20: true).
// Proto (https://github.com/cosmos/evm/blob/main/proto/cosmos/evm/erc20/v1/tx.proto, read 2026-11-30):
//   message MsgConvertCoin { cosmos.base.v1beta1.Coin coin = 1; string receiver = 2; string sender = 3; }
//   Coin { string denom = 1; string amount = 2; }   package cosmos.evm.erc20.v1
// The SDK has no builder for it, so it is hand-encoded and registered in the signer's registry.
// Usage: tsx convert-fusd.ts [ROLE amountUnits]...   default: FIN_A 100 BUYER 100   (1 unit = 1e6 base)
import { parseAbi } from "viem";
import { qorechainRegistry, EthNativeSigner } from "@qorechain/sdk";
import { StargateClient } from "@cosmjs/stargate";
import { keysOf, NET, sleep, type Role } from "./lib/env.ts";
import { authInfo, fee } from "./lib/cosmos.ts";
import { pub } from "./lib/evm.ts";

export const MSG_CONVERT_COIN = "/cosmos.evm.erc20.v1.MsgConvertCoin";
const DENOM = `erc20:${NET.fusd}`;

// ---- minimal protobuf (proto3: wire type 2 = length-delimited) ----
const enc = new TextEncoder();
function varint(n: number): number[] {
  const out: number[] = [];
  while (n > 0x7f) (out.push((n & 0x7f) | 0x80), (n >>>= 7));
  out.push(n);
  return out;
}
const ld = (field: number, bytes: Uint8Array) => [...varint((field << 3) | 2), ...varint(bytes.length), ...bytes];
const str = (field: number, s: string) => (s ? ld(field, enc.encode(s)) : []);
interface MsgConvertCoin { coin: { denom: string; amount: string }; receiver: string; sender: string }
const MsgConvertCoinType = {
  encode(m: MsgConvertCoin) {
    const coin = Uint8Array.from([...str(1, m.coin.denom), ...str(2, m.coin.amount)]);
    const bytes = Uint8Array.from([...ld(1, coin), ...str(2, m.receiver), ...str(3, m.sender)]);
    return { finish: () => bytes };
  },
  decode(): MsgConvertCoin { throw new Error("decode not needed"); },
  fromPartial: (m: MsgConvertCoin) => m,
};

const balanceOf = (a: `0x${string}`) =>
  pub.readContract({ address: NET.fusd, abi: parseAbi(["function balanceOf(address) view returns (uint256)"]), functionName: "balanceOf", args: [a] });

const args = process.argv.slice(2);
const plan: [Role, number][] = args.length ? Array.from({ length: args.length / 2 }, (_, i) => [args[2 * i] as Role, Number(args[2 * i + 1])]) : [["FIN_A", 100], ["BUYER", 100]];
const registry = qorechainRegistry([[MSG_CONVERT_COIN, MsgConvertCoinType as any]]);
let ok = true;
for (const [role, units] of plan) {
  const k = await keysOf(role);
  const before = await balanceOf(k.evm);
  const signer = new EthNativeSigner(
    { cosmos: k.cosmos, evm: k.evm, svm: "", addressBytes: new Uint8Array(20), privateKey: k.evmPrivateKey, publicKey: k.evmPublicKey, pqc: { publicKey: k.dsa.publicKey, secretKey: k.dsa.secretKey } } as any,
    { registry, rest: NET.rest },
  );
  const client = await StargateClient.connect(NET.rpc);
  const { accountNumber, sequence } = await authInfo(k.cosmos);
  const amount = String(BigInt(units) * 1_000_000n);
  const res = await signer.signAndBroadcast(client, {
    chainId: NET.cosmosChainId, accountNumber, sequence, fee: fee(400_000), memo: "harbr convert fUSD to ERC-20",
    messages: [{ typeUrl: MSG_CONVERT_COIN, value: { coin: { denom: DENOM, amount }, receiver: k.evm, sender: k.cosmos } }],
  });
  client.disconnect();
  await sleep(3000);
  const after = await balanceOf(k.evm);
  const row = { role, txHash: res.transactionHash, code: res.code, rawLog: res.code ? res.rawLog : undefined, erc20Before: before.toString(), erc20After: after.toString() };
  console.log(JSON.stringify(row));
  ok &&= res.code === 0 && after - before === BigInt(amount);
}
console.log(ok ? "CONVERT OK" : "CONVERT FAILED");
process.exit(ok ? 0 : 1);
