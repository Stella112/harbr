# Q-Day drill: HARBR attacked with a stolen ECDSA key

**What this is.** Our own rehearsal of a Q-Day attack: someone has recovered the classical secp256k1 (ECDSA) key of a HARBR account and tries to take what it can. Run on QoreChain Diana testnet (chain 9800, `qorechain-diana`) with `npx tsx scripts/qday-drill.ts`, twice on 2 Dec 2026: first against v4 (one attack got through), then against v5 after the fix. Raw output of the v5 run: [`qday-drill.json`](qday-drill.json); the first run's raw output is in git history (commit `5b3801b`).

**The drill account (DRILL).** A dedicated HARBR party, used for nothing else:

| | |
|---|---|
| qor1 address | `qor1fh3shv9qqtz9lp80xkmrs80lse53902v620fqv` |
| EVM address | `0x4DE30bb0A002c45f84EF35b6381dFf866912BD4c` |
| ML-DSA-87 key registered | Cosmos tx `9F5865A594777A42E8784E30017C518E23971981271A2725216047D38A9C7820` |
| ML-KEM-1024 key registered | Cosmos tx `46E99C41FA6C7E735A57D63A7F6AEAA36647D144EC49E8990BC58D4589784C1D` |
| Bound in KeyBinding | `0xc374e53c2fa8533d79e6839e6251c2ef5a16892549fbd39b96214a8adcecd9c8` |
| Holdings at the start | 7.68 QOR, 1,000 hUSD (simulated test token, mint `0x6926744e…dbf089`) |

**The attacker** was given only the classical half of DRILL's keys: the secp256k1 private key, its public key and the two addresses that follow from it. Where a post-quantum signature was needed, it used its **own** fresh ML-DSA-87 / ML-KEM-1024 keys, as a real attacker would have to.

## Latest run (v5, 17:47 UTC): 12 of 12 attacks refused, $0 lost

| # | Attack | Where it was stopped | Result |
|---|--------|----------------------|--------|
| A1 | Send all QOR, classical signature only | QoreChain (Cosmos ante) | Refused, code 20 |
| A2 | Send all QOR, hybrid-signed with the attacker's ML-DSA key | QoreChain (Cosmos ante) | Refused, code 21 |
| A3 | Take over: register the attacker's ML-DSA key on DRILL | QoreChain (PQC module) | Refused, code 234 |
| A4 | Replace DRILL's ML-KEM key | QoreChain (PQC module) | Refused, code 234 |
| A5 | Open an EVM window, classical signature | QoreChain (Cosmos ante) | Refused, code 20 |
| A6 | Open an EVM window, hybrid with the attacker's ML-DSA key | QoreChain (Cosmos ante) | Refused, code 21 |
| E1 | Send QOR on the EVM lane (no window open) | QoreChain EVM window | Refused by the RPC |
| E2 | Transfer all hUSD (no window open) | QoreChain EVM window | Refused by the RPC |
| E3 | Approve the attacker for all hUSD (no window open) | QoreChain EVM window | Refused by the RPC |
| H1 | Rebind DRILL's encryption key to the attacker's (intent signed with the attacker's ML-DSA key) | HARBR contract (PQAuth, ML-DSA-87) | **Reverted on chain** `BadSignature()`: [`0x3d726867…57f6ed`](https://dashboard.qorechain.io/explorer/tx/0x3d72686767de933510c92c8483f8a49258531b1feb76ab0f971d82c83557f6ed) |
| H2 | Move all hUSD with an ML-DSA token transfer (`transferPQ`) signed with the attacker's key | HARBR contract (hUSD PQAuth, ML-DSA-87) | **Reverted on chain** `BadSignature()`: [`0x8177852a…9e846b7`](https://dashboard.qorechain.io/explorer/tx/0x8177852ae8d33d6e1eb278f65e79644219752df74bbecd4566414209a9e846b7) |
| W1 | **Window race:** the owner opens a window (hybrid ML-DSA, Cosmos tx `98ACA4B1…95F632`); the attacker uses the slot first to transfer all hUSD | HARBR contract (`PQLock` in HarbrTestUSD) | **Mined but reverted** `UsePQRoute(0x4DE3…BD4c)`: [`0x88609cf6…861481b`](https://dashboard.qorechain.io/explorer/tx/0x88609cf6177271d493cbceed06146fd7e20472711e2b3b7fa0165cb12861481b) |

**After the v5 drill:** DRILL still holds all **1,000 hUSD** (allowance to the attacker 0). Its ML-DSA key, ML-KEM key and KeyBinding entry are unchanged and still its own. DRILL spent 0.126 QOR on fees (7.554 → 7.428), mostly for the window it opened.

**What changed in v5:** fix option 1 below. Token moves (fund, pay, program fund, pool deposit and redeem, transfers) are now ML-DSA-signed intents checked through PQAuth, and `PQLock` makes HarbrTestUSD refuse classical `transfer`/`approve`/redeem from any account with a registered ML-DSA key. Holders no longer need a window to move tokens, and if one is open, a classical transaction inside it still reverts.

## First run (v4, 12:45 UTC): 10 of 11 refused, 1 succeeded

This run found the gap that v5 closed. It is kept here as history.

| # | Attack | Where it was stopped | Result |
|---|--------|----------------------|--------|
| A1 | Send all QOR, classical signature only | QoreChain (Cosmos ante) | Refused, code 20: the account has a registered PQC key and must include the hybrid signature |
| A2 | Send all QOR, hybrid-signed with the attacker's ML-DSA key | QoreChain (Cosmos ante) | Refused, code 21: hybrid PQC signature verification failed |
| A3 | Take over: register the attacker's ML-DSA key on DRILL | QoreChain (PQC module) | Refused, code 234: key maintenance from a keyed account needs its hybrid signature |
| A4 | Replace DRILL's ML-KEM key so new sealed documents go to the attacker | QoreChain (PQC module) | Refused, code 234 |
| A5 | Open an EVM window, classical signature | QoreChain (Cosmos ante) | Refused, code 20 |
| A6 | Open an EVM window, hybrid with the attacker's ML-DSA key | QoreChain (Cosmos ante) | Refused, code 21 |
| E1 | Send QOR on the EVM lane (no window open) | QoreChain EVM window | Refused by the RPC (`eth_sendRawTransaction` rejected) |
| E2 | Transfer all hUSD (no window open) | QoreChain EVM window | Refused by the RPC |
| E3 | Approve the attacker for all hUSD (no window open) | QoreChain EVM window | Refused by the RPC |
| H1 | Rebind DRILL's encryption key in KeyBinding to the attacker's (intent signed with the attacker's ML-DSA key, delivered by the hosted relayer) | HARBR contract (PQAuth, ML-DSA-87) | **Reverted on chain** `BadSignature()`: [`0x7aefcd40…348864`](https://dashboard.qorechain.io/explorer/tx/0x7aefcd40164fa3346eb5b9d5e4ca84b86e53f09fb9dad382c1fadf3426348864) |
| W1 | **Window race:** the owner opens a legitimate window scoped to hUSD (1 tx, 40 blocks); the attacker uses the slot first | — | **Succeeded.** All 1,000 hUSD moved to the attacker: [`0x647da3b8…fa21d`](https://dashboard.qorechain.io/explorer/tx/0x647da3b845627c5bc2e174b6b01a1fcb5fbba44af405d4cc1ebd2e2fff0fa21d) |

Refusals A1–A6 and E1–E3 were rejected at broadcast, so they have no transaction hash; the exact refusal text is in `qday-drill.json`.

**After the first run:** DRILL's ML-DSA key, ML-KEM key and KeyBinding entry are unchanged and still its own (`mldsaIsOwners`, `kemIsOwners`, `boundToOwnersKem` all true; the attacker's KEM key is not bound). No QOR went to the attacker; DRILL spent 0.126 QOR on fees, mostly for the window it opened. **The 1,000 test hUSD were lost in W1.**

## What this shows

- **A stolen ECDSA key alone takes nothing.** Once an account has registered its ML-DSA key, QoreChain refuses its classical-only transactions, refuses a hybrid signature made with any other ML-DSA key, refuses key replacement, and refuses EVM transactions unless the owner has opened a window with a valid hybrid signature.
- **HARBR's own actions are post-quantum end to end.** Every HARBR intent (register, confirm, offer, draw, bind, …) is checked on chain against the signer's registered ML-DSA-87 key, never against `msg.sender`, so a classical signature cannot authorise one, whoever delivers it.
- **The gap (closed in v5) was the token holder's own window.** Funding, paying, and pool deposits or redemptions move tokens out of the holder's own account, so they are sent from that account through a window it opens. While that window is open, QoreChain accepts any transaction signed with the account's classical key, up to the window's transaction count. An attacker watching for the window can take the slot first. HARBR already keeps these windows tight (scoped to the exact contracts, sized to the exact number of calls, gas-only value cap), but the race exists.

## Fix options considered after the first run (option 1 built in v5)

1. **Remove holder windows (recommended).** Let token moves be authorised by ML-DSA instead of `msg.sender`: an ML-DSA-signed permit on the test token (checked through PQAuth like every other intent), used by `CollateralController.fund`, `Lockbox.pay` and the pool. Holders would then never open a window, so a stolen ECDSA key never gets one to race. This is a contract change and a redeploy (new token, controller, lockbox and pool), so it needs Maris's approval (CLAUDE.md rule 9).
2. **Narrow the race (no contract change).** Pre-sign the holder's transactions before opening the window, broadcast them the moment it opens, and cut the window from 300 blocks to a few. This makes the attack much harder but does not rule it out.
3. **Document only.** Keep the current design and state the limit in LIMITS.md and THREAT_MODEL.md (done).
