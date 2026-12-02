# Deployments — QoreChain Diana testnet (EVM chain id 9800)

Machine-readable record: `deployments/diana.json`. Explorer: https://dashboard.qorechain.io/explorer/tx/<hash>.
Re-verify everything against the live chain with `npm run judge` (no keys needed).

## v3 contracts (current) — deployed 2026-12-01T19:41:48.414Z at git `9a5eccb345ac`

Deployer and relayer operator: RELAYER `0xdad74F947a76C30dEa4aAB69c95BF56E2fd9Fd6B`. Settlement token: **hUSD (HarbrTestUSD), a labelled simulated test token** (OPEN_QUESTIONS Q7).
Parameters: grace 86400 s, default after 172800 s, Shipped 6000 bps, Accepted 8000 bps; pool limits per exporter / buyer / single = $100,000 / $150,000 / $100,000; pool manager FIN_A; 2-of-3 committee AUDITOR, FIN_A, FIN_B (demo keys).

| Contract | Address | Deploy tx | Block | Gas |
|---|---|---|---|---|
| HarbrTestUSD | `0x59649FA502a70AFE1f4FF9a921f52606fd876779` | `0x0d59d05a3122a9648783d893c652d1fa0fc942252797bb3c17273ce52ac01669` | 11078949 | 383666 |
| KeyBinding | `0x382cEB3548f20579Ae2925fb8Aef6Ff7300974A8` | `0x46dbf173e15f5fc390e6b268eaff1a53ef588ba426d9ee36e2ef17d0fdd02554` | 11078951 | 729639 |
| PqHolderEligibility | `0x9Ffb3ae397a553d7F63B9e7826c4d6d5C93aa82b` | `0xb7bb2407869a1cbcd8971d82e5e7e309772683a9ba9c18615caa018d9628add3` | 11078959 | 175347 |
| NaiveInvoiceRegistry | `0x3D7Dd0E64c3E602aa2aC211AeF82C40Cbb882D9c` | `0x7b0f5c409c5c20ae6da8ba6e6b424f65b6f9e439bdc9444e7ed7ba496ef2bfe5` | 11078971 | 454314 |
| CreditHistory | `0x0E01d6BE4c5A7856E4f253677777da34f42fDe2c` | `0x88db9b3720dad16dfa4b60c831512db34ded3cde19eba58c2ef2e846e4570068` | 11104959 | 984850 |
| ObligationRegistry | `0x872591FF77C005039b9c4f0bAd446788718c2e63` | `0x1f483433941bb27c23a59a910614e0fd69615db8985ec1d5729ebffc7cd1b6ec` | 11104962 | 2779424 |
| OfferBook | `0xe93F84F7f6D3212080602d3370B661b273748B26` | `0x20a521f9a0a336096ff205567da57f37b5ab6b21d13edaaee0725376506bcba7` | 11104965 | 2221417 |
| PoolCommittee | `0x30c1014062003578c6B6bDdA0Efdd8e4d5b01093` | `0xef1994bfdd82a1ccd00ac31e7c057f7d45a55a72f7ce9f4910d8236a6fea17fc` | 11104970 | 786862 |
| HarbrPoolVault | `0x54d29F8e6a07fab11AF657ad528608B270653aB2` | `0xe6eab41f24932ef10c74a2225643d82c50d4bf35edee51c0c3937b777440c78e` | 11104973 | 1986752 |
| CollateralController | `0x68a1605552F74B88BbBB49069d3B17EA8942cA72` | `0xd57931e84ee39135977da12ee3e7268a181c1f7efc15520141b6a1579cf55768` | 11104977 | 1953576 |
| BuyerProgram | `0xc47146040fC94ceDC02259A3686aE31BB781c8e7` | `0x68bd24b0914f0d6ac18659cad5fe1d159db2bd548943a686b29c2cb6cd3a984c` | 11104982 | 1950378 |
| Lockbox | `0x6D0509bf468Ab75C4009B056d47a29B1CE296FBF` | `0x58a104e1dfd56383a074ef0f59970179e1a06a085615ecc65bc994f6cc46a8a7` | 11104986 | 1593390 |
| DisclosureLog | `0x3a5563ACa1C546E64493d6dB60f9a470086047Ff` | `0x947fbad8e8985e1f1232a8bddc575f88e005236aaf1b01285309c3ea762743c8` | 11104989 | 1042705 |

ERC-3643 (T-REX v4.1.6 + ONCHAINID, GPL-3.0, unmodified; Asset Kit hybrid-holder guard and module, Apache-2.0; via `erc3643/lib/qorechain-asset-kit`):

| Contract | Address | Deploy tx | Block | Gas |
|---|---|---|---|---|
| TokenImpl | `0x31f58BCA629dA31b301FF8C7cdacC98f50E91185` | `0xa3131edfbcbcffea14fd0e2a75850439b22da547f35f7ec0f1d7c1e9963bd5da` | 11105025 | 3133123 |
| ClaimTopicsRegistryImpl | `0x90daB4e27c400850D6824D64C71fD8743a4d2Ff2` | `0x2d524925a7e879e44cd50d4daa48511c82fe7b6358f7561840797ff8a9a4d484` | 11105029 | 482260 |
| IdentityRegistryImpl | `0x5247B66f767618CFB4A90a35c55294A3beaB0187` | `0xdf0ce3a3b0c94f026626641b99e785d2ac8b941e74278efc60af30785986c431` | 11105033 | 1545736 |
| IdentityRegistryStorageImpl | `0xF4BB0c4Fb143fBc1abd89cfb824168E8867D0BB8` | `0x9aaf3183dd4dfd6a1fa9d9fff6ba848076a0b3bd642349a07dd69adef8403292` | 11105038 | 1033016 |
| TrustedIssuersRegistryImpl | `0xF84EbD2457644412E4C6c36178A5e42EB65ba4F3` | `0xfde03b052eedfe036a9bb0c328880afe0974661e5194e12c6e683b473eda5ac6` | 11105042 | 1176488 |
| ModularComplianceImpl | `0xCeEC6D0cD721F8B25F96C8438F336fE38704f257` | `0x98ae01a320a75822b53133aceac68c502a1d3c6f1616b95229c609bec48dc5cf` | 11105047 | 1266889 |
| TREXImplementationAuthority | `0x63b7ed9B53D3CD6c6BFFF8b6c9d44150dB82b0c4` | `0xc3069f29bdb4ed59d2ce1d63c8d2e5c8cde396eaeb705395d07e94b02dbeea9f` | 11105049 | 2054449 |
| IdentityImpl | `0xAa68521edf97eB8b9F542592E6730bdDB66E07D7` | `0x0261a454eedaf97ae1eb5a89d47637e567540891234bbf808a3226ee3033d037` | 11105056 | 2258493 |
| IdentityImplementationAuthority | `0x81F3D21b9E7A61C2144c1f7142217707BfC07c51` | `0x4ea543845385a15ef7d5ce363460c27c81e6319eca2064dec5f99453133e1925` | 11105061 | 277822 |
| IdFactory | `0x3B81AbA304fb065D90673EcB69b74F56d36dc4a0` | `0xd998682e43d0cd3392a32aef7a83dd4acdc4db39fbe80c84d278e51229b2c655` | 11105066 | 1966980 |
| TREXFactory | `0x2467D932a26E943cBF8fE2e606b518B455b75a8B` | `0x84ce4731d03d8b21b36cda437c443e8b2b045bc09a2dd43f9b80ae65f8302df5` | 11105071 | 6000000 |
| HybridHolderGuard | `0xC6e9d81386643b64Ca506982a03Ba90A3a019BD8` | `0x08fa166bb367e7040b69e3a0738408dbc5f1f6011c3265cd0e66978d01972d9d` | 11105082 | 617063 |
| HybridHolderModule | `0x91db0a479af1776491ae19cA1c7fE0dd8Fe1BD9D` | `0x65ea5e80ab31f7bdff916f6e30f2a51bbb9aa189cb21b3f91d73352e9b11bf77` | 11105098 | 410962 |

| Wiring / mint | Tx |
|---|---|
| deployWindowTx | `D9098B2F669C6319C82B9AFC0F01189F140F1B5F821CBEDF92EA56ACBB25A208` |
| reg.wire | `0x39020ef6c8e4d5a56c268783c12823c2509e21f79109d5be72b7ab6e9bffa8e1` |
| ob.wire | `0xec9869e094ac3372a7f34d8e8602236f1aaa2d3b8e0d769f86728507df638516` |
| cc.wire | `0x6d5087e6a7d13bc2d9e51ead8043072f3dc8e2ae82780d5b7fceaf449aeacf1d` |
| ch.wire | `0xb5623fdc49f6f15e507d36877736da7c11a8dc541718290ecfe0eda4793e3c91` |
| prog.wire | `0x8c9154ddaf79059c5ca2ab8342ae698e1f975fafc39dec061f7c0a610d4cc52d` |
| pool.wire | `0xb5ccd98f5957fb1084933bfca2a092a81eda03d06442c782da32fddd428dd04d` |
| committee.wire | `0xd05f217438e238c1831646cd95fa4b3cd0356ae6ed0c5cc7a156dc98599b23d4` |
| erc3643WindowTx | `1EDBEAB93C9BB40EFC6C5F6ED1B84DB303EAFA469622AF268F3C7CC1849E173C` |
| erc3643 addAndUseTREXVersion | `0x9a96da4ec2dd915fe9a14a846f35aa3e2e3aae1d111a4e538c5142b9be5555fb` |
| erc3643 addTokenFactory | `0x11bd88fa4a30e0dcbc877d116a0079cecc1e4714e496b40e6c46fa033090f39a` |

## Parties (KeyBinding, validUntil ≈ 90 days)

| Role | qor1 | 0x | KeyBinding.bind |
|---|---|---|---|
| EXPORTER | qor1he3e8ka2676fs5rfv40nxv5rxpryraa8wapfku | 0xbE6393dbAaD7B4985069655F333283304641f7a7 | `0x22403f5289fcbe762ca8158160bf696c0cdd89126cb9e39b411e07f0a4f59aee` |
| BUYER | qor14yqk09nvx07q5ftz9q5g78t37hmhscjtsyqrfv | 0xA90167966c33fc0a256228288f1D71f5F778624b | `0x92c58ef07e755eb9ce6977f3b76927bd144cc3b0726faf8eb70dd2a5d815289f` |
| CARRIER | qor16l52a7ezkus9qhnnxms5fq555k2rua5fkyu49w | 0xd7E8aEFB22b720505e7336e1448294A5943E7689 | `0x0e2fe74588d435dfba6609276fa04c14ea69cc9a80ff3f04606a7247f860d2a0` |
| FIN_A | qor140vq6vzsfk0j9gqksjrck5kxre397299svvahr | 0xabD80d30504d9F22A01684878b52C61e625f28A5 | `0x2944126e8c8d47ff98bfe88efcc59b07f272a908cbcfd9fea85759d80584506b` |
| FIN_B | qor12ddr8e94k7pkxqd5wc5j6nepnhuzytf4sudvuj | 0x535a33E4B5b7836301B476292d4F219df8222d35 | `0xcc21d4ee57cd54c406f2aa06e85dea09b3fd9e6d04c0e06adfb2d4e100f80b82` |
| AUDITOR | qor1532a6pxcujklujsmv0whnm95z906wp7st0c9u0 | 0xA455dd04d8E4AdFE4a1b63Dd79ECb4115fA707D0 | `0xa37906dfdbdd5628aa74789097eeb4e2cc8ec7945a05ff3009f1d83b49d6e7d7` |
| SUPPLIER_B | qor1s5ec7n9vur37v4gfr9fvy3tetk4l6skqh5pxs7 | 0x85338f4cacE0e3E655091952C245795DABfd42C0 | `0xc35895759b95cc7d9fb5129dc80be9c09e782940b399de0608790234dd7f8d82` |
| AUDITOR_B | qor1atf4gj73qmwm29aczuw5ldq3rmflcw29zrkrpu | 0xEad3544Bd106ddB517b8171D4fb4111eD3fC3945 | `0x2749e7daa942f220b1248790214d557a909c6839721fa5415657c923c70d2267` |

SUPPLIER_B (v2, fictional Nigerian supplier): funded 8 QOR from RELAYER (Cosmos tx `30525B88ED48528C00FB174DCEF7AE82E324EACCFFAEDFF634FFD370D8DC31A8`), ML-DSA-87 registered (`E82BA1BD3494A622A79F669CF2CE24478B2B06A756EC9403A73B09755E8D4378`), ML-KEM-1024 registered (`C3723EADB03B82CE410D71C75A248A3DC1762DF3FDFB5AE9FBCDB8642A820B34`).
OUTSIDER `0x104456304833B21508815998df2f8A35d0C7E888` deliberately has no keys.

## v3 demo runs 5ZDMR (1–16), TW3GZ (17), 3PN53 (18) — 66/68 checks passed (`deployments/demo-runs/`)

| # | Scenario | Transactions | Expected |
|---|---|---|---|
| 1 | Exporter seals docs, registers $100k cocoa invoice; carrier ships, buyer accepts | register (exporter ML-DSA): `0x9e41cd8116d75e035425c07da9704537aff7186d7d9828de03c08c0a82c6764c`<br>confirm shipment (carrier): `0x17c15bfb33352391ab0cb8bf37d0b127e858e1a0c223f7c4dcafad8c06416863`<br>accept (buyer): `0x449933955c1be8b3f848cb108544fb0a78828c1eb6a3784ccc2a47272c1e8d72` | Shipped → Accepted |
| T | Disclosure tiers: FULL → buyer, SUMMARY → bidders, TOTALS → auditor; full pack to accepted financier; auditor request | disclose 1: `0x2563a6149d59956763215141c4c2e22e0c31fc8834554dd10e4b2289420a7aca`<br>disclose 2: `0xa7fb8b72f70566fcc81e82e0964cfb678e486b6601d9356451b1183a98d68733`<br>disclose 3: `0x2b494561ad3c662a2eb85771b7eafc2fe7f4b973511c5f2048a3e8a4474136bb`<br>disclose 4: `0x04b1ab9edbd7e5360ddc7e3d145a02b73eaf6047886f6f3ea163021cf3fff16f`<br>full pack → Financier A: `0x1cb414e0d90f29d6e646dfe798d6f7e839d3a67a2212c4ec56854b9bfbe2aa95`<br>auditor requests full pack: `0x72811037c2ff135dd6b028ac2b1ceec9e2c315178a5ef1ecdb97f4547d990b94`<br>fulfil request: `0x9c7d59e83378d3da3016ba84a0e3d6951e9b39977c018dc5f8aa798af141ed69` | Each hand-over logged |
| 2 | Financier A opens the docs; an outsider tries | Decryption is client-side, so there is no tx. Proof: the run's checks 2a/2b and the 'open as a visitor' button on this page. | Client-side: A reads, outsider fails |
| 3 | Financier B registers the same invoice under a new id | duplicate registration: `0x5a7b996673edd6f547a7af22497f0b4a2cf45c563ae9960b7d54336ac7c72cce` **reverted** DuplicateFingerprint(0x9eb80d0fa3d72bfd3b48896797c27d83af657d6caaa5711cae3d9e453d8b5b1e, 27) | Reverts DuplicateFingerprint |
| 3b | WEAK CONTROL: NaiveInvoiceRegistry finances the same invoice twice | register 1: `0xda82b635e88f282c3c2ae9c7761eeffe20bf782ef3387a4615ab605b91360bcf`<br>register 2: `0x2d7736b0cc439df96d6716ab9f8ea0737213cb7b2a3cf6ea661e8c1911805649`<br>finance by A: `0x6fd68085cee56e6343b37af56f31871a2fd2b80fdf57f0cb5e0168673a0d5885`<br>finance by B: `0xf029de477e305c96aa32139c65cece6a83955edd7fd9c739d80f6c3e92838111` | All succeed (that is the flaw) |
| 4 | Sealed offers from A and B; exporter accepts A | offer A: `0x06e95a0c91ea9f08e156fd363da0c3225851e0a7c851079d9dfe4bc5113a7603`<br>offer B: `0x4eb1db4bbd9fc84b9e7487784f476741a51f6c3b89d835f22143543a7867470c`<br>accept A: `0xcfb053973289ff2f0148806c587c6904189d2c5559c1b65de7c1a3b181e66cf9`<br>fund A 1: `0xb675aeb8fc0e10d0eada9d7f83b9257d57428588882526a56358646843e9abb5`<br>fund A 2: `0x931b74608c0496696fe8c432c98964782a85943a5d023efa8510417ebc7a014b` | Terms hash on chain |
| 5 | Draw $30k, then $60k | draw $30,000: `0x91d92f05e0c3e842439750b205e470d0c508e7d0bfd64dc4db2c66e88e68fbc0`<br>draw $60,000: `0xe113335a58532886f5aede3560df7b07cb6651e2ef021e1d61c98aba050c791e` **reverted** OverLimit(60000000000, 50000000000) | $30k ok; $60k reverts OverLimit |
| 6 | Draw $50k | draw $50,000: `0x641ff09fadccb7d07fb4de871e432d7f326782fa2d2bde0c705c9b454f890f5b` | Succeeds; limit fully used |
| 7 | Forged buyer acceptance | forged acceptance: `0xfd69bd7f7ae9024e501d729d02e8a7ca73f3d63b08a15f1441f16e9a2c5e24c1` **reverted** BadSignature() | Reverts BadSignature |
| 8 | Buyer pays $100k into the lockbox | approve + pay 1: `0x26ca1de039c02dac485c61661d0df29d52cf57a1bf8ae4092450044238fdcd7a`<br>approve + pay 2: `0x3d770b4ec3fc514a06541c707b828060161e93db0564877be74d1664ee410af4` | Financier $81,600 first, exporter $18,400, Paid |
| 9 | Draw $65k at Shipped (Supplier B) | draw $65,000: `0xca6ef778dd8bbe12c486e6a44d7892c764c3e8216a0cff4fbed9bd3a48923ef6` **reverted** OverLimit(65000000000, 60000000000)<br>draw $60,000: `0x6555ec7423f1a365ecc50ee8633fd52727760bbb14d368362e1a171c62fdabc0`<br>buyer accepts → 80%: `0x7399e30064e9e39e3b523322b162146dd3ce52b74286a99c7394b14442a8523c` | Reverts OverLimit; $60k succeeds |
| 10 | Exporter reaches Tier 1 after demo history | Tier-1 invoice setup 1: `0x7c09c04e099fe035deae8ea3e11ad9e23e176b23e8b2a16c329356c106aff96b`<br>Tier-1 invoice setup 2: `0x12252903349392259522c9d8c0d49a840b71430a62f9f080bb36cec7835a76b2`<br>Tier-1 invoice setup 3: `0x4fe2f193bc02f747a2cbea27c4f909b70cfba290ca60b8326776610cf1bb74a6`<br>Tier-1 invoice setup 4: `0xc4b1ef37fec16c30d77d7fee427d1956201850e3e84f813b722d4e723c449fe2`<br>Tier-1 invoice setup 5: `0x1ead3198ed0bbc200f358edc91ff9467b044399f002f9f54372bfe6512859a0e`<br>share history (HistoryShared): `0xc3c970d6037d4fe62aeb263d89650be8c6bba8b8150e3df81ce62789a2dad94d` | Accepted limit $85k |
| 11 | Buyer program: early payment on the $50k invoice | create program (buyer + financier): `0xc5c03b94f3d2816daabadcef24753a2ac1635b08cec6042cc0dcdbdde229ce44`<br>approve 3 payables (one tx): `0xb1f5c19c5ddfe731408647dbf6edb2476ac7143c04302ab60c59dfd3bc162e22`<br>early payment: `0x4687a7c785216d977efb861d45fb413d53a57c9148c0b90844102abeafd07ef3` | Supplier receives $49,260.28 |
| 12 | Pool funds a draw and is repaid with a fee | deposit A 1: `0x62fb680dce5ffc538407710628dff62580988f6d1416dd1d73be57b7ea5b89a2`<br>deposit A 2: `0x05825d6dbc5897d08e9a3872db9a4c4a75a50e3efbc8837bea99d616ae3aa5d3`<br>deposit B 1: `0xf2b9ff3a36e8e510a2b3edb92aa78ddf3df147df6193f510659cd42a2904db32`<br>deposit B 2: `0xf1f240b4673de50bf45d7754a951de8463f589dccba62080387aa2bbdf4defdb`<br>pool-funded draw: `0x3e9d4512fc61f973afcac9984d483f5e4449b3a19860bd1bbf4ee8301d15670d`<br>redeem A 1: `0xe9a2c7184f670379fb3c491de7df8de14d6957d5b94017c6b92cdfe9d9e6847d`<br>redeem B 1: `0x216f29823c56033f8aa7767637c2df85505fd87d3e37ad854622f91b0ba9e718` | Share value up; A and B redeem exact amounts |
| 13 | Pool pull above the buyer exposure limit | committee lowers buyer limit (2 of 3): `0xb07090910828386b33603ecda136452acadbaa5cd7a36bcb84cfd461813d0308`<br>pool-backed draw: `0x7485c864aa9b5cc488153b0e9f840f0ac7cbcb168fb6b3af5d098d2d4323ca98` **reverted** ExposureLimit(0x6275796572000000000000000000000000000000000000000000000000000000, 50000000000, 40000000000)<br>committee restores limit: `0xe2365bda780ac9fbfcbe06b672b0c085234858d9113484a68448e462772ac561` | Reverts ExposureLimit |
| 14 | Carrier confirms delivery; $10k credit note (seller + buyer) on a $100k invoice with $80k drawn | confirm delivery (carrier): `0x572df9b1d5a14698447e5b0547bd3c6adcab33e2b07ae538108120719be7cc1e`<br>credit note (seller + buyer): `0xf098731bf9305caf1d6b1a2c6a972c0585cbfc9378f77b60f9cdd3b2cdf49505`<br>draw while short: `0x527854c3deced9b1b49233fab074d59ddbc8e34fac01e6e15aa8625db332eb5d` **reverted** OverLimit(1, 0) | Face $90k; MarginShortfall $8k; new draws refused |
| 15 | Buyer opens a dispute with sealed evidence; seller + buyer resolve it | open dispute (buyer): `0x2f04df11d6d79abda6468a33d9497ee4fdba0e67e106c97e7261b1300ef02aa1`<br>resolve (seller + buyer): `0x8b6a77d1c86581d3a92df365f763d4f7097b9634dcc482a0146c3d2dc3ded95b` | Leaves the limit; resumes with a $5k adjustment |
| 16 | $60k draw split 60/40 between A and B, repaid at 2% | accept syndicate: `0xca231acf2d7f9c3acc2dc4ecf95d67bed8cd1c0a9eff338f1bbe5661eb350397`<br>fund 1: `0x790c1586235cf8f0d759f77831d499309cfe56100f68f65fa1e3181e16d67b23`<br>fund 2: `0xed2933b8f74ebc33b37b8868674f30e08e465652cc1fcb9545c60fac1b50b3bc`<br>fund 3: `0xf13e4eced9ce5ac176fff64412692aa2427336fcf75dbd308df14bd967f93efb`<br>fund 4: `0x37114ba4ec82b4c947f58d21394e2b0b7b9a54ca734a00a9bd11930f8f7624a3`<br>draw $60,000: `0xd48c051f8effde339515a08c635aea9fe40381df47479f1138108da417a859b0`<br>buyer pays 1: `0x7ee2741564f3f127060c6791c7799492ffcfd0f12b67c742e885ac87896e0b28`<br>buyer pays 2: `0x15bd627832008672b2cadb90368181035d83dcdfe458fdb1a2828429dfba0b4a` | A $36,720, B $24,480 |
| 17 | Auditor group (epoch) keys: AUDITOR_B removed at rotation | Client-side, no tx. Vault ids: epoch-1 key 0x5fb828e3567cd67921d03596f233cbdcde00ab7bf82831469dd8ba5ab5440154, epoch-2 key 0xaafe2cc89562179b31c4d8a5f87957b4f6f6db6b1bbc4fd3b10bedda2ddd3534, epoch-2 totals 0xa25fb185801dc2a8e3aaadcf287d8f382bd2cead547e1558a2001d5d8199b621. AUDITOR_B on epoch 2: ✗ OPEN_FAILED / UNKNOWN_EPOCH | Client-side: B reads epoch 1, fails on epoch 2 |
| 18 | ERC-3643 participation token for the financed receivable, 2-of-3 ML-DSA agent | window (unscoped, operator): `D7AF9ABDF89CF47B3928695622AA469EBE2D7CD17D4D14A4CCB5A4DF7B46AC95`<br>deploy MultisigAgent (2-of-3 ML-DSA): `0xfa395ff1fd1ee5f711e2a0df3728d8543745c6a774fda131fff6e749e5e3f852`<br>deployTREXSuite: `0x97108ef92bba7bba033ef2ebb288cfb7e8a0498c96b6920e5f0ab92155905cbd`<br>agent.wire(token, identityRegistry): `0x8c954de0789281f28f4b52cdc2581cd6224d935d9471d8e922cf7acae44a211b`<br>createIdentity FIN_A: `0xa592fdf26a8eeaeae929c6f949f1afdb27e5bef6c3825828e2267712810e3ed6`<br>createIdentity FIN_B: `0xe050b16e264f5d33bac223169562f2da77dd14e884d30d063e874787d8b92e61`<br>register FIN_A identity (AUDITOR + FIN_B): `0xc7e14bee2ba208469aa0e7229dfc30ad73f4fefd20b0a91420e2daff51441bb6`<br>register FIN_B identity (AUDITOR + FIN_A): `0x086d78b2d3c0bcd37c25af1690d0311adbb874e1bb08be64155edce993dd7c17`<br>unpause token (AUDITOR + FIN_A): `0x064386537a3566b9c7594a3128d1525baecad3e5a8e334dcec8edd5d33221a47`<br>mint 80000 units to FIN_A (AUDITOR + FIN_B): `0x73f60b332adf7882815eaa364fedf5ec38c7542e4c9b59a6c9841d8668f11db7`<br>forced transfer 30,000 FIN_A → FIN_B (AUDITOR + FIN_A): `0xcbfcd8eef2177faf461616c0139bcc4d4c58c1ac399e80922998186538b4d288`<br>FORGED: mint to OUTSIDER, FIN_B named but OUTSIDER signs: `0x40490d027e9b97137de5cb1fb790bc98db0d5b88f2d21ae03ebe8161787e2619` **reverted** revert<br>FIN_A transfers 1 unit to OUTSIDER (compliance): `0x770e9dd019bb3707b0fe8a4e7b7876027c3cabbe863fcff673060f424df327e5` **reverted**  | Mint and forced transfer with 2 signatures; forged signature and non-eligible holder refused |

## History

v1 (P3–P5, superseded by v2 on 1 Dec 2026 for change orders 8 and 9). Its tx hashes remain valid history.


Explorer: https://dashboard.qorechain.io/explorer/tx/<hash> (accepts Cosmos and EVM hashes). Machine-readable copy: `deployments/diana.json`.
Deployer/operator: RELAYER `0xdad74F947a76C30dEa4aAB69c95BF56E2fd9Fd6B` (demo key, not Maris's wallet). Git commit at deploy: `d4238b2991e6`. Deployed 2026-11-30.

### Contracts (current)

Deployed 2026-11-30, git `f7175c114112`. Settlement token: **HarbrTestUSD (hUSD), a labelled SIMULATED test token**, 6 decimals, 1 hUSD = $1, so the worked example uses its exact numbers. Faucet fUSD could not be converted to ERC-20 (OPEN_QUESTIONS Q7).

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

### Demo roles (six parties)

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

### Demo runs on Diana (P5)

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

### Relayer (P4)

Operator: RELAYER `0xdad74F947a76C30dEa4aAB69c95BF56E2fd9Fd6B`. Window scoped to KeyBinding, ObligationRegistry, OfferBook, CollateralController (17,280 blocks, 100 txs): `C2676FCA9E70DFA9897B87EA9A76A69655752374E98BBE640EE8F6E585A0982E`.

| Smoke case | Result | Tx |
|---|---|---|
| Signed RegisterObligation (SMOKE invoice) | success, ObligationRegistered | `0x4e2ae38b21c8660cfd3e65a790f6bb5db6dce2f1e86f9d4281de68e3e0a9b0b2` |
| Tampered signature, submitOnRevert | **reverted**, `BadSignature()` | `0xaefa1ff37786c3570183f35ba094eae22e2e2715f96ca375decc00e5c9845e2d` |
| Tampered, no submitOnRevert | HTTP 409, nothing sent | — |
| FIN_A approve 1 hUSD (own window `091D9758…5996`) | success | `0x0a238b00b7b6d7effff9f729a0de552106a4f9569de51bda22cb241646e47190` |
| FIN_A fund(1 hUSD) | success, liquidity +1e6 | `0x220d99ce637c1714f0847e77388beddcf51bef93beb2283abdce700516f52824` |

### Live PQAuth test (real ML-DSA-87 precompile, P3)

| Case | Result | Tx |
|---|---|---|
| 6 × bind with real signatures | success, ~297k gas each | see roles table |
| Tampered signature (1 byte flipped) | **reverted**, `BadSignature()` | `0x515b449eaa2a887bbd92a6686cb57336818cae540cae2de50fbcfb0a22ce37e1` |
| Replayed nonce (valid sig, nonce 0) | **reverted**, `WrongNonce(0xbE63…f7a7, 1, 0)` | `0xa85b54fe82bbbb0ab59eb71afff269fa4e11c94e81d6f314445562c7abb23a7e` |
| Tampered signature, first attempt (900k gas limit) | reverted, billed 450,000 (50% floor) | `0xf2c9ef89a14a700d8e9cfd058cd7f621ab717dfbdeb9048b9a9886973c92ad61` |

### Spike transactions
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
