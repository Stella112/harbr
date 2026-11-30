// Recipient cards for QoreSeal hybrid mode (ML-KEM-1024 + X25519). A card publishes the account's X25519 key,
// signed with its classical + ML-DSA-87 keys (QoreSign), and is checked against the on-chain ML-DSA key
// (/qorechain/pqc/v1/account) and ML-KEM key (/qorechain/pqc/v1/kem). Source: @qorechain/qoreseal 0.1.0 card d.ts.
import { signRecipientCard, type RecipientCard } from "@qorechain/qoreseal";
import { hexToBytes } from "viem";
import type { RoleKeys } from "@harbr/pq";
import { SEAL_CHAIN_ID } from "./seal.js";

export function makeRecipientCard(keys: RoleKeys, issuedAt?: Date): RecipientCard {
  return signRecipientCard({
    chainId: SEAL_CHAIN_ID,
    address: keys.cosmos,
    keys: keys.seal,
    // eth-native account key (unified account, m/44'/60'); QoreSign ClassicalKey {type, privateKey, publicKey}
    classicalKey: { type: "eth_secp256k1", privateKey: hexToBytes(keys.evmPrivateKey), publicKey: hexToBytes(keys.evmPublicKey) },
    pqKey: { secretKey: keys.dsa.secretKey },
    issuedAt,
  });
}
