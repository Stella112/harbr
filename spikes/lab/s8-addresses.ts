// S8 (offline half): qor1 <-> 0x mapping. Source: @qorechain/sdk 0.14.0 README "Unified eth-native wallet":
// one eth_secp256k1 key = one 20-byte identity rendered as qor1 (bech32) and 0x (EIP-55).
import { deriveUnifiedAccount, qorToEvm, evmToQor, qoreAddresses } from "@qorechain/sdk";
import { mnemonicOf } from "./lib.ts";

const a = await deriveUnifiedAccount(mnemonicOf("EXPORTER"));
const toEvm = qorToEvm(a.cosmos), toQor = evmToQor(a.evm);
const viaBytes = qoreAddresses({ evm: a.evm });
console.log(JSON.stringify({
  qor1: a.cosmos, evm: a.evm, qorToEvm: toEvm, evmToQor: toQor,
  bytes20: Buffer.from(a.addressBytes).toString("hex"),
  roundTrip: toEvm.toLowerCase() === a.evm.toLowerCase() && toQor === a.cosmos && viaBytes.cosmos === a.cosmos,
}, null, 1));
