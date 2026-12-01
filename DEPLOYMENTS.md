# Deployments — QoreChain Diana testnet (EVM chain id 9800)

Machine-readable record: `deployments/diana.json`. Explorer: https://dashboard.qorechain.io/explorer/tx/<hash>.
Re-verify everything against the live chain with `npm run judge` (no keys needed).

## v2 contracts (current) — deployed 2026-12-01T09:05:08.707Z at git `6ab5c1cd28ec`

Deployer and relayer operator: RELAYER `0xdad74F947a76C30dEa4aAB69c95BF56E2fd9Fd6B`. Settlement token: **hUSD (HarbrTestUSD), a labelled simulated test token** (OPEN_QUESTIONS Q7).
Parameters: grace 86400 s, default after 172800 s, Shipped 6000 bps, Accepted 8000 bps; pool limits per exporter / buyer / single = $100,000 / $150,000 / $100,000; pool manager FIN_A; 2-of-3 committee AUDITOR, FIN_A, FIN_B (demo keys).

| Contract | Address | Deploy tx | Block | Gas |
|---|---|---|---|---|
| HarbrTestUSD | `0x59649FA502a70AFE1f4FF9a921f52606fd876779` | `0x0d59d05a3122a9648783d893c652d1fa0fc942252797bb3c17273ce52ac01669` | 11078949 | 383666 |
| KeyBinding | `0x382cEB3548f20579Ae2925fb8Aef6Ff7300974A8` | `0x46dbf173e15f5fc390e6b268eaff1a53ef588ba426d9ee36e2ef17d0fdd02554` | 11078951 | 729639 |
| CreditHistory | `0x026aC309Ab60d240027cCe681dF2CD577C52eE86` | `0xa7ba7d3695d353a9a2045354128170cb8e26a9101afbbe976aa4a7f27b084bd0` | 11078953 | 984850 |
| ObligationRegistry | `0xAAe54af1B10884416355906781c5cd3EAF050b63` | `0xaab154af02c3521c4f9f6d41fd8a2474a2e230da247b3463c57c63152eb10b27` | 11078955 | 2272203 |
| OfferBook | `0x852973179390409eacE6676272330fDbf3522f12` | `0xb61c33516fbb0b6993616da7db324745f32e711e9e3d2f393d0583981c83fb48` | 11078957 | 1440959 |
| PqHolderEligibility | `0x9Ffb3ae397a553d7F63B9e7826c4d6d5C93aa82b` | `0xb7bb2407869a1cbcd8971d82e5e7e309772683a9ba9c18615caa018d9628add3` | 11078959 | 175347 |
| HarbrPoolVault | `0xb77D42B1D830A2151e6324Fc4700eD625AB7fBa3` | `0x4c1afaee79b848aa8d629c0b69884f5c044cb693733f371d88d2540f3ebf0a4c` | 11078961 | 2485987 |
| CollateralController | `0xD7Adc2dd3272EaB8c840021C718E688fdE1d320B` | `0xbd0f7b300ca1f62a4b7c36e655d104f7b0c7ccad4b8be03912af89bb1b04cc5d` | 11078963 | 1557396 |
| BuyerProgram | `0x8c65973d9A6C18b00cd2A0e4804b5Eb68Fcd91d5` | `0x74c676d0e7cf9136e96717ce85d2c3397c472660500c5393185423190563ffd8` | 11078965 | 1942384 |
| Lockbox | `0x96e92C51cfD99f70dA9F4773Ab29a980b5De1CB3` | `0x8d7adfa3e167e2e4d44591d3be4e63154802c31c9db62d9f04f81333dd55ca69` | 11078967 | 1007306 |
| DisclosureLog | `0xdaE7Eb82f6b7D3Ed5845335C878B16950d828590` | `0x2dd097ace68b592628799f2609f0bedb5dca34a4e9aba806b39ce2a705c40727` | 11078969 | 1024793 |
| NaiveInvoiceRegistry | `0x3D7Dd0E64c3E602aa2aC211AeF82C40Cbb882D9c` | `0x7b0f5c409c5c20ae6da8ba6e6b424f65b6f9e439bdc9444e7ed7ba496ef2bfe5` | 11078971 | 454314 |

| Wiring / mint | Tx |
|---|---|
| deployWindowTx | `35CE6DB1567AB1D2BA28831578FE15A5DE1C47509E51E9D58BA68F9CBD5F7CE1` |
| reg.wire | `0x265792d2074a663cdab8f1809c5370cd675ab498e5a2058c638d8d2c5418d93b` |
| ob.wire | `0x40222fbd60d067afc562d899202ea4be4b18a9261ab790cd4afe213577a04a70` |
| cc.wire | `0x17c4dca938802b3364ee624f047cd455f0fe4269a7b039c5f31cee90e17df94d` |
| ch.wire | `0xf0898f6bd452fc548536533f25a23cd64ca94d693ae92f02850ff486f8dc39d8` |
| prog.wire | `0xc7ebe3f02712eb647f44ff5dfb3236a8d0dde551cd3d0b476258daa1fd1afd33` |
| pool.wire | `0xb721d18f69d0bda2e86a9618af9f5109d09f2bb7f02bd706e2bcb4d2516cdb34` |
| mintFIN_ATx | `0x177e70f64a08b1f848138bd1a035f3bdb212b693def29a46287ea4fd6b002682` |
| mintFIN_BTx | `0xb78a2fe10932c678e2e363fd58d009d93daab9b143ceaab3056b898dcec6e5f8` |
| mintBUYERTx | `0xb1964262e3ee1991f3526dd3574564656194286dbd422c043223331a8d3968bd` |

## Parties (v2 KeyBinding, validUntil ≈ 90 days)

| Role | qor1 | 0x | KeyBinding.bind (v2) |
|---|---|---|---|
| EXPORTER | qor1he3e8ka2676fs5rfv40nxv5rxpryraa8wapfku | 0xbE6393dbAaD7B4985069655F333283304641f7a7 | `0x22403f5289fcbe762ca8158160bf696c0cdd89126cb9e39b411e07f0a4f59aee` |
| BUYER | qor14yqk09nvx07q5ftz9q5g78t37hmhscjtsyqrfv | 0xA90167966c33fc0a256228288f1D71f5F778624b | `0x92c58ef07e755eb9ce6977f3b76927bd144cc3b0726faf8eb70dd2a5d815289f` |
| CARRIER | qor16l52a7ezkus9qhnnxms5fq555k2rua5fkyu49w | 0xd7E8aEFB22b720505e7336e1448294A5943E7689 | `0x0e2fe74588d435dfba6609276fa04c14ea69cc9a80ff3f04606a7247f860d2a0` |
| FIN_A | qor140vq6vzsfk0j9gqksjrck5kxre397299svvahr | 0xabD80d30504d9F22A01684878b52C61e625f28A5 | `0x2944126e8c8d47ff98bfe88efcc59b07f272a908cbcfd9fea85759d80584506b` |
| FIN_B | qor12ddr8e94k7pkxqd5wc5j6nepnhuzytf4sudvuj | 0x535a33E4B5b7836301B476292d4F219df8222d35 | `0xcc21d4ee57cd54c406f2aa06e85dea09b3fd9e6d04c0e06adfb2d4e100f80b82` |
| AUDITOR | qor1532a6pxcujklujsmv0whnm95z906wp7st0c9u0 | 0xA455dd04d8E4AdFE4a1b63Dd79ECb4115fA707D0 | `0xa37906dfdbdd5628aa74789097eeb4e2cc8ec7945a05ff3009f1d83b49d6e7d7` |
| SUPPLIER_B | qor1s5ec7n9vur37v4gfr9fvy3tetk4l6skqh5pxs7 | 0x85338f4cacE0e3E655091952C245795DABfd42C0 | `0xc35895759b95cc7d9fb5129dc80be9c09e782940b399de0608790234dd7f8d82` |

SUPPLIER_B (v2, fictional Nigerian supplier): funded 8 QOR from RELAYER (Cosmos tx `30525B88ED48528C00FB174DCEF7AE82E324EACCFFAEDFF634FFD370D8DC31A8`), ML-DSA-87 registered (`E82BA1BD3494A622A79F669CF2CE24478B2B06A756EC9403A73B09755E8D4378`), ML-KEM-1024 registered (`C3723EADB03B82CE410D71C75A248A3DC1762DF3FDFB5AE9FBCDB8642A820B34`).
OUTSIDER `0x104456304833B21508815998df2f8A35d0C7E888` deliberately has no keys.

## v2 demo run 6C7ZE — 52/52 checks passed (`deployments/demo-runs/6C7ZE.json`)

| # | Scenario | Transactions | Expected |
|---|---|---|---|
| 1 | Exporter seals docs, registers $100k cocoa invoice; carrier ships, buyer accepts | register (exporter ML-DSA): `0xa8993359e4beb16930a45de5c92cbbf4a2936e4e076a8d7be17526a807ee474a`<br>confirm shipment (carrier): `0xf7bf3f5d475f392a0b3eaf71349c89b0ca70553d2d9054bf49ee894f7cf4aa09`<br>accept (buyer): `0x4f26264ce4b370f276f18a1d4bb3de5cb787e8c36167da0287dff4e7b5dbff30` | Shipped → Accepted |
| T | Disclosure tiers: FULL → buyer, SUMMARY → bidders, TOTALS → auditor; full pack to accepted financier; auditor request | disclose 1: `0xc91b7fd4efc55869b3c796707dfcd9383571059922307fb7446867ce90cafd67`<br>disclose 2: `0xfb0c3461fa347e020ba94f2ca2dcf167cf7f2f9b3112c2b29f39b8080966a91c`<br>disclose 3: `0xf44218d974989902d8965971e444442d93f23de041d266bc97c19a93444515e7`<br>disclose 4: `0xadc350bb75b6582c9cd23131d78fbf5147c505f68cc7decf50b1a6304cfe0b75`<br>full pack → Financier A: `0x811cb2b41bb91eb6a45987d7d4f2f278ba86692ad43ece0ba1ce7700548505a9`<br>auditor requests full pack: `0xc3bd95abeea5269255b22253c6517f4cd69935e8135d9c34ccd673520e007f20`<br>fulfil request: `0x58f88750a63d97d8d32c33ea3f6f72fa4aec8b073242530bca27ea6081f4253b` | Each hand-over logged |
| 2 | Financier A opens the docs; an outsider tries | Decryption is client-side, so there is no tx. Proof: the run's checks 2a/2b and the 'open as a visitor' button on this page. | Client-side: A reads, outsider fails |
| 3 | Financier B registers the same invoice under a new id | duplicate registration: `0xb7ec4de2ad1de7f32f73e6ed875173920222f9dde589fe550d752c60112fa255` **reverted** DuplicateFingerprint(0xb15ed356d9fac2868ec0aa72075b749dbb7d440fb1ab9d55bfb811817bda8423, 1) | Reverts DuplicateFingerprint |
| 3b | WEAK CONTROL: NaiveInvoiceRegistry finances the same invoice twice | register 1: `0x1a3a5eaee17927c5f6ced8ee3ecadee314084a847bda949ea835ff0bfdf8b9f6`<br>register 2: `0x49e981585abdf25a6e130a3a47fc9e9906ea72f188ca9696c03607132d0930cc`<br>finance by A: `0xf839b8172cd55483d565340c233c92563c6820b200e55754713df3eaf1aaa7bb`<br>finance by B: `0x77142c2417101d1b39bdcf0242cabc03d101335f064316aa7a805a7b93741528` | All succeed (that is the flaw) |
| 4 | Sealed offers from A and B; exporter accepts A | offer A: `0x607628186393ca61d2dc768f7c790e5bfd3f57bd3020c250aad8d9f148f441af`<br>offer B: `0x6ab1cd12ffd619f657db0ac9bf564d0f4b2848ea9087b8dc4c30e3d307288960`<br>accept A: `0x13e5e79186f5defbd427c400b2b941f02d51420f82fad035012b4cadae5a5a34`<br>fund A 1: `0xe2d2dcc28fdc4f8c930e7b487bb75e2be9e8d38e39e848757afa90a02f2da263`<br>fund A 2: `0x117db53aae9d98bedd1acb10ec00e9ccf3bd9e52f3970233e9fc759f9f716ddd` | Terms hash on chain |
| 5 | Draw $30k, then $60k | draw $30,000: `0x4ba1c1c483204cc9e8aeb7a044669d2eb0bcbd6de02923dfe5b9c69473137af9`<br>draw $60,000: `0x20c87e925cc9ff83e8b80de3214d64eb7989a806e6d912d7e944da6d6f036bd4` **reverted** OverLimit(60000000000, 50000000000) | $30k ok; $60k reverts OverLimit |
| 6 | Draw $50k | draw $50,000: `0x50a6eeb352ff4cf8dd7c9f1f8a8b13fb697987593c35e6b0c312b8facb954b49` | Succeeds; limit fully used |
| 7 | Forged buyer acceptance | forged acceptance: `0xfd8bdf6dcbce1c99a39e1d4467fdc83d64ceeec341eb3f02ad4dad3157215c47` **reverted** BadSignature() | Reverts BadSignature |
| 8 | Buyer pays $100k into the lockbox | approve + pay 1: `0x05b336361823fbf169753902af88170066444fa86d9adc5347668fa77ae544a3`<br>approve + pay 2: `0x9c62d44edefbff349e62a3ef4a8a2bdef68a3c0e96eeeab9a87f0bb816d302dc` | Financier $81,600 first, exporter $18,400, Paid |
| 9 | Draw $65k at Shipped (Supplier B) | draw $65,000: `0x3bfad348b9d4d61c97f8344aa115210ba9a4dffd70886a46ae9785ce22fc2fc3` **reverted** OverLimit(65000000000, 60000000000)<br>draw $60,000: `0x4aa58b4bec1d7c2ae6432fb59612151e71a3c4882d6d0a953432b26ca18f95fa`<br>buyer accepts → 80%: `0x265ad15ce367ba77bdff4a590ae8d652e4826c91151bd6bb61e231f823290100` | Reverts OverLimit; $60k succeeds |
| 10 | Exporter reaches Tier 1 after demo history | Tier-1 invoice setup 1: `0x9f197a5bad04f3f301ef89534cecebcb7d1644180a9f0dfb9fee0257506374ca`<br>Tier-1 invoice setup 2: `0x2eb7a5c6625bd653d98681ee22bb36586f5654c96fada1efa42af6e893374d87`<br>Tier-1 invoice setup 3: `0x46b9b716efec92c768882b8b56aec8f08bdf723aa6da8e0ac85148935425e0cc`<br>Tier-1 invoice setup 4: `0xfbb443aad83e0a8efd3c176ea755bbfa94c38652c21a461a09e8ecdb1ece02bb`<br>Tier-1 invoice setup 5: `0xfb0bfda740c32d0e0069a3b086f43fed90c7bf8106e86da2da95652bab478a6a`<br>share history (HistoryShared): `0xe5401b809cadb2f4284eecc32862218d6fe2e5697a9274b4ca61f9f37f31bfbd` | Accepted limit $85k |
| 11 | Buyer program: early payment on the $50k invoice | create program (buyer + financier): `0x4467e21f48fd8e05ded3b06669e6755edb78d5eaaa267ecea8cd502d74bd1f1d`<br>approve 3 payables (one tx): `0x549f18b3fb0848bd0415f01af6fdbb6395d714bb1a1fc405be354945ca0ed13d`<br>early payment: `0x5ac6c7a7fe9b5d9a234d9cfa6e8143bdf4cc1253e8ace31595f0556ac22ba3b3` | Supplier receives $49,260.28 |
| 12 | Pool funds a draw and is repaid with a fee | deposit A 1: `0x57cfe6e7a41470bfa1283d3b4dcc4f62a2d874945f9f08cf0aaaed5554f16c6d`<br>deposit A 2: `0xe351b9eab9bd08bb8a45eb399c7d24d1d3430ed422aa5d86f62871188c014510`<br>deposit B 1: `0xdf319eb20662382ab6cfb2d99c8b8f973cb12b2b4c58ba479d530f02a5eff392`<br>deposit B 2: `0x44da7de7c7cf19910dc7e21eda30269462d5cf48ea828cae0623b329db7f0812`<br>pool-funded draw: `0x64a9b0d328dd43ce7f7a2cddf2f3114f78e1e805c1bd6d59d8f70e7f98202684`<br>redeem A 1: `0xf9f9f327122790fd48ca4ac18a470e35c0bc526754ad5f18cc979439ee29e208`<br>redeem B 1: `0x113312ac56ef9854671f2470986d473ae0971e2a021a9a2bbb91c465a91cf317` | Share value up; A and B redeem exact amounts |
| 13 | Pool pull above the buyer exposure limit | committee lowers buyer limit (2 of 3): `0xba43f9e4f76a5e296ce77e827282a4f3f06bc71e446025521c82e6e7e8e71ab8`<br>pool-backed draw: `0x84aebd5b358a20009a6f3c1f1a3518f6d2f6f30a80db3b58ef7d7ece6dfeb131` **reverted** ExposureLimit(0x6275796572000000000000000000000000000000000000000000000000000000, 50000000000, 40000000000)<br>committee restores limit: `0x9ebb753d08746832a57dbfb5ae517c5da79ae9b0d9b27ccaf2fd97f05584f3ca` | Reverts ExposureLimit |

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
