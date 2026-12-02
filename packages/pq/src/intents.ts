// HARBR intents: the single source of truth for every message an ML-DSA-87 key signs and a contract verifies.
// Field lists follow the prompt §4 contract table plus nonce/deadline (PQAuth). The Solidity typehash
// constants in contracts/src MUST use these exact strings; fixtures/vectors.json + a forge test enforce it.
import { keccak256, stringToHex, type Hex } from "viem";

export const INTENT_TYPES = {
  // v2 (change order 8.2.2): validUntil — bindings expire; clients refuse to seal to an expired key.
  BindKey:
    "BindKey(address party,bytes32 kemKeyHash,bytes32 dsaPubkeyHash,uint64 validUntil,uint256 nonce,uint64 deadline)",
  // v4: invoiceKey (seller, buyer, number; no amount) and irnHash get their own uniqueness checks (split invoices).
  RegisterObligation:
    "RegisterObligation(bytes32 fingerprint,bytes32 invoiceKey,bytes32 irnHash,address exporter,address buyer,address carrier,uint256 amount,uint64 dueDate,bytes32 docHash,uint256 nonce,uint64 deadline)",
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
  // ---- v2 (change orders 8 and 9) ----
  // 9.2 CreditHistory: the exporter logs that it sealed its history pack to a lender (consent on chain).
  ShareHistory: "ShareHistory(address exporter,address lender,bytes32 packHash,uint256 nonce,uint64 deadline)",
  // 9.3 BuyerProgram: buyer AND financier (or pool manager) sign this same message; both nonces are inside it.
  CreateProgram:
    "CreateProgram(bytes32 programId,address buyer,address financier,uint16 rateBpsPerYear,uint256 programLimit,uint16 maxTenorDays,bytes32 termsHash,uint256 buyerNonce,uint256 financierNonce,uint64 deadline)",
  // idsHash = keccak256(abi.encodePacked(uint256[] obligationIds))
  ApprovePayables: "ApprovePayables(bytes32 programId,bytes32 idsHash,address buyer,uint256 nonce,uint64 deadline)",
  RequestEarlyPayment:
    "RequestEarlyPayment(uint256 obligationId,bytes32 programId,address supplier,uint256 nonce,uint64 deadline)",
  // 9.4 HarbrPoolVault committee: 2 of 3 sign the same message; riskNonce is the pool's proposal counter.
  // buyersHash = keccak256(abi.encode(address[] buyers, bool[] allowed))
  // v4: the committee approves carriers for pool lending (2 distinct members; shares riskNonce with SetRisk).
  SetCarriers: "SetCarriers(bytes32 carriersHash,uint256 riskNonce,uint64 deadline)",
  SetRisk:
    "SetRisk(uint256 maxPerExporter,uint256 maxPerBuyer,uint256 maxSingle,bytes32 buyersHash,uint256 riskNonce,uint64 deadline)",
  // 8.2.1 DisclosureLog: kind 1 FULL, 2 SUMMARY, 3 TOTALS, 4 FULL_ON_REQUEST (requestId != 0 only for 4).
  Disclose:
    "Disclose(uint256 obligationId,address from,address to,bytes32 envelopeHash,uint8 kind,uint256 requestId,uint256 nonce,uint64 deadline)",
  RequestFullPack: "RequestFullPack(uint256 obligationId,address requester,bytes32 reasonHash,uint256 nonce,uint64 deadline)",
  // ---- v3 (description 5.9; change orders 9.5, 9.6) ----
  ConfirmDelivery:
    "ConfirmDelivery(uint256 obligationId,bytes32 fingerprint,bytes32 podHash,address carrier,uint256 nonce,uint64 deadline)",
  // seller (exporter) AND buyer sign the same message; both nonces inside it
  IssueCreditNote:
    "IssueCreditNote(uint256 obligationId,uint256 amount,bytes32 reasonHash,uint256 sellerNonce,uint256 buyerNonce,uint64 deadline)",
  // outcome 1 = resume (back to the pre-dispute state, face − amountAdjust), 2 = cancel
  ResolveDispute:
    "ResolveDispute(uint256 obligationId,uint8 outcome,uint256 amountAdjust,bytes32 resolutionHash,uint256 sellerNonce,uint256 buyerNonce,uint64 deadline)",
  // revealsHash = keccak256(abi.encode(Reveal[] {offerId, rateBps, feeBps, maxAmount, salt, shareBps}))
  AcceptSyndicate: "AcceptSyndicate(uint256 obligationId,bytes32 revealsHash,address exporter,uint256 nonce,uint64 deadline)",
  // ---- v5 (Q-Day drill W1): token moves authorised by ML-DSA-87, so holders never open an EVM window ----
  // HarbrTestUSD.receiveWithPQAuth: `to` is the receiving HARBR contract (it must be the caller), `purpose` binds the
  // signature to one action (CollateralController/BuyerProgram FUND_PURPOSE, Lockbox.payPurpose(id), pool DEPOSIT_PURPOSE).
  // Signed against the token's address; four names, one struct.
  FundCredit: "ReceiveWithAuthorization(address from,address to,uint256 value,bytes32 purpose,uint256 nonce,uint64 deadline)",
  FundProgram: "ReceiveWithAuthorization(address from,address to,uint256 value,bytes32 purpose,uint256 nonce,uint64 deadline)",
  PayInvoice: "ReceiveWithAuthorization(address from,address to,uint256 value,bytes32 purpose,uint256 nonce,uint64 deadline)",
  PoolDeposit: "ReceiveWithAuthorization(address from,address to,uint256 value,bytes32 purpose,uint256 nonce,uint64 deadline)",
  TokenTransfer: "TokenTransfer(address from,address to,uint256 value,uint256 nonce,uint64 deadline)",
  PoolRedeem: "PoolRedeem(address owner,uint256 shares,uint256 nonce,uint64 deadline)",
  // erc3643/src/MultisigAgent.sol: 2 of 3 committee members sign the same exact agent call; dataHash = keccak256(calldata)
  AgentCall: "AgentCall(address target,bytes32 dataHash,uint256 agentNonce,uint64 deadline)",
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
