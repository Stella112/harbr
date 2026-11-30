# Deployments — QoreChain Diana testnet (EVM chain id 9800)

Explorer: https://dashboard.qorechain.io/explorer/tx/<hash> (accepts Cosmos and EVM hashes). Machine-readable copy: `deployments/diana.json`.
Deployer/operator: RELAYER `0xdad74F947a76C30dEa4aAB69c95BF56E2fd9Fd6B` (demo key, not Maris's wallet). Git commit at deploy: `eddad1158578`. Deployed 2026-11-30.

## Contracts (current)

Deployed 2026-11-30, git `ce43c59077d6`. Settlement token: **HarbrTestUSD (hUSD), a labelled SIMULATED test token**, 6 decimals, 1 hUSD = $1, so the worked example uses its exact numbers. Faucet fUSD could not be converted to ERC-20 (OPEN_QUESTIONS Q7).

| Contract | Address | Deploy tx | Block | Gas |
|---|---|---|---|---|
| HarbrTestUSD | `0x4f7a537c203d7f7E141821F29C296cb11299DC40` | `0xf02aa3058421bc3004c889938df37a9f11b09d9f3db8f5cf75fb19b210218a7a` | 11045309 | 384318 |
| KeyBinding (reused, bindings kept) | `0xE27e7CFbeA76Ca8007F8c2227e3869942cE1745c` | `0x2123148c7ccd662470e29a5d3745cefaf973502a903cef1b8e05ff90d4360fc2` | 11025973 | 638610 |
| ObligationRegistry | `0x016278299a7c5c510a577EAdbde368cBe73568b4` | `0xe9d625fbea647fd8132ee4f30b2aa58e8106ed06e5a070096c49371292700143` | 11045311 | 1967322 |
| OfferBook | `0x8f5767E8b5B69564fd504d15C4a6826a52D91711` | `0x6ee77b843761c2b2e3158e36daac7be346e78a5c5302a74fada70ed61ed0a05f` | 11045313 | 1457747 |
| CollateralController | `0xe51980eaA7129469b40aaea9f0bB3D870361C52c` | `0x386687a770881fdbf7241d7175bb547902d874c9e359fd3773fe784b8fb14fd8` | 11045315 | 1392429 |
| Lockbox | `0xfD9930D692364ebdfD2fD9ee38C658f560Dda411` | `0x2c3c26af98511fbe9ef619bef78a49540f02c47c7b6ffc73e1cce36cd8309a79` | 11045317 | 761262 |

Deploy window (unscoped, Cosmos tx): `5522611AE40650A9AAADCFF00199A5DF1D470B150D887CCDC4EA10A5DCF3670B`  
`ObligationRegistry.wire(OfferBook, Lockbox)`: `0x366167eb3df8f3b1cbe5545f6fd56011bae034e1448a591ab2b15e8591d052ab`  
`CollateralController.wire(Lockbox)`: `0xf4b4af187bb50526a14e756f4c8f4e4c4849a3b2639b687935ee155f8278a4fa`  
Mint 200,000 hUSD → FIN_A: `0xe005fd2cec768d49cd340bb02005d3fa27d8a583db80289be91e58ecbd560965`  
Mint 200,000 hUSD → BUYER: `0x9c5a3aabf0ab8ece8f53b629aa625436c365872fc2a78bf53e53eabbaab88f30`

### Superseded deployment (fUSD, 2026-11-30, not used)

| Contract | Address | Deploy tx |
|---|---|---|
| KeyBinding | `0xE27e7CFbeA76Ca8007F8c2227e3869942cE1745c` | `0x2123148c7ccd662470e29a5d3745cefaf973502a903cef1b8e05ff90d4360fc2` |
| ObligationRegistry | `0x77eAabe112ea6cA0dEb444827E0349744137d6a9` | `0xad066aebfa52458b5b317f30fcfebe787e3b02c4c2c7edb3dc4f90583097f840` |
| OfferBook | `0x95f4CC65A22903A80cf052677f86f20BfE3A9887` | `0x649580c2922dafdf5bbbf28bc50fb0e89dc63555d0a4f147798ac284354e1a02` |
| CollateralController | `0x11302dFB4443cB88FE37B49391DEbC3784c54ac8` | `0xbb25970ec94945efd32f331b6ef42932460f93027ab74b7d8fe6b65761447c33` |
| Lockbox | `0x63bF9FbeCC35Bb357CBC58b9f8988Afc363dfc74` | `0x8e10e5cfdd5afa34fd6666da339891bdd0c15ac6fba99801669051e9868b34db` |

Replaced because CollateralController/Lockbox take the token as an immutable and faucet fUSD has no ERC-20 balance (Q7). KeyBinding from this deployment is still the live one.

## Demo roles (six parties)

| Role | qor1 | 0x | ML-DSA-87 key (MsgRegisterPQCKeyV2) | ML-KEM-1024 key (MsgRegisterKEMKey) | KeyBinding.bind (EVM) | Card |
|---|---|---|---|---|---|---|
| EXPORTER | qor1he3e8ka2676fs5rfv40nxv5rxpryraa8wapfku | 0xbE6393dbAaD7B4985069655F333283304641f7a7 | 019782AC9A1F858ABE96637BBEAAF413E46FA30D83CC18083FDC80CD486A2984 | 4A29B7D5D7AA6113E41BC48F7934B9604DA7B64D24F626A95934C9B0A2F53D8D | `0xb213732d6b484adb69f9a6a7b62e77ad0039376ff31fe4d5f38d97e484974b63` | `fixtures/cards/EXPORTER.json` |
| BUYER | qor14yqk09nvx07q5ftz9q5g78t37hmhscjtsyqrfv | 0xA90167966c33fc0a256228288f1D71f5F778624b | 0B60F4FA4FB1875410A5F35111B9CA0A179F8BD10AF53598FC7B92CE5C66606F | 579778E35057BB08A81BCCD1D28D03B73C1691CBC22B325E9785EDE4CEA64924 | `0xdee63e59b85b4be1750112946a3a6935dcb6438c0f2beaae6e76cd6c87ccccac` | `fixtures/cards/BUYER.json` |
| CARRIER | qor16l52a7ezkus9qhnnxms5fq555k2rua5fkyu49w | 0xd7E8aEFB22b720505e7336e1448294A5943E7689 | 5A6511864D6DEEA452A5A229880F11AF6B8578E47D664CA0713B50E36BE30B0D | 5B6BF5DFA5043127326B82493C968A2779D92AA4E7F44C2F053DB53585C63AD1 | `0x37969aa7ba103202019d1e5b3b1bcc996781f6cdf4001fb59a90efd5e269607b` | `fixtures/cards/CARRIER.json` |
| FIN_A | qor140vq6vzsfk0j9gqksjrck5kxre397299svvahr | 0xabD80d30504d9F22A01684878b52C61e625f28A5 | A582DAE77B18551E5F9542378DC230B11393C994C96F92928BF094C8A7938780 | 83EFBF2D73F21894843A0E0BAAACDA56CA1DBD6AD535AF87549207DDEA588005 | `0x6ae53d9b2ce5291f35f014606af248654027ba944fc9817c59b5817775aca506` | `fixtures/cards/FIN_A.json` |
| FIN_B | qor12ddr8e94k7pkxqd5wc5j6nepnhuzytf4sudvuj | 0x535a33E4B5b7836301B476292d4F219df8222d35 | 47FEDE630E9DF658FC26AF1379620A279A1CF240ED69DD9F0E4457EB3079F618 | D85E0276CADCFF60B35A8836FBC2ADB95F9FA90505C238E21AD3060AD6D0C64A | `0x43c381209a59688df6fed2fe4807c67c23760db5f19bec92ed92a8173b9c553e` | `fixtures/cards/FIN_B.json` |
| AUDITOR | qor1532a6pxcujklujsmv0whnm95z906wp7st0c9u0 | 0xA455dd04d8E4AdFE4a1b63Dd79ECb4115fA707D0 | 139208F85359967FFDFBA591690CDA06C6AEA299CD7188B058E5F66079E6B6D4 | 1F9D57C44759D1B886B460F67A1766F9C3A9F83EF48361E86261121E77553C56 | `0x623b13420629bd9f32004d907920412be5ae1a89e035cf64daa8872c135b2013` | `fixtures/cards/AUDITOR.json` |

Every ML-DSA key: `possessionProven = true` (pqcKeyStatus 0x…0a02). `KeyBinding.hasBinding` is true for all six parties and false for OUTSIDER.

| Other key | qor1 | 0x | Note |
|---|---|---|---|
| RELAYER | qor1mtt5l9r6wmpsm6j24d5ujkl4dchanlttg5m74l | 0xdad74F947a76C30dEa4aAB69c95BF56E2fd9Fd6B | operator; PQC A165B4E6…474C2, KEM BC1E6713…766F0 |
| OUTSIDER | qor1zpz9vvzgxwep2zyptxvd7tu2xhgv06yg63fg08 | 0x104456304833B21508815998df2f8A35d0C7E888 | deliberately no keys (demo scenario 2) |

## Demo runs on Diana (P5)

All 8 demo scenarios, every refusal a mined on-chain revert. Full records: `deployments/demo-runs/`.

| # | Scenario | UI run KPK6U (obligation #4) | Result |
|---|---|---|---|
| 1 | Register $100k cocoa invoice; carrier + buyer confirm | `0xdb81e46b9916607baf9cd1db753655bcac4ddf2c52160b6e7659a9062654c09b` · `0x3898f2d9b25d8c4ba1ce3771331bbcbad10f97bbcd33692f39b8b51e5bc36817` · `0xb7cc744f2f0be2f254917f160182fee69b6fe1d1be4c3cd7fd895612fbe4184b` | Confirmed |
| 2 | Financier A opens docs; outsider tries | client-side (no tx) | A reads both; outsider NOT_A_RECIPIENT |
| 3 | Financier B registers same invoice | `0xea7b81e1cb360053cfbbc2d7290838d14a9359722fee1f862d8dabf5b9c80dec` | **reverted** DuplicateFingerprint |
| 4 | Sealed offers A + B; exporter accepts A; A funds | B `0xd2315254b7b19cc8c4b86658059ba89dd405f70a904e9ff4dcaad370e0fb8513` · A `0xde6d1616b752de7214f7a0f56a0c218b93999ca3b87b1e330a3a411cdc1dd4fc` · accept `0x6b2fc7cb4b3ae814829f0147b984c812838a6bbdc1a901da630bfea432603aa3` · fund `0x90163b49c29791de5cd9c97009d49dace38641a8f0d5302a30ae8754591d9076` | terms hash on chain, Financed |
| 5 | Draw $30k, then $60k | `0xd590a64ef815bddf94f5f4957eb74f71a8a2b56a1f63bb5210ae7a3b352792ea` · `0x0488d2f4e519f47d498c39f83909ac753cf918664d7091a342c7733a9897d786` | ok; **reverted** OverLimit($60,000 > $50,000) |
| 6 | Draw $50k | `0xe29b3a0ef6c655551916296f2a864fc9556a6d8dd70a132908b8f86476a9d8c0` | ok; limit $0 |
| 7 | Forged buyer confirmation | `0x54944b3913d6c6f552289823c7d7f29fb2a80d5706aec9f5107cbab77827dd51` | **reverted** BadSignature() |
| 8 | Buyer pays $100k into the lockbox | approve `0xa04f43c6ab49df11c946536dc1b96f2adf62858baffa72dda2dfa2dfe6354315` · pay `0xb4d4704980892811c7c4b4f522694ca4fccb0ce3c27507d5f11a3f991b812879` | financier A +$81,600 first, exporter +$18,400, Paid |

Headless run 35S63 (`scripts/demo.ts`, 22/22 checks): `deployments/demo-runs/35S63.json`.

## Relayer (P4)

Operator: RELAYER `0xdad74F947a76C30dEa4aAB69c95BF56E2fd9Fd6B`. Window scoped to KeyBinding, ObligationRegistry, OfferBook, CollateralController (17,280 blocks, 100 txs): `C2676FCA9E70DFA9897B87EA9A76A69655752374E98BBE640EE8F6E585A0982E`.

| Smoke case | Result | Tx |
|---|---|---|
| Signed RegisterObligation (SMOKE invoice) | success, ObligationRegistered | `0x4e2ae38b21c8660cfd3e65a790f6bb5db6dce2f1e86f9d4281de68e3e0a9b0b2` |
| Tampered signature, submitOnRevert | **reverted**, `BadSignature()` | `0xaefa1ff37786c3570183f35ba094eae22e2e2715f96ca375decc00e5c9845e2d` |
| Tampered, no submitOnRevert | HTTP 409, nothing sent | — |
| FIN_A approve 1 hUSD (own window `091D9758…5996`) | success | `0x0a238b00b7b6d7effff9f729a0de552106a4f9569de51bda22cb241646e47190` |
| FIN_A fund(1 hUSD) | success, liquidity +1e6 | `0x220d99ce637c1714f0847e77388beddcf51bef93beb2283abdce700516f52824` |

## Live PQAuth test (real ML-DSA-87 precompile, P3)

| Case | Result | Tx |
|---|---|---|
| 6 × bind with real signatures | success, ~297k gas each | see roles table |
| Tampered signature (1 byte flipped) | **reverted**, `BadSignature()` | `0x515b449eaa2a887bbd92a6686cb57336818cae540cae2de50fbcfb0a22ce37e1` |
| Replayed nonce (valid sig, nonce 0) | **reverted**, `WrongNonce(0xbE63…f7a7, 1, 0)` | `0xa85b54fe82bbbb0ab59eb71afff269fa4e11c94e81d6f314445562c7abb23a7e` |
| Tampered signature, first attempt (900k gas limit) | reverted, billed 450,000 (50% floor) | `0xf2c9ef89a14a700d8e9cfd058cd7f621ab717dfbdeb9048b9a9886973c92ad61` |

## Spike transactions
| Spike | What | Tx hash |
|---|---|---|
| S4 | RELAYER MsgRegisterPQCKeyV2 | A165B4E6A0AC53A8DE6C54ACEC4AEBE47CA526F910B2382823D2E7DC243474C2 |
| S4 | RELAYER MsgRegisterKEMKey | BC1E67139E5CABF90E89E9E3752781F97C81D7D0ED2A3B55963C3B3B02E766F0 |
| S4 | BUYER MsgRegisterPQCKeyV2 | 0B60F4FA4FB1875410A5F35111B9CA0A179F8BD10AF53598FC7B92CE5C66606F |
| P1 | EXPORTER MsgRegisterPQCKeyV2 | 019782AC9A1F858ABE96637BBEAAF413E46FA30D83CC18083FDC80CD486A2984 |
| S4 | FIN_A MsgRegisterPQCKeyV2 | A582DAE77B18551E5F9542378DC230B11393C994C96F92928BF094C8A7938780 |
| — | Role funding (bank MsgSend ×7) | 123368BDCCEA5792B811168A08F26D5E17D2398F0FF55B4922D1ABBA070E83C4 |
| S6 | Unscoped window (for deploy) | A1AC523AFBF209C755A5B14E0035AC7B8B71175108CFB025298C4CCE2BA20567 |
| S2 | Deploy PQProbe `0x42ee355b0ae784ddf87b17f1bc6debce9e73a360` (spike, not product) | 0xc4754b389e5b3651bb999b87e3f564dd009d74ddf8da8da081b0ebd156fb6e01 |
| S6 | Scoped window, allowed_targets=[PQProbe] | DC2DFD9663AA1FD2215E7938952AA12596C3AFA0377547DBD8C2D15010C2C500 |
| S2/S6 | probe(good sig) → ok=true | 0xfa9c60a17618e574d63ea035837a24013df926dc29907de2983ab06e8b65d0fd |
| S2/S6 | probe(tampered sig) → ok=false | 0xaed4a14498b4706da531ff2a0568947f937edcfe6adc035b762242cb2709ca95 |
| S11 | MsgConvertCoin FIN_A 100 fUSD → **failed** `failed to retrieve balance: EVM call unexpected error` | AEBEB7DFDE9EBB24B86E05D44B6479CEBA48A20D60DCC1EFAA806334CAF0F504 |
