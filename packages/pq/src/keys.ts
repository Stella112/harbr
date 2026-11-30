// Role keys from one BIP-39 mnemonic (Phase 0 keys-gen spike):
//   eth_secp256k1 m/44'/60'/0'/0/0 -> one 20-byte account as qor1... and 0x... (@qorechain/sdk deriveUnifiedAccount)
//   ML-DSA-87 identity key -> deriveUnifiedAccount().pqc (registered with MsgRegisterPQCKeyV2 in spike S4)
//   ML-KEM-1024 + X25519 -> @qorechain/qoreseal deriveSealKeys({ mnemonic, index: 0 }) (MsgRegisterKEMKey, S4)
// Testnet demo only: the web app derives each demo role's keys in the browser, so decryption stays client-side.
import { deriveUnifiedAccount } from "@qorechain/sdk";
import { deriveSealKeys, type SealKeyPair } from "@qorechain/qoreseal";
import { keccak256, bytesToHex, type Hex } from "viem";
import type { DsaKeyPair } from "./sign.js";

export interface RoleKeys {
  cosmos: string;
  evm: Hex;
  /** 0x-prefixed 32-byte secp256k1 private key. Secret. */
  evmPrivateKey: Hex;
  /** 0x-prefixed 33-byte compressed secp256k1 public key. */
  evmPublicKey: Hex;
  dsa: DsaKeyPair;
  seal: SealKeyPair;
}

export async function roleKeys(mnemonic: string): Promise<RoleKeys> {
  const a = await deriveUnifiedAccount(mnemonic);
  return {
    cosmos: a.cosmos,
    evm: a.evm as Hex,
    evmPrivateKey: a.privateKey as Hex,
    evmPublicKey: a.publicKey as Hex,
    dsa: { publicKey: a.pqc.publicKey, secretKey: a.pqc.secretKey },
    seal: deriveSealKeys({ mnemonic, index: 0 }),
  };
}

/** keccak256 of the raw ML-KEM-1024 public key: the `kemKeyHash` bound in KeyBinding. */
export const kemKeyHash = (mlkemPublicKey: Uint8Array): Hex => keccak256(bytesToHex(mlkemPublicKey));
/** keccak256 of the raw ML-DSA-87 public key: the `dsaPubkeyHash` in BindKey. */
export const dsaPubkeyHash = (publicKey: Uint8Array): Hex => keccak256(bytesToHex(publicKey));
