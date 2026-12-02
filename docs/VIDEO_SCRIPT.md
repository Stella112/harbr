# HARBR demo video (2:41)

Rendered with Remotion from `video/` (motion graphics plus real footage). Voice: edge-tts `en-US-AndrewMultilingualNeural`, rate −4% (`video/voice.py`). Output: `video/out/harbr-demo.mp4` (1920×1080, 30 fps, not committed).

## Rebuild it
```bash
cd video
npm install
python voice.py                      # voice-over from script.json → public/vo
node capture/capture.mjs lab         # records the live /lab story on testnet (real txs)
node capture/capture.mjs explorer    # screenshots those txs on the QoreChain explorer (testnet)
node capture/capture.mjs pages       # evidence, verify-in-browser and page stills
npx remotion render src/index.ts HarbrDemo out/harbr-demo.mp4
```

## Script
| Time | Scene | Voice-over |
|---|---|---|
| 0:00 | hook | A cocoa exporter ships a hundred thousand dollars of cargo, then waits ninety days to get paid. Lenders could bridge that gap. They don't, because they can't trust the papers. |
| 0:12 | problem | The same invoice gets financed twice. Buyers deny what they confirmed. And sharing documents leaks prices to competitors. |
| 0:21 | solution | HARBR fixes all three, on chain. Every invoice becomes an obligation signed by the seller and confirmed by the carrier and the buyer with post-quantum ML-DSA signatures. Its documents are sealed with ML-KEM, so only the parties who need them can read them. |
| 0:39 | live | This is live on QoreChain testnet. The exporter seals the invoice in the browser and registers it. The carrier signs the shipment. The buyer accepts the goods. Every step is a real transaction. |
| 0:53 | duplicate | Now a second lender tries to register the same invoice. Refused, by the contract. Here is the reverted transaction on the explorer. |
| 1:03 | limit | The borrowing limit follows the cargo: sixty percent once it ships, eighty once the buyer accepts. Thirty thousand drawn. Sixty thousand more? Refused, over the limit. Fifty thousand goes through. A forged buyer signature is refused too. |
| 1:20 | privacy | Documents never leave the browser in plain text. Open the evidence page, and your own browser tries to decrypt a sealed pack. It fails, because you're not on the envelope. |
| 1:32 | waterfall | When the buyer pays a hundred thousand into the lockbox, the lender is repaid first, eighty one thousand six hundred, and the exporter receives the rest. |
| 1:42 | more | And it goes further. Repayments build a portable credit record, and a strong record raises the advance to eighty five percent. A big buyer's approval gets suppliers paid early at the buyer's cheaper rate: forty nine thousand two hundred sixty dollars today, at half the cost. Lenders can share risk in a pool, with limits set by a two of three post-quantum committee. |
| 2:07 | qday | And Q-Day? We ran the drill on testnet. We handed an attacker this account's stolen classical key, and it tried twelve ways to take the money and the documents. All twelve were refused. Zero dollars lost. |
| 2:22 | verify | You don't have to trust this video. Check any signature in your own browser, or run one command that verifies every claim against the live chain. |
| 2:33 | close | HARBR. Trade finance you can trust, even after Q-Day. Live now on QoreChain testnet. |

## Real transactions shown on screen (QoreChain Diana testnet)
Recorded on 2 Dec 2026 from https://harbr-trade-finance.vercel.app/lab. Each is visible on https://dashboard.qorechain.io/explorer (switch to Testnet).

| Shown as | Tx hash |
|---|---|
| ex-register.png | `0xfe7e52f60a840c5b5e13c7606152e95837b1b5e7aeff1c916e7322e83aa8630b` |
| ex-duplicate.png | `0xf32006df3fbae078f6ae179925940e5e7eac45be171ceaee3e52aff468399685` |
| ex-overlimit.png | `0xff066cc5e302ab7b18583f77798bf069c43dbefad211372cfef41d6df7b1e159` |
| ex-forged.png | `0x089004067cab7fc224ede4447e7aa5c58617c461ff7fd6109ab03e2c2e8d9d44` |
| ex-pay.png | `0x310731bc1394e01722821e529ce15a5b3236035409c3109796dbaacc5d232b1b` |
| draw30 | `0xcd3997bc32a138d90e817c9c21e038bcee17a3315d8aea96fb96b22c70cb6ec5` |
| draw50 | `0xcb30665140d8437a64a9262ef0a960053120eaefa1f0b3dabfed5ee0668a0b24` |
| ex-qday-w1.png | `0x88609cf6177271d493cbceed06146fd7e20472711e2b3b7fa0165cb12861481b` |

The Q-Day numbers (12 attacks, 12 refused, $0 lost) come from `docs/qday-drill.json` (run of 2 Dec 2026 on v5).

## Labels kept on screen
A footer on every frame: "Live on QoreChain Diana testnet · fictional parties · hUSD is a testnet token with no value".
