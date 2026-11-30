// HARBR intents: the single source of truth for every message an ML-DSA-87 key signs and a contract verifies.
// Field lists follow the prompt §4 contract table plus nonce/deadline (PQAuth). The Solidity typehash
// constants in contracts/src MUST use these exact strings; fixtures/vectors.json + a forge test enforce it.
import { keccak256, stringToHex, type Hex } from "viem";

export const INTENT_TYPES = {
  BindKey: "BindKey(address party,bytes32 kemKeyHash,bytes32 dsaPubkeyHash,uint256 nonce,uint64 deadline)",
  RegisterObligation:
    "RegisterObligation(bytes32 fingerprint,address exporter,address buyer,address carrier,uint256 amount,uint64 dueDate,bytes32 docHash,uint256 nonce,uint64 deadline)",
  ConfirmByBuyer:
    "ConfirmByBuyer(uint256 obligationId,bytes32 fingerprint,bytes32 docHash,address buyer,uint256 nonce,uint64 deadline)",
  ConfirmShipment:
    "ConfirmShipment(uint256 obligationId,bytes32 fingerprint,bytes32 blHash,address carrier,uint256 nonce,uint64 deadline)",
  MarkDisputed: "MarkDisputed(uint256 obligationId,address party,bytes32 reasonHash,uint256 nonce,uint64 deadline)",
  // termsHash = keccak256(abi.encode(obligationId, financier, maxAmount, rateBps, feeBps, salt)); terms travel sealed.
  PostOffer:
    "PostOffer(uint256 obligationId,bytes32 sealedOfferHash,bytes32 termsHash,address financier,uint256 nonce,uint64 deadline)",
  AcceptOffer:
    "AcceptOffer(uint256 obligationId,uint256 offerId,bytes32 termsHash,uint16 rateBps,uint16 feeBps,address exporter,uint256 nonce,uint64 deadline)",
  Draw: "Draw(address exporter,uint256 amount,address to,uint256 nonce,uint64 deadline)",
} as const;

export type IntentName = keyof typeof INTENT_TYPES;

export const INTENT_NAMES = Object.keys(INTENT_TYPES) as IntentName[];

/** Parsed `(type name)[]` of an intent's fields, in signing order. */
export function intentFields(name: IntentName): { type: string; name: string }[] {
  const s = INTENT_TYPES[name];
  const inner = s.slice(s.indexOf("(") + 1, -1);
  return inner.split(",").map((p) => {
    const [type, fname] = p.split(" ");
    return { type: type!, name: fname! };
  });
}

export function typehash(name: IntentName): Hex {
  return keccak256(stringToHex(INTENT_TYPES[name]));
}
