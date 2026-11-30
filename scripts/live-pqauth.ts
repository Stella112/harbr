// P3 step 4b: the required "one live test against the real precompile" (CLAUDE.md §6 PQAuth tests).
// Foundry forks cannot run QoreChain precompiles (P2 fork check), so this runs on Diana:
//   success: the six real ML-DSA-87 binds from bind-keys.ts (each verified by 0x…0a01 on chain)
//   (b) tampered signature (one byte flipped)        → must REVERT on chain with BadSignature()
//   (c) replayed nonce (valid signature, nonce 0)     → must REVERT on chain with WrongNonce(...)
// Both are sent WITHOUT simulation, with an explicit gas limit, so the refusal is a mined reverted tx.
// The revert reason is decoded by replaying the same call via eth_call.
import { decodeErrorResult, keccak256, toHex, type Hex } from "viem";
import { keysOf } from "./lib/env.ts";
import { sendRaw, pub, fees, openWindow, windowValueUqor } from "./lib/evm.ts";
import { bindCalldata, KB_ABI, deployed } from "./lib/intents.ts";

const relayer = await keysOf("RELAYER");
// A successful real bind used ~297k gas; the chain bills >= 50% of the limit (Q6), so keep the limit tight.
const GAS = 600_000n;
// Fresh window scoped to KeyBinding, value cap sized for exactly these 2 txs at the real fee cap.
const { maxFeePerGas } = await fees();
const kbAddr = deployed().contracts.KeyBinding!.address;
console.log(JSON.stringify({ step: "window", ...(await openWindow(relayer, { blocks: 300, maxTxs: 2, maxValueUqor: windowValueUqor([GAS, GAS], maxFeePerGas), allowedTargets: [kbAddr] })) }));

async function reason(to: Hex, data: Hex): Promise<string> {
  try {
    await pub.call({ account: relayer.evm, to, data });
    return "NO REVERT";
  } catch (e: any) {
    const raw: Hex | undefined = e?.cause?.data ?? e?.data ?? e?.cause?.cause?.data;
    if (!raw) return `revert (undecoded): ${String(e?.shortMessage ?? e).slice(0, 160)}`;
    try {
      const d = decodeErrorResult({ abi: KB_ABI, data: raw });
      return `${d.errorName}(${(d.args ?? []).map(String).join(", ")})`;
    } catch {
      return `revert data ${raw.slice(0, 74)}`;
    }
  }
}

const out: Record<string, unknown> = {};

// (b) tampered: AUDITOR binds a NEW kem hash (so AlreadyBound can't mask the result), signature byte flipped.
const auditor = await keysOf("AUDITOR");
const b = await bindCalldata(auditor, { kemHash: keccak256(toHex("harbr live-test: tampered")) });
const bytes = Buffer.from(b.sig.slice(2), "hex");
bytes[1000]! ^= 0x01;
const tamperedData = b.data(`0x${bytes.toString("hex")}`);
out.tampered = { expected: "BadSignature()", decoded: await reason(b.to, tamperedData), ...(await sendRaw(relayer, b.to, tamperedData, GAS)) };

// (c) replay: EXPORTER signs a correct BindKey with nonce 0 (already consumed by its bind).
const exporter = await keysOf("EXPORTER");
const c = await bindCalldata(exporter, { nonce: 0n, kemHash: keccak256(toHex("harbr live-test: replay")) });
out.replayedNonce = { expected: "WrongNonce(exporter, 1, 0)", decoded: await reason(c.to, c.data()), ...(await sendRaw(relayer, c.to, c.data(), GAS)) };

console.log(JSON.stringify(out, null, 1));
const ok = (out.tampered as any).status === "reverted" && (out.replayedNonce as any).status === "reverted"
  && String((out.tampered as any).decoded).startsWith("BadSignature") && String((out.replayedNonce as any).decoded).startsWith("WrongNonce");
console.log(ok ? "LIVE PQAUTH PASS" : "LIVE PQAUTH FAIL");
process.exit(ok ? 0 : 1);
