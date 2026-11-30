// S1: ML-DSA-87 keygen/sign/verify with @qorechain/pqc 0.2.3 (prompt §5 S1; package name: OPEN_QUESTIONS Q1).
// Also checks the role identity key from @qorechain/sdk deriveUnifiedAccount() is the same scheme.
import { mldsa87, VERSION } from "@qorechain/pqc";
import { deriveUnifiedAccount, ML_DSA_87_SIGNATURE_LENGTH, ML_DSA_87_PUBLIC_KEY_LENGTH } from "@qorechain/sdk";
import { mnemonicOf } from "./lib.ts";

const msg = new TextEncoder().encode("HARBR S1 spike");
const kp = mldsa87.keygen();
const sig = mldsa87.sign(kp.secretKey, msg);
const ok = mldsa87.verify(kp.publicKey, msg, sig);
const tampered = Uint8Array.from(msg); tampered[0] ^= 1;
const badMsg = mldsa87.verify(kp.publicKey, tampered, sig);
const sig2 = Uint8Array.from(sig); sig2[100] ^= 1;
const badSig = mldsa87.verify(kp.publicKey, msg, sig2);
const deterministic = Buffer.from(mldsa87.sign(kp.secretKey, msg)).equals(Buffer.from(sig));

// role key from the SDK verifies with @qorechain/pqc
const acct = await deriveUnifiedAccount(mnemonicOf("EXPORTER"));
const roleOk = mldsa87.verify(acct.pqc.publicKey, msg, mldsa87.sign(acct.pqc.secretKey, msg));

console.log(JSON.stringify({
  pqcVersion: VERSION, scheme: mldsa87.name,
  pk: kp.publicKey.length, sk: kp.secretKey.length, sig: sig.length,
  sdkConst: { sig: ML_DSA_87_SIGNATURE_LENGTH, pk: ML_DSA_87_PUBLIC_KEY_LENGTH },
  verifyGood: ok, verifyTamperedMsg: badMsg, verifyTamperedSig: badSig,
  deterministicByDefault: deterministic, sdkRoleKeyVerifies: roleOk,
}, null, 1));
if (!ok || badMsg || badSig || !roleOk || sig.length !== 4627) process.exit(1);
