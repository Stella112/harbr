# Deployments — QoreChain Diana testnet (EVM chain id 9800)

Explorer: https://dashboard.qorechain.io/explorer/tx/<hash> (Cosmos and EVM hashes). No HARBR product contracts yet (P3). Every entry needs an address and a tx hash (CLAUDE.md rule 7).

## Contracts
| Contract | Address | Deploy tx | Date |
|---|---|---|---|

## Demo roles
| Role | qor1 address | 0x address | KEM key registered (tx) | KeyBinding (tx) |
|---|---|---|---|---|
| EXPORTER | qor1he3e8ka2676fs5rfv40nxv5rxpryraa8wapfku | 0xbE6393dbAaD7B4985069655F333283304641f7a7 | — (P3) | — (P3) |
| BUYER | qor14yqk09nvx07q5ftz9q5g78t37hmhscjtsyqrfv | 0xA90167966c33fc0a256228288f1D71f5F778624b | 579778E35057BB08A81BCCD1D28D03B73C1691CBC22B325E9785EDE4CEA64924 | — (P3) |
| CARRIER | qor16l52a7ezkus9qhnnxms5fq555k2rua5fkyu49w | 0xd7E8aEFB22b720505e7336e1448294A5943E7689 | — (P3) | — (P3) |
| FIN_A | qor140vq6vzsfk0j9gqksjrck5kxre397299svvahr | 0xabD80d30504d9F22A01684878b52C61e625f28A5 | 83EFBF2D73F21894843A0E0BAAACDA56CA1DBD6AD535AF87549207DDEA588005 | — (P3) |
| FIN_B | qor12ddr8e94k7pkxqd5wc5j6nepnhuzytf4sudvuj | 0x535a33E4B5b7836301B476292d4F219df8222d35 | — (P3) | — (P3) |
| AUDITOR | qor1532a6pxcujklujsmv0whnm95z906wp7st0c9u0 | 0xA455dd04d8E4AdFE4a1b63Dd79ECb4115fA707D0 | — (P3) | — (P3) |
| OUTSIDER (non-recipient, demo 2) | qor1zpz9vvzgxwep2zyptxvd7tu2xhgv06yg63fg08 | 0x104456304833B21508815998df2f8A35d0C7E888 | none, on purpose | n/a |
| RELAYER | qor1mtt5l9r6wmpsm6j24d5ujkl4dchanlttg5m74l | 0xdad74F947a76C30dEa4aAB69c95BF56E2fd9Fd6B | BC1E67139E5CABF90E89E9E3752781F97C81D7D0ED2A3B55963C3B3B02E766F0 | n/a |

## Spike transactions
| Spike | What | Tx hash |
|---|---|---|
| S4 | RELAYER MsgRegisterPQCKeyV2 | A165B4E6A0AC53A8DE6C54ACEC4AEBE47CA526F910B2382823D2E7DC243474C2 |
| S4 | RELAYER MsgRegisterKEMKey | BC1E67139E5CABF90E89E9E3752781F97C81D7D0ED2A3B55963C3B3B02E766F0 |
| S4 | BUYER MsgRegisterPQCKeyV2 | 0B60F4FA4FB1875410A5F35111B9CA0A179F8BD10AF53598FC7B92CE5C66606F |
| S4 | FIN_A MsgRegisterPQCKeyV2 | A582DAE77B18551E5F9542378DC230B11393C994C96F92928BF094C8A7938780 |
| — | Role funding (bank MsgSend ×7) | 123368BDCCEA5792B811168A08F26D5E17D2398F0FF55B4922D1ABBA070E83C4 |
| S6 | Unscoped window (for deploy) | A1AC523AFBF209C755A5B14E0035AC7B8B71175108CFB025298C4CCE2BA20567 |
| S2 | Deploy PQProbe `0x42ee355b0ae784ddf87b17f1bc6debce9e73a360` (spike, not product) | 0xc4754b389e5b3651bb999b87e3f564dd009d74ddf8da8da081b0ebd156fb6e01 |
| S6 | Scoped window, allowed_targets=[PQProbe] | DC2DFD9663AA1FD2215E7938952AA12596C3AFA0377547DBD8C2D15010C2C500 |
| S2/S6 | probe(good sig) → ok=true | 0xfa9c60a17618e574d63ea035837a24013df926dc29907de2983ab06e8b65d0fd |
| S2/S6 | probe(tampered sig) → ok=false | 0xaed4a14498b4706da531ff2a0568947f937edcfe6adc035b762242cb2709ca95 |
