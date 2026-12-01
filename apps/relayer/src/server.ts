// HARBR relayer (prompt §4 Off-chain "Relayer"; must-have 7).
// Pattern credit: the relayer of "Redzone" (RedZone) by @ponram06, QoreChain Developer Fest
// (https://build.qorechain.io/p/redzone, https://github.com/ponram06/redzone): users' ML-DSA-signed actions are
// submitted by a relayer through an EVM window scoped to the app's contracts, and msg.sender is never used for
// authorisation. Pattern only, no code copied. HARBR adds: simulation before submit with decoded errors, an
// opt-in "submitOnRevert" so demo refusals become mined on-chain reverts, window auto-renewal sized from real
// fee caps, and a strict intent allow-list (no free-form to/data).
//
// The relayer holds only its own operator key. It never sees plaintext or user keys: intents carry hashes,
// amounts, addresses and ML-DSA signatures. Logs record intent name, signer, tx hash, status and decoded error.
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { Hex } from "viem";
import { encodeIntentCall, IntentError, WEI_PER_UQOR, NET, type IntentRequest, type SentTx, type WindowStatus } from "@harbr/chain";

export interface RelayerChain {
  address: Hex;
  /** eth_call + estimateGas as the relayer; ok=false carries the decoded revert. */
  simulate(to: Hex, data: Hex): Promise<{ ok: true; gas: bigint } | { ok: false; error?: string }>;
  send(to: Hex, data: Hex, gas: bigint): Promise<SentTx>;
  /** Decoded revert of a mined tx's call (replayed via eth_call). */
  decodeRevert(to: Hex, data: Hex): Promise<string | undefined>;
  window(): Promise<WindowStatus>;
  openWindow(): Promise<{ txHash: string }>;
  maxFeePerGas(): Promise<bigint>;
  allowedTargets: Hex[];
  receipt?(hash: Hex): Promise<unknown>;
  balanceWei?(): Promise<bigint>;
}

export interface RelayerOptions {
  log?: (e: Record<string, unknown>) => void;
  /** Gas limit used when submitting a call whose simulation reverted (chain bills ≥ 50% of it, Q6). */
  revertGas?: bigint;
  rateLimitPerMin?: number;
  corsOrigin?: string;
}

export const MAX_BODY = 64 * 1024;

export function createRelayer(chain: RelayerChain, opts: RelayerOptions = {}): Server {
  const log = opts.log ?? ((e) => console.log(JSON.stringify(e)));
  const revertGas = opts.revertGas ?? 700_000n;
  const limit = opts.rateLimitPerMin ?? 30;
  const hits = new Map<string, { n: number; t: number }>();

  // One queue: simulate + window + send run strictly in order, so nonces never race and each simulation sees
  // the state left by the previous relayed tx.
  let tail: Promise<unknown> = Promise.resolve();
  const enqueue = <T>(fn: () => Promise<T>): Promise<T> => {
    const p = tail.then(fn, fn);
    tail = p.catch(() => undefined);
    return p;
  };

  async function ensureWindow(gas: bigint) {
    const w = await chain.window();
    const fee = await chain.maxFeePerGas();
    const needUqor = (gas * fee * 125n) / 100n / WEI_PER_UQOR + 1n;
    const targets = chain.allowedTargets.map((a) => a.toLowerCase()).sort().join(",");
    const scopedRight = [...w.allowedTargets].sort().join(",") === targets;
    if (!w.live || w.remainingTxs < 2n || w.remainingValueUqor < needUqor || w.remainingBlocks < 30n || !scopedRight) {
      const r = await chain.openWindow();
      log({ event: "window_opened", txHash: r.txHash, reason: !w.live ? "not_live" : !scopedRight ? "scope" : "exhausted_or_expiring" });
    }
  }

  return createServer(async (req, res) => {
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { "content-type": "application/json", ...cors(opts.corsOrigin) });
      res.end(JSON.stringify(body, (_, v) => (typeof v === "bigint" ? v.toString() : v)));
    };
    try {
      if (req.method === "OPTIONS") {
        res.writeHead(204, cors(opts.corsOrigin));
        return res.end();
      }
      const url = new URL(req.url ?? "/", "http://relayer");

      if (req.method === "GET" && url.pathname === "/health") return send(200, { ok: true, service: "harbr-relayer" });

      // Change order 8.3: the VPS timer renews the window every 5 h. Inside the queue (opening a window advances
      // the account nonce), and only from the local machine (systemd timer → 127.0.0.1).
      if (req.method === "POST" && url.pathname === "/v1/window/renew") {
        const ip = req.socket.remoteAddress ?? "";
        if (!["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(ip)) return send(403, { error: "LOCAL_ONLY" });
        const r = await enqueue(async () => {
          const before = await chain.window();
          const opened = await chain.openWindow();
          log({ event: "window_opened", txHash: opened.txHash, reason: "timer" });
          return { before, txHash: opened.txHash, after: await chain.window() };
        });
        return send(200, r);
      }

      if (req.method === "GET" && url.pathname === "/v1/status") {
        const [w, bal] = await Promise.all([chain.window(), chain.balanceWei?.()]);
        return send(200, { relayer: chain.address, window: w, allowedTargets: chain.allowedTargets, balanceWei: bal, chainId: NET.chainId });
      }

      const txm = url.pathname.match(/^\/v1\/tx\/(0x[0-9a-fA-F]{64})$/);
      if (req.method === "GET" && txm) {
        if (!chain.receipt) return send(501, { error: "NOT_SUPPORTED" });
        return send(200, await chain.receipt(txm[1] as Hex));
      }

      if (req.method === "POST" && url.pathname === "/v1/intents") {
        const ip = req.socket.remoteAddress ?? "?";
        const now = Date.now();
        const h = hits.get(ip);
        if (h && now - h.t < 60_000 && h.n >= limit) return send(429, { error: "RATE_LIMITED" });
        hits.set(ip, h && now - h.t < 60_000 ? { n: h.n + 1, t: h.t } : { n: 1, t: now });

        let body: IntentRequest & { submitOnRevert?: boolean };
        try {
          body = JSON.parse(await readBody(req));
        } catch (e) {
          return send(400, { error: (e as Error).message === "TOO_LARGE" ? "TOO_LARGE" : "BAD_JSON" });
        }
        let call;
        try {
          call = encodeIntentCall(body);
        } catch (e) {
          if (e instanceof IntentError) {
            log({ event: "rejected", intent: String(body?.intent), code: e.code });
            return send(400, { error: e.code, message: e.message });
          }
          throw e;
        }
        if (!chain.allowedTargets.some((a) => a.toLowerCase() === call.to.toLowerCase())) return send(400, { error: "TARGET_NOT_ALLOWED" });

        const result = await enqueue(async () => {
          const sim = await chain.simulate(call.to, call.data);
          if (!sim.ok && !body.submitOnRevert) {
            return { status: 409 as const, body: { error: "SIMULATION_REVERTED", decodedError: sim.error, submitted: false } };
          }
          const gas = sim.ok ? sim.gas : revertGas;
          await ensureWindow(gas);
          const tx = await chain.send(call.to, call.data, gas);
          const decodedError = tx.status === "reverted" ? ((await chain.decodeRevert(call.to, call.data)) ?? (sim.ok ? undefined : sim.error)) : undefined;
          return {
            status: 200 as const,
            body: { ...tx, intent: body.intent, contract: call.contract, signer: call.signer, simulated: sim.ok ? "ok" : "reverted", decodedError, explorerUrl: NET.explorerTx + tx.txHash },
          };
        });
        log({
          event: "intent", intent: body.intent, signer: call.signer, contract: call.contract, httpStatus: result.status,
          txHash: (result.body as { txHash?: string }).txHash, status: (result.body as { status?: string }).status, decodedError: (result.body as { decodedError?: string }).decodedError,
        });
        return send(result.status, result.body);
      }
      return send(404, { error: "NO_ROUTE" });
    } catch (e) {
      log({ event: "error", message: (e as Error).message?.slice(0, 200) });
      return send(500, { error: "INTERNAL", message: (e as Error).message?.slice(0, 200) });
    }
  });
}

function cors(origin = "*"): Record<string, string> {
  return { "access-control-allow-origin": origin, "access-control-allow-methods": "GET, POST, OPTIONS", "access-control-allow-headers": "content-type" };
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let n = 0;
  for await (const c of req) {
    n += (c as Buffer).length;
    if (n > MAX_BODY) throw new Error("TOO_LARGE");
    chunks.push(c as Buffer);
  }
  return Buffer.concat(chunks).toString("utf8");
}
