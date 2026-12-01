# HARBR message formats

Everything below is enforced byte for byte in two languages and locked by tests:
- `packages/pq` + `packages/seal` (TypeScript, viem);
- `contracts/src` (Solidity 0.8.28).

The tests are `contracts/test/IntentVectors.t.sol`, `contracts/test/IntentTypehashes.t.sol`, `packages/pq/test` and `packages/seal/test`, with the shared vectors in `fixtures/intents.vectors.json`.

## 1. Signed intents (ML-DSA-87, checked on chain)

Every state-changing action is an *intent*. The acting party signs it with its **ML-DSA-87** key in its own client. A relayer submits it through a scoped EVM window. The contract never uses `msg.sender` for authorisation. Instead it:
- reads the signer's public key from the chain's `pqcKeyStatus` precompile (`0x…0a02`);
- requires `registered`, `algorithmId == 1` and `possessionProven`;
- verifies the signature with `pqcVerify` (`0x…0a01`).

An inactive precompile fails closed.

```
structHash = keccak256(abi.encode(TYPEHASH, field1, …, fieldN))
digest     = keccak256(abi.encode(keccak256("HARBR"), chainid, verifyingContract, TYPEHASH, structHash))
signature  = ML-DSA-87.sign(secretKey, digest)            // 4,627 bytes; public key 2,592 bytes
TYPEHASH   = keccak256(<type string below>)
```

Replay protection:
- **Single-signer intents** end with `nonce` and `deadline`. Nonces are sequential per signer per contract (`WrongNonce`), and `block.timestamp > deadline` reverts with `Expired`.
- **CreateProgram** has two signers. Both nonces are inside the one message, and each signer's nonce is consumed.
- **SetRisk** (2 of 3 committee) uses the pool's `riskNonce`.

| Intent | Contract | Type string |
|---|---|---|
| BindKey | KeyBinding | `BindKey(address party,bytes32 kemKeyHash,bytes32 dsaPubkeyHash,uint64 validUntil,uint256 nonce,uint64 deadline)` |
| RegisterObligation | ObligationRegistry | `RegisterObligation(bytes32 fingerprint,address exporter,address buyer,address carrier,uint256 amount,uint64 dueDate,bytes32 docHash,uint256 nonce,uint64 deadline)` |
| ConfirmShipment | ObligationRegistry | `ConfirmShipment(uint256 obligationId,bytes32 fingerprint,bytes32 blHash,address carrier,uint256 nonce,uint64 deadline)` |
| ConfirmByBuyer | ObligationRegistry | `ConfirmByBuyer(uint256 obligationId,bytes32 fingerprint,bytes32 docHash,address buyer,uint256 nonce,uint64 deadline)` |
| MarkDisputed | ObligationRegistry | `MarkDisputed(uint256 obligationId,address party,bytes32 reasonHash,uint256 nonce,uint64 deadline)` |
| PostOffer | OfferBook | `PostOffer(uint256 obligationId,bytes32 sealedOfferHash,bytes32 termsHash,address financier,uint256 nonce,uint64 deadline)` |
| AcceptOffer | OfferBook | `AcceptOffer(uint256 obligationId,uint256 offerId,bytes32 termsHash,uint16 rateBps,uint16 feeBps,address exporter,uint256 nonce,uint64 deadline)` |
| Draw | CollateralController | `Draw(address exporter,uint256 amount,address to,uint256 nonce,uint64 deadline)` |
| ShareHistory | CreditHistory | `ShareHistory(address exporter,address lender,bytes32 packHash,uint256 nonce,uint64 deadline)` |
| CreateProgram | BuyerProgram | `CreateProgram(bytes32 programId,address buyer,address financier,uint16 rateBpsPerYear,uint256 programLimit,uint16 maxTenorDays,bytes32 termsHash,uint256 buyerNonce,uint256 financierNonce,uint64 deadline)` |
| ApprovePayables | BuyerProgram | `ApprovePayables(bytes32 programId,bytes32 idsHash,address buyer,uint256 nonce,uint64 deadline)` |
| RequestEarlyPayment | BuyerProgram | `RequestEarlyPayment(uint256 obligationId,bytes32 programId,address supplier,uint256 nonce,uint64 deadline)` |
| SetRisk | HarbrPoolVault | `SetRisk(uint256 maxPerExporter,uint256 maxPerBuyer,uint256 maxSingle,bytes32 buyersHash,uint256 riskNonce,uint64 deadline)` |
| Disclose | DisclosureLog | `Disclose(uint256 obligationId,address from,address to,bytes32 envelopeHash,uint8 kind,uint256 requestId,uint256 nonce,uint64 deadline)` |
| RequestFullPack | DisclosureLog | `RequestFullPack(uint256 obligationId,address requester,bytes32 reasonHash,uint256 nonce,uint64 deadline)` |
| ConfirmDelivery (v3) | ObligationRegistry | `ConfirmDelivery(uint256 obligationId,bytes32 fingerprint,bytes32 podHash,address carrier,uint256 nonce,uint64 deadline)` |
| IssueCreditNote (v3, seller + buyer) | ObligationRegistry | `IssueCreditNote(uint256 obligationId,uint256 amount,bytes32 reasonHash,uint256 sellerNonce,uint256 buyerNonce,uint64 deadline)` |
| ResolveDispute (v3, seller + buyer) | ObligationRegistry | `ResolveDispute(uint256 obligationId,uint8 outcome,uint256 amountAdjust,bytes32 resolutionHash,uint256 sellerNonce,uint256 buyerNonce,uint64 deadline)` |
| AcceptSyndicate (v3) | OfferBook | `AcceptSyndicate(uint256 obligationId,bytes32 revealsHash,address exporter,uint256 nonce,uint64 deadline)` |
| SetRisk (v3: verified by PoolCommittee) | PoolCommittee | as above |
| AgentCall (v3, 2 of 3) | MultisigAgent (`erc3643/`) | `AgentCall(address target,bytes32 dataHash,uint256 agentNonce,uint64 deadline)` |

v3 derived fields:
- `revealsHash = keccak256(abi.encode(Reveal[]))`, where `Reveal = (uint256 offerId, uint16 rateBps, uint16 feeBps, uint256 maxAmount, bytes32 salt, uint16 shareBps)`. Shares sum to 10000.
- ResolveDispute `outcome`: 1 = resume (back to the pre-dispute state, face − `amountAdjust`), 2 = cancel (final).
- AgentCall `dataHash = keccak256(calldata)` of the exact token or identity-registry call. The two signers must be distinct committee members.
- `reasonHash`, `podHash`, `resolutionHash` and the dispute `reasonHash` are the ids (`sha256`) of the sealed credit-note, proof-of-delivery, resolution and evidence containers.

Derived fields:
- `termsHash = keccak256(abi.encode(obligationId, financier, maxAmount, rateBps, feeBps, salt))`. This is the offer commitment. The terms themselves travel sealed to the exporter only.
- `idsHash = keccak256(abi.encodePacked(uint256[] obligationIds))`.
- `buyersHash = keccak256(abi.encode(address[] buyers, bool[] allowed))`.
- `kemKeyHash = keccak256(ML-KEM-1024 public key)` and `dsaPubkeyHash = keccak256(ML-DSA-87 public key)`.
- Disclosure `kind`: 1 FULL, 2 SUMMARY, 3 TOTALS, 4 FULL_ON_REQUEST.

Token transfers (fund, pay, pool deposit/redeem, program fund, naive-registry calls) are not intents. They are EVM transactions from the token holder's own account. On QoreChain each one still needs an authorisation window opened by a hybrid ML-DSA-signed Cosmos transaction.

## 2. Invoice fingerprint (double-financing key)

```
fingerprint = keccak256(abi.encode(bytes32 sellerIdHash, bytes32 buyerIdHash, string invoiceNumber,
                                   uint256 amountCents, string currency, string issueDate, bytes32 irnHash))
```

Normalisation, applied before hashing:
- text is trimmed, internal whitespace collapsed and upper-cased;
- ids are hashed after normalisation;
- the amount becomes integer cents, parsed from the string with no floats;
- the date is ISO `YYYY-MM-DD`.

`"INV-001 "` and `"inv-001"` therefore give the same fingerprint.

`irnHash = keccak256(normalised IRN)` when the invoice carries a Nigerian e-invoice reference, otherwise `bytes32(0)`. The IRN is a **format placeholder**: it travels only inside the sealed invoice, and no government API is called. A fingerprint can be registered once (`DuplicateFingerprint`).

## 3. Sealed document container (`HRBR`, ML-KEM-1024 + ML-DSA-87)

QoreSeal envelopes are not signed, so HARBR wraps each one. The binary layout uses big-endian lengths:

```
"HRBR" (4) | version u8 = 1 | purposeLen u16 | purpose (utf8, ≤64) | sender (20-byte EVM address)
| pubkeyLen u16 | ML-DSA-87 public key (2,592) | sigLen u16 | signature (4,627) | envLen u32 | QoreSeal envelope
```

- **QoreSeal envelope:**
  - library `@qorechain/qoreseal` 0.1.0, `chainId "qorechain-diana"`;
  - the `purpose` is bound into the KDF;
  - hybrid ML-KEM-1024 + X25519 when the recipient has published a signed recipient card, otherwise ML-KEM-1024 only;
  - recipients' ML-KEM-1024 keys are read from `/qorechain/pqc/v1/kem/{address}`;
  - the client refuses to seal to a party whose KeyBinding is missing, expired or stale.
- **Signed message:** `keccak256(abi.encode(keccak256("HARBR-ENVELOPE-v1"), uint256 chainId, address sender, string purpose, bytes32 sha256(envelope)))`. The opener checks the signature against the sender's **on-chain** ML-DSA key before decrypting.
- **id** = `sha256(container)`. This is the vault address and the on-chain `docHash` / `blHash` / `envelopeHash` / `packHash`.
- **Purposes:**
  - `harbr/invoice` and `harbr/bl`;
  - `harbr/summary`, `harbr/totals` and `harbr/full-pack`;
  - `harbr/offer`, `harbr/program-terms` and `harbr/history-pack`.

The vault (`apps/vault`) stores only containers that parse, whose envelope parses and whose signature verifies against the sender's registered key. It refuses everything else.

**v3 epoch batches** (auditor rotating group keys): purpose `harbr/epoch-batch`.
- The container's payload is a QoreSeal **batch blob** (`sealBatch`), encrypted under a group *epoch key*, instead of a per-recipient envelope. The vault checks it with QoreSeal's `parseBatchHeader` and the same ML-DSA signature.
- Epoch keys themselves travel in ordinary QoreSeal envelopes (`EpochKeyManager.distribution()`, purpose `harbr/auditor-epoch`) sealed to the current members.
- A member removed at a rotation cannot open later epochs.
