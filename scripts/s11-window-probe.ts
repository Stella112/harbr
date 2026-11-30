// S11 probe: does MsgConvertCoin need the sender to hold an open EVM window? Opens a small window for FIN_A
// scoped to the fUSD contract (0.5 QOR cap), then the caller re-runs convert-fusd.ts FIN_A 100.
import { keysOf, NET } from "./lib/env.ts";
import { openWindow } from "./lib/evm.ts";
const k = await keysOf("FIN_A");
console.log(JSON.stringify(await openWindow(k, { blocks: 300, maxTxs: 3, maxValueUqor: 500_000, allowedTargets: [NET.fusd] })));
