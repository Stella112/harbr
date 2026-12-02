# HARBR demo video: run sheet (≤ 3:00)

This follows the outline in CLAUDE.md §9.8. **Rule: every refusal on screen shows its tx hash.** The step cards show it, and the Verifiable panel shows it in the revert pill.

## Setup before recording
- Start the services: vault, relayer, and the web app on `http://localhost:3210` (or the VPS host).
- Click **New run**. Browser zoom 90%.
- Keep a terminal ready for `npm run judge`.
- Optional: run steps 9–13 once beforehand and cut the waiting out of the video. Each step takes 30–90 s of chain time.

| Time | Screen | Voice-over (suggested) |
|---|---|---|
| 0:00–0:20 | README hero, then the app header | "Small exporters wait 90 days to be paid, and lenders won't advance cash because they can't trust the papers. HARBR makes every invoice a signed, confirmed obligation, quantum-safe from end to end." |
| 0:20–0:45 | Step 1 as Exporter, then Carrier, then Buyer (milestone 60% → 80%). Then Confidential mode: open as Buyer ✓ and as Outsider ✗ | "The exporter seals the invoice in the browser with ML-KEM-1024, and only a hash goes on chain. Carrier and buyer confirm with ML-DSA-87, verified on chain. An outsider's browser can't open it." |
| 0:45–1:05 | Step 3: Financier B → **DuplicateFingerprint** (tx hash visible). Then "Weak control: naive registry": financed twice | "Register the same invoice again: refused on chain. Here's a naive registry for contrast: same invoice, financed twice." |
| 1:05–1:25 | Step 9 result: $65k **OverLimit** at Shipped, $60k ok, acceptance lifts the limit. Steps 5–6: $60k **OverLimit**, $50k ok | "The advance rises with each milestone, and anything over the limit is refused on chain." |
| 1:25–1:45 | Step 10: credit history panel, Tier 1 → +$85,000; "Share history" | "Every repayment builds a portable on-chain record. Three on-time payments from two approved buyers earn Tier 1 and a better rate, and the details are shared only by sealing them to a chosen lender." |
| 1:45–2:15 | Step 11: program signed by buyer + financier, 3 invoices approved in one transaction, early payment **$49,260.28** vs $1,479.45 at the supplier's own 18% | "A big buyer's approval lets its suppliers get paid now at the buyer's cheaper rate: $49,260 today on a $50,000 invoice." |
| 2:15–2:35 | Step 12: pool panel (share price up, $100 of the fee in the first-loss reserve), A $100,599.99 / B $50,299.99. Step 13: **ExposureLimit** | "Lenders pool funds in an Asset Kit ERC-4626 vault. Repayment raises the share price, and a 2-of-3 ML-DSA committee sets risk limits the pool enforces." |
| 2:35–2:50 | Terminal: `npm run judge` → **16/16 PASS** | "Don't trust the video: one command re-checks every claim against the live chain." |
| 2:50–3:00 | /evidence page and the closing card | "HARBR: quantum-safe trade finance, live on QoreChain testnet." |

**On-screen labels to keep visible:** "hUSD · simulated test token", "fictional parties", "IRN = format placeholder", "demo history".
