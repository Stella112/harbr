# Deployments — QoreChain Diana testnet (EVM chain id 9800)

Machine-readable record: `deployments/diana.json`. Explorer: https://dashboard.qorechain.io/explorer/tx/<hash>.
Re-verify everything against the live chain with `npm run judge` (no keys needed).

## v5 contracts (current) — deployed 2026-12-02T15:37:31.032Z at git `c276ca2aaee0`

Deployer and relayer operator: RELAYER `0xdad74F947a76C30dEa4aAB69c95BF56E2fd9Fd6B`. Settlement token: **hUSD (HarbrTestUSD), a labelled simulated test token** (OPEN_QUESTIONS Q7).
Parameters: grace 600 s, default after 600 s, Shipped 6000 bps, Accepted 8000 bps; pool limits per exporter / buyer / single = $100,000 / $150,000 / $100,000; pool manager FIN_A; 2-of-3 committee AUDITOR, FIN_A, FIN_B (demo keys).

| Contract | Address | Deploy tx | Block | Gas |
|---|---|---|---|---|
| KeyBinding | `0x382cEB3548f20579Ae2925fb8Aef6Ff7300974A8` | `0x46dbf173e15f5fc390e6b268eaff1a53ef588ba426d9ee36e2ef17d0fdd02554` | 11078951 | 729639 |
| PqHolderEligibility | `0x9Ffb3ae397a553d7F63B9e7826c4d6d5C93aa82b` | `0xb7bb2407869a1cbcd8971d82e5e7e309772683a9ba9c18615caa018d9628add3` | 11078959 | 175347 |
| NaiveInvoiceRegistry | `0x3D7Dd0E64c3E602aa2aC211AeF82C40Cbb882D9c` | `0x7b0f5c409c5c20ae6da8ba6e6b424f65b6f9e439bdc9444e7ed7ba496ef2bfe5` | 11078971 | 454314 |
| HarbrTestUSD | `0x50575b19565EE9f00c354B0C4d1Dab138d6307Bd` | `0xeb31cc465a75bb6ec308ce13efed18335101ee318321cdb19ef048ab30230d0b` | 11154143 | 920044 |
| CreditHistory | `0xF84480C9a7aEe9d0dBA2076c3f2Bb8202deD8Fa1` | `0xd3e1bc7daa03ba4d505e6c6db823e4079525dd4fdd276a67565e0e81ea33e3f8` | 11154147 | 1165842 |
| ObligationRegistry | `0x34b43669D54361E0969DCdf0b5A4Bc1fD77086D2` | `0xedd1215854e7cb89d3949baf28b30892aeb689ec7ce91cf43255010bf3deec29` | 11154151 | 2952780 |
| OfferBook | `0x3aa3F3C7Ff25C04bbfaDCDFb1547628895ddB4f6` | `0x0306f5ca4f6d4ffc9036cf61d35b223a181c5aeab11ae58e1f759c7b75093502` | 11154154 | 2221549 |
| PoolCommittee | `0xb654AD26a4d1172E46aA2B8D230c295b5313Fc0D` | `0x13283303fc246eb8ca0cbf2331b37a19f1810f1248d7494fdf1b9f6f0f604f1c` | 11154156 | 991223 |
| HarbrPoolVault | `0x6d3E3979e9C70BD65b048c80038204400a7E4927` | `0xe3ace390e72473f56e6523386a94cb479f51fd8482e87a584b886a88c367eaf9` | 11154159 | 2881153 |
| CollateralController | `0x95A5BBf132501DD55f502d484aEcd2322e28846D` | `0xe1cb0d3ddb8e6d30e57172a6236cea5c8cf552721c0cc824cfcf57214f2aee40` | 11154162 | 2057595 |
| BuyerProgram | `0xc26010D1f1fAe9a47457C95D1cf91652EDB1E0b9` | `0x019340219ae680a7a549064d0d101a6bc2ae16c9cc5f1816afb6d5c1db4f5710` | 11154166 | 2062403 |
| Lockbox | `0x2e1D5D4183DCdbEE2102A9c8fe4337996A6C4621` | `0x6a1950022bda53968f645d294701c894af9796d11456b0692355c764989cd6a4` | 11154169 | 2537044 |
| DisclosureLog | `0xC96FC21490304656746DCa435fAB09d7b2E82c34` | `0x6ea3c2c80b5aca823b14bf83ad7a5e6cf4efce7c50a58175219aed604401be51` | 11154172 | 1042837 |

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
| deployWindowTx | `B374CB2C890A68BC5DD1116E2DD818718486F228DA745E80B872333EF800FA4F` |
| reg.wire | `0xc5674b64b00b4da8600d58ba22dcb8b61e3db5a1e9fbc42dc6989e0c9b4472d0` |
| ob.wire | `0xa0ba0e278c1b66d8b2283641a609f81c4bb0db25bfca88943b3dc5ff1e9e4345` |
| cc.wire | `0xadd6b5a0b3aeecc4c1fc2208da30ed73c07d80bf1d4b6bfa918b00a5a06a4c83` |
| ch.wire | `0xd7fa15ab0d56c9d13e98651ae4ba6e11bbe32286f2666203b919a22016c348fd` |
| prog.wire | `0xc7a6db6172dc65e534d2cf83a4174c1a20e3c870619cbafef908336150f23587` |
| pool.wire | `0x71df0ecc2bdae1d9cd7078d0bf789135baa15cb58a49b9c9e4e992baef6ba0ee` |
| committee.wire | `0x732ef38db696bd29ec9e5be96d76f67e481c4765f551afc621d00468e5519599` |
| mint EXPORTER | `0x565c68c980c0f55bf6eb6fdac6df52b78326eaa88d0b10d53cf0585aed981bd4` |
| mint BUYER | `0x9c092bfe1af87fe0f63e1038afde6d825ba68b643d0fe02701a16648a57ea3fc` |
| mint FIN_A | `0x69e78365c23be445e77a3bb559c37020a41dabce97e1df8edebae7693e9b94e4` |
| mint FIN_B | `0x60c6514aa26c052c5a5e8ed70c2cafab5562259ca225b8b959a1789fb92e1334` |
| mint SUPPLIER_B | `0xddc38bcd4b1da79c2d1a891a2c7dceb409c1a30f16b83ccaf99de22fe653a27e` |
| mint BUYER_B | `0xaadcecc60c864f165241aca17b3aba0983b6a54af508e057e20249eae2b6ea58` |
| mint DRILL | `0xcec966fa11b08804f49d1544171ad9f46f6839a2bdf07432dd20ac586ea4fbb8` |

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
| BUYER_B | qor1xwhwgedduz72zvwe7h70z36veyegc3pngvssxv | 0x33AEe465AdE0BCa131d9f5fCF1474CC9328C4433 | `0xebd81070895df46ff74557afea1b8149c9fba654f29bb2f56ec94182420b7473` |
| DRILL | qor1fh3shv9qqtz9lp80xkmrs80lse53902v620fqv | 0x4DE30bb0A002c45f84EF35b6381dFf866912BD4c | `0xc374e53c2fa8533d79e6839e6251c2ef5a16892549fbd39b96214a8adcecd9c8` |

SUPPLIER_B (v2, fictional Nigerian supplier): funded 8 QOR from RELAYER (Cosmos tx `30525B88ED48528C00FB174DCEF7AE82E324EACCFFAEDFF634FFD370D8DC31A8`), ML-DSA-87 registered (`E82BA1BD3494A622A79F669CF2CE24478B2B06A756EC9403A73B09755E8D4378`), ML-KEM-1024 registered (`C3723EADB03B82CE410D71C75A248A3DC1762DF3FDFB5AE9FBCDB8642A820B34`).
OUTSIDER `0x104456304833B21508815998df2f8A35d0C7E888` deliberately has no keys.

## Latest complete demo run: MXGQF (scenarios 1–18 on the v4 contracts, before the v5 token upgrade) — 80/80 checks passed (`deployments/demo-runs/`)

| # | Scenario | Transactions | Expected |
|---|---|---|---|
| 1 | Exporter seals docs, registers $100k cocoa invoice; carrier ships, buyer accepts | register (exporter ML-DSA): `0xb74d428195cf14fd0060ed85f97b7ad38b60c7fd262046a91e0006ea3d16b775`<br>confirm shipment (carrier): `0xddceb4974066c4a5d653bd360fd79f61c6d349f6fdf98593c4bd483d41963500`<br>accept (buyer): `0x8526b0cf98700c671d871bec771f6e14f74b104c5d8809b0d0bd2a9436015501` | Shipped → Accepted |
| T | Disclosure tiers: FULL → buyer, SUMMARY → bidders, TOTALS → auditor; full pack to accepted financier; auditor request | disclose 1: `0xd99e51d90543538f576e80ad5f2ad15d5e8161236f024304d21831fc649028ac`<br>disclose 2: `0xd33e514167b9e753793fee524d3bafb13a98db2448090b9cfd85abf11adee8c2`<br>disclose 3: `0x4dff7d74be3eb14103097e58f47c27ddeea90c1c4c6b94d2f8c9076eba5506d8`<br>disclose 4: `0x1fc31ca6af76a130780133d4a66c5b43a38c986b5997ce4d7643183f097f19aa`<br>full pack → Financier A: `0xef156c98cf2711a631d9bdb21ccd483d283f25bdb1331a2a7de5a35f42c978b8`<br>auditor requests full pack: `0xd8aaddc9d808e49f2ce034287ff9a7bffd5b25e42ca37c83d41b0789c47543b6`<br>fulfil request: `0x0b1164015115b37b49e5f83dc9e82b5d6ba83072fb33a4fb0d350c22dfc09819` | Each hand-over logged |
| 2 | Financier A opens the docs; an outsider tries | Decryption is client-side, so there is no tx. Proof: the run's checks 2a/2b and the 'open as a visitor' button on this page. | Client-side: A reads, outsider fails |
| 3 | Financier B registers the same invoice under a new id | duplicate registration: `0x51439c47969647657e3338f15fd8f20cd02c6a227e03f83db904ab2c1db2f15f` **reverted** DuplicateFingerprint(0x970720aa49cdfdbfd714d3afe447c32ac659d1645fc1b0921a25575343dfd5ae, 1) | Reverts DuplicateFingerprint |
| 3b | WEAK CONTROL: NaiveInvoiceRegistry finances the same invoice twice | register 1: `0x5c7e95444d3708c9c3f3141d3624f90e62c7d0f74875b221efc226570a44a87c`<br>register 2: `0x7188ad25ee7908896546479df07109cd9eef13c0d8cb6ef70b277943043dc1d9`<br>finance by A: `0xe69e708858560266c6e9e8234833812464d178b0c176cc2267b7723849730ed8`<br>finance by B: `0xeba265cebf6c9e9e8f9d6342c242698e386378cd168328a79a16a3d84acad190` | All succeed (that is the flaw) |
| 4 | Sealed offers from A and B; exporter accepts A | offer A: `0xb6af19612baf1ffdadcdf51445ce88616042db235765fb605c01fe009bbab918`<br>offer B: `0x93653184a5552111369f0f30c7edaa639c1025b764a6f5a16a5179dd3e432db7`<br>accept A: `0xbd6052da3ada745d3ad8a16e77daf3954b991f5248d67f44ed1ed98a08798758`<br>fund A 1: `0xb984d93167697aab3c88a4ffaaf667731886b0fa0f98f698309ea795e64cc0bb`<br>fund A 2: `0x02e1750012fbc1cf085307d9dbb855bb91f639ce9a7e23314f1889efd1df145a` | Terms hash on chain |
| 5 | Draw $30k, then $60k | draw $30,000: `0x5e5742680d66b8d158b6068e1b6c4e5d9c6a278f1e19e62da6c545ced66a7ae9`<br>draw $60,000: `0xcde3adb49ce365d27d45913547ca93e5c4f670f7b696e0aa17cce97933f80163` **reverted** OverLimit(60000000000, 50000000000) | $30k ok; $60k reverts OverLimit |
| 6 | Draw $50k | draw $50,000: `0xe5a13a6a6b0fda65ada55f9a6e86dd7ba0f4b1713b1b729b2f720196647e711a` | Succeeds; limit fully used |
| 7 | Forged buyer acceptance | forged acceptance: `0x369ed96f9ac6b9c3b4918579528c47445779020fc83bb55c14a2953f265216c4` **reverted** BadSignature() | Reverts BadSignature |
| 8 | Buyer pays $100k into the lockbox | approve + pay 1: `0x611e14d635cf19a7488b20f549bb7ef99f3619a6134ff9fb6b790fb98e84a012`<br>approve + pay 2: `0x0734ef3a7a20c4812ba4710af57b25cc455e9ec04031e4941766e20470571008` | Financier $81,600 first, exporter $18,400, Paid |
| 9 | Draw $65k at Shipped (Supplier B) | draw $65,000: `0x719539e07c0c8988e9a532e682e41e4c372ff6c07a149da8dec7117976ebce50` **reverted** OverLimit(65000000000, 60000000000)<br>draw $60,000: `0x86bcb994bfa78acb0c524c273aa0d726886df57159e4b020ffc6bd61be5c0e41`<br>buyer accepts → 80%: `0x6a091079148f414969ff37fa1d6a33f5d6219119b7ba430284a1e16f2651b5da` | Reverts OverLimit; $60k succeeds |
| 10 | Exporter reaches Tier 1 after demo history | Tier-1 invoice setup 1: `0xa9253a3d257da4e598ad9e4cfabab25eaf51b34e5486a7f889073b99cf9bfa20`<br>Tier-1 invoice setup 2: `0xb970ee77611355a148409dcbfe7445cd7e477b043c5238bdebdbac4ead406d77`<br>Tier-1 invoice setup 3: `0x0ec2d6f228afc9c9a386094d38c6d662e838dab4ea25668f34036e3c41214361`<br>Tier-1 invoice setup 4: `0x920a9e8a94aeb5a124a81974cc11b2288ca2f4e38b169128fb8997b23d9f3cd2`<br>Tier-1 invoice setup 5: `0x6c1628a70471c3ab6bb59f5208c94b192946ef8062a0bcbb8c675b0c85e2c984`<br>share history (HistoryShared): `0x5b3cd8b0efd129cf7667a69a8a8219326c638d528c5695e25bbbfda23cdf07c1` | Accepted limit $85k |
| 11 | Buyer program: early payment on the $50k invoice | create program (buyer + financier): `0x97817f5e9d89096833f5dcb8555c62c109efcce8af8d675e2b9af68308cd62d1`<br>approve 3 payables (one tx): `0x67e5821c1ea69df61ad30f80616ad3b59672526d641e2b3f43d9ebddb871f750`<br>early payment: `0x0aad7e71d906f5c642196a0977d4fa6ff3a42a5c41c5dc6b76b03484369252a0` | Supplier receives $49,260.28 |
| 12 | Pool funds a draw and is repaid with a fee (v4: 10% of the fee to the first-loss reserve) | deposit A 1: `0x075f6277ba625ad598ed52e6ca59a8dd08f310b775f85208cfb828144d3e68ee`<br>deposit A 2: `0x8b5abd93a26fd19df4dd0b7611f79cc5a8634b7eb31021db3c9bd6ae974d305a`<br>deposit B 1: `0xf6d457cbbb62bb9b5b136a1986668c740df5bfe7095b8ced3ceaae742f014a89`<br>deposit B 2: `0x9623fe3c5c83246bae47ea8047bc0aaef989c0ce001b4b426d809719b029eae5`<br>pool-funded draw: `0x86080e246c627e33fd04c8f586a2ade2eac50b963386a7cdc0a5660eb82adb83`<br>redeem A 1: `0x111071868e774be4b087fd8e0db8347b74e52df932b225770f5fb6fc96c7f078`<br>redeem B 1: `0x0a0aedbbf6f039f1470b477eb3aba153fd3de06fdd082a54820fc114b7ce6476` | Share value up; A $100,599.99, B $50,299.99 |
| 13 | Pool pull above the buyer exposure limit | committee lowers buyer limit (2 of 3): `0xd3a0a73a5269e4222d1a3b145f32de3c19c4025da61945b879ddf1e809247904`<br>pool-backed draw: `0xa7e961e97a83298612352b37309d6a50475d65f52244fb7fad479b24ffc777c2` **reverted** ExposureLimit(0x6275796572000000000000000000000000000000000000000000000000000000, 50000000000, 40000000000)<br>committee restores limit: `0x4ddd2135f6cb585221782b7172d122e6a78e680f751d211e6482aa416a2abfea` | Reverts ExposureLimit |
| 14 | Carrier confirms delivery; $10k credit note (seller + buyer) on a $100k invoice with $80k drawn | confirm delivery (carrier): `0xd391aac049023eca20903d94789c82386d62818e6d8e6a96c6475ff8dfa18c99`<br>credit note (seller + buyer): `0xdc142f1273fee4f90d9e1e09635a968b0b1427f7541e8080fbcf80058fce5a55`<br>draw while short: `0x0ef69af60fd3926cd0de675674ed6d4df2335f45cd73f2ce4147dc9051c4bd05` **reverted** OverLimit(1, 0) | Face $90k; MarginShortfall $8k; new draws refused |
| 15 | Buyer opens a dispute with sealed evidence; seller + buyer resolve it | open dispute (buyer): `0x3c0979a31e653d0172528a17bcc58f2e5709bf14d71defad45e2fc8533c55275`<br>resolve (seller + buyer): `0xd25775ade4d6c21ac3b65e87acfd49f2db8d625eee0b2c42f88e68d342a35358` | Leaves the limit; resumes with a $5k adjustment |
| 16 | $60k draw split 60/40 between A and B, repaid at 2% | accept syndicate: `0xbf841bffff08913d955220d20722e37081622ba05dc0f702f6b0adf0eb155d21`<br>fund 1: `0x54cf3e0a0994ce9e0044b26ed1a15f8738f024f8341cbaa84379c58950553193`<br>fund 2: `0x546823fc461e92c26478125df782fdf5d1fed3d88477cd4fde97c149445eebf7`<br>fund 3: `0xf3a31bcaf0c6197ecca844997e278b59d27fdf6fba05dcbef8cc628f90433f1f`<br>fund 4: `0x63423515738c62e820a5d48d4c2516ccb8bcc8cc45ef58f3c79cb2665fff57ef`<br>draw $60,000: `0xbee2d4592ba8b776ed025bde546bc612f57fa7248e4c31192295645d1ca92e76`<br>buyer pays 1: `0x4af600b098703b9bedc427aa8875cea1ebde78365d6e2f7debf1738916332181`<br>buyer pays 2: `0xb57a18ac6bb8c3b294feae7eb325cf3baa8b0054eb449bd36f25044d5031f722` | A $36,720, B $24,480 |
| 17 | Auditor group (epoch) keys: AUDITOR_B removed at rotation | Client-side, no tx. Vault ids: epoch-1 key 0x037703d61dcf12536836d5d2d6bc0f5c539ec2cb1c44230ff98de6c3b2718c5e, epoch-2 key 0x574f46fcf4fd81d39f36bd15715eda0998c03c3e8faff280df60a09cee62a3e4, epoch-2 totals 0xe914f4751266913619c3d61c9f4dfd9488baa68adf9840a7fdf43d330c45a8b2. AUDITOR_B on epoch 2: ✗ OPEN_FAILED / UNKNOWN_EPOCH | Client-side: B reads epoch 1, fails on epoch 2 |
| 18 | ERC-3643 participation token for the financed receivable, 2-of-3 ML-DSA agent | window (unscoped, operator): `1B826C0A3FBB5F40DF240B966D356D7EFBCAF8CE280F50F1669A3E6BF06FE443`<br>deploy MultisigAgent (2-of-3 ML-DSA): `0x6340273602b0afad77585063298c5c689f1ea389ed35f5b7a3123d8c0bbf6055`<br>deployTREXSuite: `0xa2a5b5cf689990afa624e6838391438ab6beed0d1dfe5ea2b1bf6fbb2af7506b`<br>agent.wire(token, identityRegistry): `0xcf9f80f97ca9e0db515294d049a2d1dcc9b7f2e683a399962321e3582f1ed00f`<br>register FIN_A identity (AUDITOR + FIN_B): `0x47a5cb9efdfa3c280d2128b7ca1d55156d7fd96397eea5313d82e3496975a599`<br>register FIN_B identity (AUDITOR + FIN_A): `0xf4c0e8ceae017f13ed9fd99d51c05223c0c2c6376ef51eeae4be17bd73dd543c`<br>unpause token (AUDITOR + FIN_A): `0xbb4a55fef472c83f7fd1fdeda1cdf075c3491a8681075dee139d95ec014a77dc`<br>mint 80000 units to FIN_A (AUDITOR + FIN_B): `0x3de740854ec6bb26be45dc279f8364964e747bc19a1f32aa729fef46efc6cfd2`<br>forced transfer 30,000 FIN_A → FIN_B (AUDITOR + FIN_A): `0xef21c596ea694f25bf0429056bba2408470a87ecddc2c2bc132a9ecfd8f4157d`<br>FORGED: mint to OUTSIDER, FIN_B named but OUTSIDER signs: `0x92545c9b97d3acd62a7b3a1b16b47b47065620294b613c8e7cfabbba2dc7b4f5` **reverted** BadSignature()<br>FIN_A transfers 1 unit to OUTSIDER (compliance): `0x7a45cd00a2523ea7990e43d8e5a0e55d3a31122cd9c6d95828ccaa8c91e34dff` **reverted**  | Mint and forced transfer with 2 signatures; forged signature and non-eligible holder refused |
| 19 | v4: the same invoice number split into $60k + $40k; an IRN reused under a new number | register part 1 ($60,000): `0xa566d067d837ab762a7f2cbbee1c5d65e87ff72b39445f4239f4df8232c8bc22`<br>register part 2 ($40,000): `0xeda95bde36c86140357c299eef9fa151b679b75a3d038f8a0b6b3e4889fc28cd` **reverted** DuplicateInvoiceKey(0xdcf54097c89cade292bfb5c9b6c12fb39f99dafd79d2f0da160e89800d5729d2, 16)<br>register with IRN: `0xe504a741daf838e881db90abfd900563f3c9a64749bb135086c456581b18aed0`<br>same IRN, new number: `0x2d99d9bfdee973d35d1fd3e67f191c8c96b7307d11dd832e3de78da118c88024` **reverted** DuplicateIrn(0x47436bab8d09d54f289c66ddd82580b1249437c0e1a8cee826dff17b3c038e61, 17) | Reverts DuplicateInvoiceKey; reverts DuplicateIrn |
| 20 | v4: credit-history wash-trading guard | Read from CreditHistory: EXPORTER {"paidOnTime":7,"defaulted":0,"qualifyingOnTime":7,"distinctCounterparties":2,"tier":1} · SUPPLIER_B {"paidOnTime":7,"defaulted":0,"qualifyingOnTime":7,"distinctCounterparties":1,"tier":0} | Exporter Tier 1 with 2 allowed buyers; SUPPLIER_B with 1 buyer stays Tier 0 |
| 21 | v4: the committee removes the carrier; a pool draw for its shipment | committee removes CARRIER (2 of 3): `0xd2952d344378cbbbacaa0f08e5844c89ed2afee65fc852e203e1595ced70b852`<br>pool-backed $10,000 draw: `0xd801fd06213136b0abd9cd02c557939247a614ec4d5160ccd9f5aff32993b852` **reverted** ExposureLimit(0x636172726965724e6f74416c6c6f776564000000000000000000000000000000, 10000000000, 0)<br>committee restores CARRIER: `0xdecdbf444eddd4d25e66ba33babb22e80353c1656c0f587d3bc3792540ace20e`<br>same draw: `0x0a4a5ff8acd363d07e61ff36ae3e447162e2bfd16edbda2dc7fa3636adca262f` | Reverts ExposureLimit(carrierNotAllowed); restored → succeeds |
| 22 | v4: a pool-financed invoice defaults; written off against the first-loss reserve | mark overdue (anyone) 1: `0x1fbf3d202f8abec9a5bce2afe5dd1f68e111e3bf80b9b9389f18b36ebcd2ecbd`<br>mark default (anyone) 1: `0x58e4c1c4ce3634ab8acef3e9cd2f9bc242a07a97fb0ec01a75e733ca2a54b0bf`<br>write off 1: `0x733c3d5f857935d7db0c19696c61487d5bd8b90dafaca9d3d1c08a3e00d8b143` | Overdue → Defaulted; reserve absorbs the first part of the loss |
| 23 | v4: the relayer is down (relay-self, as in BRONT) | relayer unreachable → exporter's own account registers: `0x74c3246c55c350ef3a3c92aa17e34fa44cd4490bf2fbf8f59c788753ad6c3b4d`<br>tampered intent, sent the same way: `0x9250efe80d1bb82f88f9b5e6cbead07b9c9c36169b373e6ccba873798f545dda` **reverted** BadSignature()<br>AUDITOR's account delivers the exporter's intent: `0xd462e1da3469e725e659182cd4cb3cd19f9c03526964b4ab9b2bd1ac245529b6` | Own account delivers the signed intent; tampered intent reverts BadSignature; another account delivers it too |

## History

### Superseded deployment (replaced by v5 on 2026-12-02: v4 (2 Dec): replaced by v5 after the Q-Day drill (W1 window race): ML-DSA-authorised token moves and PQLock on hUSD and pool shares; its heading said v3)

#### v3 contracts — deployed 2026-12-02T09:37:28.997Z at git `0dca892ee1e7`

Deployer and relayer operator: RELAYER `0xdad74F947a76C30dEa4aAB69c95BF56E2fd9Fd6B`. Settlement token: **hUSD (HarbrTestUSD), a labelled simulated test token** (OPEN_QUESTIONS Q7).
Parameters: grace 600 s, default after 600 s, Shipped 6000 bps, Accepted 8000 bps; pool limits per exporter / buyer / single = $100,000 / $150,000 / $100,000; pool manager FIN_A; 2-of-3 committee AUDITOR, FIN_A, FIN_B (demo keys).

| Contract | Address | Deploy tx | Block | Gas |
|---|---|---|---|---|
| HarbrTestUSD | `0x59649FA502a70AFE1f4FF9a921f52606fd876779` | `0x0d59d05a3122a9648783d893c652d1fa0fc942252797bb3c17273ce52ac01669` | 11078949 | 383666 |
| KeyBinding | `0x382cEB3548f20579Ae2925fb8Aef6Ff7300974A8` | `0x46dbf173e15f5fc390e6b268eaff1a53ef588ba426d9ee36e2ef17d0fdd02554` | 11078951 | 729639 |
| PqHolderEligibility | `0x9Ffb3ae397a553d7F63B9e7826c4d6d5C93aa82b` | `0xb7bb2407869a1cbcd8971d82e5e7e309772683a9ba9c18615caa018d9628add3` | 11078959 | 175347 |
| NaiveInvoiceRegistry | `0x3D7Dd0E64c3E602aa2aC211AeF82C40Cbb882D9c` | `0x7b0f5c409c5c20ae6da8ba6e6b424f65b6f9e439bdc9444e7ed7ba496ef2bfe5` | 11078971 | 454314 |
| CreditHistory | `0xBf0cAe232428D26412eFdb6767F309F1BbC794eA` | `0x82dfe14ecda56d065d1ab2e86d03044ce9347a17b707835bc8ff744f9cc6d8d3` | 11139410 | 1165842 |
| ObligationRegistry | `0x4e825006388BF0600266fFc334EA2a2b088aED39` | `0xce11e79fbc3fdef62f911970f350458758dc5d51969fbe4638422d9915ffa9bb` | 11139412 | 2952780 |
| OfferBook | `0x5924C76e7105a38a3280D3B1F9FEce696dC31dB9` | `0x5655cc47aec79e066d03a73ce3b086e4370e58aa8ea2430ee3b3171eeb2abcb8` | 11139416 | 2221549 |
| PoolCommittee | `0xD11Dcf4af026E922253614c462EaAA79BB7183A2` | `0xa44d984af414be9c5a955f182262b8d32b285f311e59bf3b33e481fbc68a94c7` | 11139418 | 991235 |
| HarbrPoolVault | `0x3a82439eA4A6f55fa93a8ED17cd3cC00f5FcFa82` | `0xfd909a0ad84e1336be9cb4820914885ef15ce300c3013f461561f25c5e413c96` | 11139421 | 2337178 |
| CollateralController | `0x5f1eb7a9c8f822e7687156B9290EaE27102f0a1d` | `0xd7e4f99d37a1353cb33ffa950d8fc656392694c90b46835d2f69f4a42f53fd99` | 11139424 | 1953564 |
| BuyerProgram | `0x04F174394F98FB6bB6872Df9F643E4a644975962` | `0xa0df9c5b872edbf435a229b04aa0cc9b4aeea5c52bcc41269742e508242b67e5` | 11139427 | 1950366 |
| Lockbox | `0xE816dc2C64259B7B4AA2F708646fbCD46a2c9581` | `0x15799c8f84fccbc9168588526719bdadc64297201e1275ba128cd5ec0d85a9e3` | 11139430 | 1593378 |
| DisclosureLog | `0xE8730E53e495ccbA4df29F2D3974F7C7441543AF` | `0x9bf566bc23139e7b3e0976d4fce6867b85ad0878731c24208030b7d451224b05` | 11139432 | 1042837 |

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
| deployWindowTx | `CA6A79749249A790F376C8C0A4A819D2ECDC150D135ECBF1AD148D62316B87D2` |
| reg.wire | `0x20bdd739fc0a1ec69276b77b2485e3554007714b4f170ad99215a5ac8dd9679a` |
| ob.wire | `0x1524b5cc7904714e59601b4f97e50cbac7bc14e1e215a46da1d2c40747b93f86` |
| cc.wire | `0xf86a70647aa73d82e7e8a7df296e69b64e0ae775e8a091e88a892caf4f167d2f` |
| ch.wire | `0x021aaaf2abf3631590b7af5ecdeabcf83b162a96f4dde0274c579f413c1d7abc` |
| prog.wire | `0x03627a5ae2015c988b34c12ad674882f68b96032ddaaa63dad1fe8f29c02f607` |
| pool.wire | `0x9a2803570a890d3b3934c4aeb9693e2a0bab9ac4dbba1784cbb7eaf33875368d` |
| committee.wire | `0xa4b5e690f8e3735cf69cc2620041acafd3c0580048233cb4268202ebb5c9442f` |

#### Parties (KeyBinding, validUntil ≈ 90 days)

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
| BUYER_B | qor1xwhwgedduz72zvwe7h70z36veyegc3pngvssxv | 0x33AEe465AdE0BCa131d9f5fCF1474CC9328C4433 | `0xebd81070895df46ff74557afea1b8149c9fba654f29bb2f56ec94182420b7473` |
| DRILL | qor1fh3shv9qqtz9lp80xkmrs80lse53902v620fqv | 0x4DE30bb0A002c45f84EF35b6381dFf866912BD4c | `0xc374e53c2fa8533d79e6839e6251c2ef5a16892549fbd39b96214a8adcecd9c8` |

SUPPLIER_B (v2, fictional Nigerian supplier): funded 8 QOR from RELAYER (Cosmos tx `30525B88ED48528C00FB174DCEF7AE82E324EACCFFAEDFF634FFD370D8DC31A8`), ML-DSA-87 registered (`E82BA1BD3494A622A79F669CF2CE24478B2B06A756EC9403A73B09755E8D4378`), ML-KEM-1024 registered (`C3723EADB03B82CE410D71C75A248A3DC1762DF3FDFB5AE9FBCDB8642A820B34`).
OUTSIDER `0x104456304833B21508815998df2f8A35d0C7E888` deliberately has no keys.

#### Demo run MXGQF (1–18, v4 contracts) — 80/80 checks passed (`deployments/demo-runs/`)

| # | Scenario | Transactions | Expected |
|---|---|---|---|
| 1 | Exporter seals docs, registers $100k cocoa invoice; carrier ships, buyer accepts | register (exporter ML-DSA): `0xb74d428195cf14fd0060ed85f97b7ad38b60c7fd262046a91e0006ea3d16b775`<br>confirm shipment (carrier): `0xddceb4974066c4a5d653bd360fd79f61c6d349f6fdf98593c4bd483d41963500`<br>accept (buyer): `0x8526b0cf98700c671d871bec771f6e14f74b104c5d8809b0d0bd2a9436015501` | Shipped → Accepted |
| T | Disclosure tiers: FULL → buyer, SUMMARY → bidders, TOTALS → auditor; full pack to accepted financier; auditor request | disclose 1: `0xd99e51d90543538f576e80ad5f2ad15d5e8161236f024304d21831fc649028ac`<br>disclose 2: `0xd33e514167b9e753793fee524d3bafb13a98db2448090b9cfd85abf11adee8c2`<br>disclose 3: `0x4dff7d74be3eb14103097e58f47c27ddeea90c1c4c6b94d2f8c9076eba5506d8`<br>disclose 4: `0x1fc31ca6af76a130780133d4a66c5b43a38c986b5997ce4d7643183f097f19aa`<br>full pack → Financier A: `0xef156c98cf2711a631d9bdb21ccd483d283f25bdb1331a2a7de5a35f42c978b8`<br>auditor requests full pack: `0xd8aaddc9d808e49f2ce034287ff9a7bffd5b25e42ca37c83d41b0789c47543b6`<br>fulfil request: `0x0b1164015115b37b49e5f83dc9e82b5d6ba83072fb33a4fb0d350c22dfc09819` | Each hand-over logged |
| 2 | Financier A opens the docs; an outsider tries | Decryption is client-side, so there is no tx. Proof: the run's checks 2a/2b and the 'open as a visitor' button on this page. | Client-side: A reads, outsider fails |
| 3 | Financier B registers the same invoice under a new id | duplicate registration: `0x51439c47969647657e3338f15fd8f20cd02c6a227e03f83db904ab2c1db2f15f` **reverted** DuplicateFingerprint(0x970720aa49cdfdbfd714d3afe447c32ac659d1645fc1b0921a25575343dfd5ae, 1) | Reverts DuplicateFingerprint |
| 3b | WEAK CONTROL: NaiveInvoiceRegistry finances the same invoice twice | register 1: `0x5c7e95444d3708c9c3f3141d3624f90e62c7d0f74875b221efc226570a44a87c`<br>register 2: `0x7188ad25ee7908896546479df07109cd9eef13c0d8cb6ef70b277943043dc1d9`<br>finance by A: `0xe69e708858560266c6e9e8234833812464d178b0c176cc2267b7723849730ed8`<br>finance by B: `0xeba265cebf6c9e9e8f9d6342c242698e386378cd168328a79a16a3d84acad190` | All succeed (that is the flaw) |
| 4 | Sealed offers from A and B; exporter accepts A | offer A: `0xb6af19612baf1ffdadcdf51445ce88616042db235765fb605c01fe009bbab918`<br>offer B: `0x93653184a5552111369f0f30c7edaa639c1025b764a6f5a16a5179dd3e432db7`<br>accept A: `0xbd6052da3ada745d3ad8a16e77daf3954b991f5248d67f44ed1ed98a08798758`<br>fund A 1: `0xb984d93167697aab3c88a4ffaaf667731886b0fa0f98f698309ea795e64cc0bb`<br>fund A 2: `0x02e1750012fbc1cf085307d9dbb855bb91f639ce9a7e23314f1889efd1df145a` | Terms hash on chain |
| 5 | Draw $30k, then $60k | draw $30,000: `0x5e5742680d66b8d158b6068e1b6c4e5d9c6a278f1e19e62da6c545ced66a7ae9`<br>draw $60,000: `0xcde3adb49ce365d27d45913547ca93e5c4f670f7b696e0aa17cce97933f80163` **reverted** OverLimit(60000000000, 50000000000) | $30k ok; $60k reverts OverLimit |
| 6 | Draw $50k | draw $50,000: `0xe5a13a6a6b0fda65ada55f9a6e86dd7ba0f4b1713b1b729b2f720196647e711a` | Succeeds; limit fully used |
| 7 | Forged buyer acceptance | forged acceptance: `0x369ed96f9ac6b9c3b4918579528c47445779020fc83bb55c14a2953f265216c4` **reverted** BadSignature() | Reverts BadSignature |
| 8 | Buyer pays $100k into the lockbox | approve + pay 1: `0x611e14d635cf19a7488b20f549bb7ef99f3619a6134ff9fb6b790fb98e84a012`<br>approve + pay 2: `0x0734ef3a7a20c4812ba4710af57b25cc455e9ec04031e4941766e20470571008` | Financier $81,600 first, exporter $18,400, Paid |
| 9 | Draw $65k at Shipped (Supplier B) | draw $65,000: `0x719539e07c0c8988e9a532e682e41e4c372ff6c07a149da8dec7117976ebce50` **reverted** OverLimit(65000000000, 60000000000)<br>draw $60,000: `0x86bcb994bfa78acb0c524c273aa0d726886df57159e4b020ffc6bd61be5c0e41`<br>buyer accepts → 80%: `0x6a091079148f414969ff37fa1d6a33f5d6219119b7ba430284a1e16f2651b5da` | Reverts OverLimit; $60k succeeds |
| 10 | Exporter reaches Tier 1 after demo history | Tier-1 invoice setup 1: `0xa9253a3d257da4e598ad9e4cfabab25eaf51b34e5486a7f889073b99cf9bfa20`<br>Tier-1 invoice setup 2: `0xb970ee77611355a148409dcbfe7445cd7e477b043c5238bdebdbac4ead406d77`<br>Tier-1 invoice setup 3: `0x0ec2d6f228afc9c9a386094d38c6d662e838dab4ea25668f34036e3c41214361`<br>Tier-1 invoice setup 4: `0x920a9e8a94aeb5a124a81974cc11b2288ca2f4e38b169128fb8997b23d9f3cd2`<br>Tier-1 invoice setup 5: `0x6c1628a70471c3ab6bb59f5208c94b192946ef8062a0bcbb8c675b0c85e2c984`<br>share history (HistoryShared): `0x5b3cd8b0efd129cf7667a69a8a8219326c638d528c5695e25bbbfda23cdf07c1` | Accepted limit $85k |
| 11 | Buyer program: early payment on the $50k invoice | create program (buyer + financier): `0x97817f5e9d89096833f5dcb8555c62c109efcce8af8d675e2b9af68308cd62d1`<br>approve 3 payables (one tx): `0x67e5821c1ea69df61ad30f80616ad3b59672526d641e2b3f43d9ebddb871f750`<br>early payment: `0x0aad7e71d906f5c642196a0977d4fa6ff3a42a5c41c5dc6b76b03484369252a0` | Supplier receives $49,260.28 |
| 12 | Pool funds a draw and is repaid with a fee (v4: 10% of the fee to the first-loss reserve) | deposit A 1: `0x075f6277ba625ad598ed52e6ca59a8dd08f310b775f85208cfb828144d3e68ee`<br>deposit A 2: `0x8b5abd93a26fd19df4dd0b7611f79cc5a8634b7eb31021db3c9bd6ae974d305a`<br>deposit B 1: `0xf6d457cbbb62bb9b5b136a1986668c740df5bfe7095b8ced3ceaae742f014a89`<br>deposit B 2: `0x9623fe3c5c83246bae47ea8047bc0aaef989c0ce001b4b426d809719b029eae5`<br>pool-funded draw: `0x86080e246c627e33fd04c8f586a2ade2eac50b963386a7cdc0a5660eb82adb83`<br>redeem A 1: `0x111071868e774be4b087fd8e0db8347b74e52df932b225770f5fb6fc96c7f078`<br>redeem B 1: `0x0a0aedbbf6f039f1470b477eb3aba153fd3de06fdd082a54820fc114b7ce6476` | Share value up; A $100,599.99, B $50,299.99 |
| 13 | Pool pull above the buyer exposure limit | committee lowers buyer limit (2 of 3): `0xd3a0a73a5269e4222d1a3b145f32de3c19c4025da61945b879ddf1e809247904`<br>pool-backed draw: `0xa7e961e97a83298612352b37309d6a50475d65f52244fb7fad479b24ffc777c2` **reverted** ExposureLimit(0x6275796572000000000000000000000000000000000000000000000000000000, 50000000000, 40000000000)<br>committee restores limit: `0x4ddd2135f6cb585221782b7172d122e6a78e680f751d211e6482aa416a2abfea` | Reverts ExposureLimit |
| 14 | Carrier confirms delivery; $10k credit note (seller + buyer) on a $100k invoice with $80k drawn | confirm delivery (carrier): `0xd391aac049023eca20903d94789c82386d62818e6d8e6a96c6475ff8dfa18c99`<br>credit note (seller + buyer): `0xdc142f1273fee4f90d9e1e09635a968b0b1427f7541e8080fbcf80058fce5a55`<br>draw while short: `0x0ef69af60fd3926cd0de675674ed6d4df2335f45cd73f2ce4147dc9051c4bd05` **reverted** OverLimit(1, 0) | Face $90k; MarginShortfall $8k; new draws refused |
| 15 | Buyer opens a dispute with sealed evidence; seller + buyer resolve it | open dispute (buyer): `0x3c0979a31e653d0172528a17bcc58f2e5709bf14d71defad45e2fc8533c55275`<br>resolve (seller + buyer): `0xd25775ade4d6c21ac3b65e87acfd49f2db8d625eee0b2c42f88e68d342a35358` | Leaves the limit; resumes with a $5k adjustment |
| 16 | $60k draw split 60/40 between A and B, repaid at 2% | accept syndicate: `0xbf841bffff08913d955220d20722e37081622ba05dc0f702f6b0adf0eb155d21`<br>fund 1: `0x54cf3e0a0994ce9e0044b26ed1a15f8738f024f8341cbaa84379c58950553193`<br>fund 2: `0x546823fc461e92c26478125df782fdf5d1fed3d88477cd4fde97c149445eebf7`<br>fund 3: `0xf3a31bcaf0c6197ecca844997e278b59d27fdf6fba05dcbef8cc628f90433f1f`<br>fund 4: `0x63423515738c62e820a5d48d4c2516ccb8bcc8cc45ef58f3c79cb2665fff57ef`<br>draw $60,000: `0xbee2d4592ba8b776ed025bde546bc612f57fa7248e4c31192295645d1ca92e76`<br>buyer pays 1: `0x4af600b098703b9bedc427aa8875cea1ebde78365d6e2f7debf1738916332181`<br>buyer pays 2: `0xb57a18ac6bb8c3b294feae7eb325cf3baa8b0054eb449bd36f25044d5031f722` | A $36,720, B $24,480 |
| 17 | Auditor group (epoch) keys: AUDITOR_B removed at rotation | Client-side, no tx. Vault ids: epoch-1 key 0x037703d61dcf12536836d5d2d6bc0f5c539ec2cb1c44230ff98de6c3b2718c5e, epoch-2 key 0x574f46fcf4fd81d39f36bd15715eda0998c03c3e8faff280df60a09cee62a3e4, epoch-2 totals 0xe914f4751266913619c3d61c9f4dfd9488baa68adf9840a7fdf43d330c45a8b2. AUDITOR_B on epoch 2: ✗ OPEN_FAILED / UNKNOWN_EPOCH | Client-side: B reads epoch 1, fails on epoch 2 |
| 18 | ERC-3643 participation token for the financed receivable, 2-of-3 ML-DSA agent | window (unscoped, operator): `1B826C0A3FBB5F40DF240B966D356D7EFBCAF8CE280F50F1669A3E6BF06FE443`<br>deploy MultisigAgent (2-of-3 ML-DSA): `0x6340273602b0afad77585063298c5c689f1ea389ed35f5b7a3123d8c0bbf6055`<br>deployTREXSuite: `0xa2a5b5cf689990afa624e6838391438ab6beed0d1dfe5ea2b1bf6fbb2af7506b`<br>agent.wire(token, identityRegistry): `0xcf9f80f97ca9e0db515294d049a2d1dcc9b7f2e683a399962321e3582f1ed00f`<br>register FIN_A identity (AUDITOR + FIN_B): `0x47a5cb9efdfa3c280d2128b7ca1d55156d7fd96397eea5313d82e3496975a599`<br>register FIN_B identity (AUDITOR + FIN_A): `0xf4c0e8ceae017f13ed9fd99d51c05223c0c2c6376ef51eeae4be17bd73dd543c`<br>unpause token (AUDITOR + FIN_A): `0xbb4a55fef472c83f7fd1fdeda1cdf075c3491a8681075dee139d95ec014a77dc`<br>mint 80000 units to FIN_A (AUDITOR + FIN_B): `0x3de740854ec6bb26be45dc279f8364964e747bc19a1f32aa729fef46efc6cfd2`<br>forced transfer 30,000 FIN_A → FIN_B (AUDITOR + FIN_A): `0xef21c596ea694f25bf0429056bba2408470a87ecddc2c2bc132a9ecfd8f4157d`<br>FORGED: mint to OUTSIDER, FIN_B named but OUTSIDER signs: `0x92545c9b97d3acd62a7b3a1b16b47b47065620294b613c8e7cfabbba2dc7b4f5` **reverted** BadSignature()<br>FIN_A transfers 1 unit to OUTSIDER (compliance): `0x7a45cd00a2523ea7990e43d8e5a0e55d3a31122cd9c6d95828ccaa8c91e34dff` **reverted**  | Mint and forced transfer with 2 signatures; forged signature and non-eligible holder refused |
| 19 | v4: the same invoice number split into $60k + $40k; an IRN reused under a new number | register part 1 ($60,000): `0xa566d067d837ab762a7f2cbbee1c5d65e87ff72b39445f4239f4df8232c8bc22`<br>register part 2 ($40,000): `0xeda95bde36c86140357c299eef9fa151b679b75a3d038f8a0b6b3e4889fc28cd` **reverted** DuplicateInvoiceKey(0xdcf54097c89cade292bfb5c9b6c12fb39f99dafd79d2f0da160e89800d5729d2, 16)<br>register with IRN: `0xe504a741daf838e881db90abfd900563f3c9a64749bb135086c456581b18aed0`<br>same IRN, new number: `0x2d99d9bfdee973d35d1fd3e67f191c8c96b7307d11dd832e3de78da118c88024` **reverted** DuplicateIrn(0x47436bab8d09d54f289c66ddd82580b1249437c0e1a8cee826dff17b3c038e61, 17) | Reverts DuplicateInvoiceKey; reverts DuplicateIrn |
| 20 | v4: credit-history wash-trading guard | Read from CreditHistory: EXPORTER {"paidOnTime":7,"defaulted":0,"qualifyingOnTime":7,"distinctCounterparties":2,"tier":1} · SUPPLIER_B {"paidOnTime":7,"defaulted":0,"qualifyingOnTime":7,"distinctCounterparties":1,"tier":0} | Exporter Tier 1 with 2 allowed buyers; SUPPLIER_B with 1 buyer stays Tier 0 |
| 21 | v4: the committee removes the carrier; a pool draw for its shipment | committee removes CARRIER (2 of 3): `0xd2952d344378cbbbacaa0f08e5844c89ed2afee65fc852e203e1595ced70b852`<br>pool-backed $10,000 draw: `0xd801fd06213136b0abd9cd02c557939247a614ec4d5160ccd9f5aff32993b852` **reverted** ExposureLimit(0x636172726965724e6f74416c6c6f776564000000000000000000000000000000, 10000000000, 0)<br>committee restores CARRIER: `0xdecdbf444eddd4d25e66ba33babb22e80353c1656c0f587d3bc3792540ace20e`<br>same draw: `0x0a4a5ff8acd363d07e61ff36ae3e447162e2bfd16edbda2dc7fa3636adca262f` | Reverts ExposureLimit(carrierNotAllowed); restored → succeeds |
| 22 | v4: a pool-financed invoice defaults; written off against the first-loss reserve | mark overdue (anyone) 1: `0x1fbf3d202f8abec9a5bce2afe5dd1f68e111e3bf80b9b9389f18b36ebcd2ecbd`<br>mark default (anyone) 1: `0x58e4c1c4ce3634ab8acef3e9cd2f9bc242a07a97fb0ec01a75e733ca2a54b0bf`<br>write off 1: `0x733c3d5f857935d7db0c19696c61487d5bd8b90dafaca9d3d1c08a3e00d8b143` | Overdue → Defaulted; reserve absorbs the first part of the loss |
| 23 | v4: the relayer is down (relay-self, as in BRONT) | relayer unreachable → exporter's own account registers: `0x74c3246c55c350ef3a3c92aa17e34fa44cd4490bf2fbf8f59c788753ad6c3b4d`<br>tampered intent, sent the same way: `0x9250efe80d1bb82f88f9b5e6cbead07b9c9c36169b373e6ccba873798f545dda` **reverted** BadSignature()<br>AUDITOR's account delivers the exporter's intent: `0xd462e1da3469e725e659182cd4cb3cd19f9c03526964b4ab9b2bd1ac245529b6` | Own account delivers the signed intent; tampered intent reverts BadSignature; another account delivers it too |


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
