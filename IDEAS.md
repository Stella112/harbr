# Ideas (not in scope)

New ideas go here, not into the code (CLAUDE.md rule 3). Nothing here is built until every must-have works on testnet and Maris approves.

## Future: BuyerProgram programId squatting (audit S2-2 residual)
- Derive `programId = keccak256(abi.encode(buyer, financier, termsHash))` inside `createProgram`, so a third party cannot register a program under a pending id. Needs a redeploy, so it is deferred after the fest; today it is denial of service only (see docs/AUDIT.md S2-2).
