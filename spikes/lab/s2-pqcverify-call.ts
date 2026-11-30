// S2 (eth_call half): call the live pqcVerify precompile at 0x…0a01 on chain 9800 with a good and a tampered
// ML-DSA-87 signature, and estimate gas. ABI source: docs.qorechain.io/developer-guide/evm-precompiles (IQorePQC.sol):
//   function pqcVerify(bytes pubkey, bytes signature, bytes message) external view returns (bool valid)
// The PQProbe.sol deploy half needs a funded key + EVM window (pending faucet).
import { createPublicClient, http, encodeFunctionData, decodeFunctionResult, parseAbi, toHex } from "viem";
import { mldsa87 } from "@qorechain/pqc";
import { deriveUnifiedAccount } from "@qorechain/sdk";
import { NET, mnemonicOf } from "./lib.ts";

const abi = parseAbi(["function pqcVerify(bytes pubkey, bytes signature, bytes message) view returns (bool valid)"]);
const PQC_VERIFY = "0x0000000000000000000000000000000000000a01" as const;
const client = createPublicClient({ transport: http(NET.evm) });
const acct = await deriveUnifiedAccount(mnemonicOf("EXPORTER"));
const msg = new Uint8Array(32).fill(7); // a 32-byte digest, as HARBR signs (S10)
const sig = mldsa87.sign(acct.pqc.secretKey, msg);
const call = async (pk: Uint8Array, s: Uint8Array, m: Uint8Array) => {
  const data = encodeFunctionData({ abi, functionName: "pqcVerify", args: [toHex(pk), toHex(s), toHex(m)] });
  const raw = await client.call({ to: PQC_VERIFY, data });
  const gas = await client.estimateGas({ to: PQC_VERIFY, data, account: acct.evm as `0x${string}` }).catch((e) => `estimate failed: ${e.shortMessage ?? e}`);
  return { raw: raw.data?.slice(0, 66), result: raw.data && raw.data !== "0x" ? decodeFunctionResult({ abi, functionName: "pqcVerify", data: raw.data }) : "EMPTY (0x)", gas: String(gas), calldataBytes: (data.length - 2) / 2 };
};
const badMsg = Uint8Array.from(msg); badMsg[0] ^= 1;
const badSig = Uint8Array.from(sig); badSig[10] ^= 1;
const other = await deriveUnifiedAccount(mnemonicOf("BUYER"));
console.log(JSON.stringify({
  good: await call(acct.pqc.publicKey, sig, msg),
  tamperedMsg: await call(acct.pqc.publicKey, sig, badMsg),
  tamperedSig: await call(acct.pqc.publicKey, badSig, msg),
  wrongKey: await call(other.pqc.publicKey, sig, msg),
}, null, 1));
