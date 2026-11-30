// S5 (on-chain half): sealToAddresses resolves BUYER and FIN_A ML-KEM-1024 keys from
// /qorechain/pqc/v1/kem/{address} (registered in S4), mode "mlkem" (recipient cards come in P3 for hybrid).
// Each opens with its own mnemonic-derived keys; OUTSIDER fails; an unregistered address is refused.
import { open, deriveSealKeys, isQoreSealError } from "@qorechain/qoreseal";
import { sealToAddresses } from "@qorechain/qoreseal/network";
import { NET, mnemonicOf, type Role } from "./lib.ts";
import { account } from "./chain.ts";

const chainId = NET.cosmosChainId, purpose = "harbr-invoice";
const pt = new TextEncoder().encode("fictional cocoa invoice INV-001 (S5 on-chain spike)");
const [buyer, finA, outsider] = await Promise.all([account("BUYER"), account("FIN_A"), account("OUTSIDER")]);
const env = await sealToAddresses({ rest: NET.rest, chainId, purpose, mode: "mlkem", plaintext: pt,
  recipients: [{ address: buyer.cosmos }, { address: finA.evm }] }); // one qor1, one 0x: both accepted per d.ts
const tryOpen = (r: Role) => { try { return Buffer.from(open({ chainId, purpose, envelope: env, keys: deriveSealKeys({ mnemonic: mnemonicOf(r) }) })).equals(Buffer.from(pt)) ? "OK" : "WRONG"; }
  catch (e) { return isQoreSealError(e) ? `ERR ${e.code}` : String(e); } };
let unregistered = "";
try { await sealToAddresses({ rest: NET.rest, chainId, purpose, mode: "mlkem", plaintext: pt, recipients: [{ address: outsider.cosmos }] }); unregistered = "SEALED?!"; }
catch (e) { unregistered = isQoreSealError(e) ? `ERR ${e.code}` : String(e); }
console.log(JSON.stringify({ envelopeBytes: env.length, buyer: tryOpen("BUYER"), finA: tryOpen("FIN_A"), outsider: tryOpen("OUTSIDER"), sealToUnregistered: unregistered }, null, 1));
