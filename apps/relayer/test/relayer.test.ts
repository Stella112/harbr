import { describe, it, expect, beforeEach, afterEach } from "vitest";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { keccak256, stringToHex, getAddress, type Hex } from "viem";
import { intentFields } from "@harbr/pq";
import { RELAYED_TARGETS, ADDRESSES, type WindowStatus } from "@harbr/chain";
import { createRelayer, type RelayerChain } from "../src/server.js";

const SIG = ("0x" + "cd".repeat(4627)) as Hex;
const EXPORTER = "0xbE6393dbAaD7B4985069655F333283304641f7a7";

function drawBody(over: Record<string, unknown> = {}) {
  return { intent: "Draw", fields: { exporter: EXPORTER, amount: "30000000000", to: EXPORTER, nonce: "0", deadline: "1800000000" }, sig: SIG, ...over };
}

class FakeChain implements RelayerChain {
  address = "0x00000000000000000000000000000000000000aa" as Hex;
  allowedTargets = RELAYED_TARGETS;
  simulateResult: { ok: true; gas: bigint } | { ok: false; error?: string } = { ok: true, gas: 400_000n };
  sent: { to: Hex; data: Hex; gas: bigint; nonce: number }[] = [];
  windows = 0;
  win: WindowStatus = { live: true, remainingTxs: 50n, remainingValueUqor: 10_000_000n, remainingBlocks: 1000n, allowedTargets: RELAYED_TARGETS.map((a) => a.toLowerCase()) };
  sendDelay = 0;
  async simulate() {
    return this.simulateResult;
  }
  async send(to: Hex, data: Hex, gas: bigint) {
    const nonce = this.sent.length;
    if (this.sendDelay) await new Promise((r) => setTimeout(r, this.sendDelay * (5 - nonce)));
    this.sent.push({ to, data, gas, nonce });
    return { txHash: ("0x" + nonce.toString(16).padStart(64, "0")) as Hex, status: this.simulateResult.ok ? ("success" as const) : ("reverted" as const), gasUsed: "1", block: "1" };
  }
  async decodeRevert() {
    return this.simulateResult.ok ? undefined : this.simulateResult.error;
  }
  async window() {
    return this.win;
  }
  async openWindow() {
    this.windows++;
    this.win = { ...this.win, live: true, remainingTxs: 100n, remainingValueUqor: 10_000_000n, remainingBlocks: 17280n };
    return { txHash: "WINDOW" };
  }
  async maxFeePerGas() {
    return 123_750_000_000n;
  }
}

let chain: FakeChain, server: Server, base: string;
const logs: string[] = [];
beforeEach(async () => {
  chain = new FakeChain();
  server = createRelayer(chain, { log: (e) => logs.push(JSON.stringify(e)), rateLimitPerMin: 1000 });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(() => server.close());

const post = async (body: unknown) => {
  const r = await fetch(`${base}/v1/intents`, { method: "POST", body: JSON.stringify(body) });
  return { status: r.status, body: await r.json() };
};

describe("validation (no free-form calls)", () => {
  it("rejects unknown intents, bad fields, bad signature length, junk JSON", async () => {
    expect((await post(drawBody({ intent: "Transfer" }))).body.error).toBe("UNKNOWN_INTENT");
    expect((await post(drawBody({ fields: { exporter: EXPORTER } }))).body.error).toBe("BAD_FIELDS");
    expect((await post(drawBody({ sig: "0x00" }))).body.error).toBe("BAD_SIGNATURE_LENGTH");
    expect((await post({ intent: "Draw", fields: { ...drawBody().fields, to: "0xnope" }, sig: SIG })).body.error).toBe("BAD_FIELDS");
    const r = await fetch(`${base}/v1/intents`, { method: "POST", body: "{not json" });
    expect((await r.json()).error).toBe("BAD_JSON");
    expect(chain.sent.length).toBe(0);
  });
  it("only HARBR targets are ever called", async () => {
    chain.allowedTargets = [getAddress(ADDRESSES.KeyBinding)]; // Draw goes to the controller → refused
    expect((await post(drawBody())).body.error).toBe("TARGET_NOT_ALLOWED");
    expect(chain.sent.length).toBe(0);
  });
});

describe("simulate → submit", () => {
  it("a passing intent is sent with the simulated gas and returns the tx hash", async () => {
    const r = await post(drawBody());
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ status: "success", intent: "Draw", contract: "CollateralController", simulated: "ok", signer: EXPORTER });
    expect(r.body.explorerUrl).toContain(r.body.txHash);
    expect(chain.sent[0]!.gas).toBe(400_000n);
    expect(chain.sent[0]!.to).toBe(getAddress(ADDRESSES.CollateralController));
  });
  it("a reverting intent is refused with 409 and NOT sent when submitOnRevert is off", async () => {
    chain.simulateResult = { ok: false, error: "OverLimit(60000000000, 50000000000)" };
    const r = await post(drawBody({ fields: { ...drawBody().fields, amount: "60000000000" } }));
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ error: "SIMULATION_REVERTED", decodedError: "OverLimit(60000000000, 50000000000)", submitted: false });
    expect(chain.sent.length).toBe(0);
  });
  it("with submitOnRevert the refusal is mined as an on-chain revert (fixed gas) with its decoded error", async () => {
    chain.simulateResult = { ok: false, error: "BadSignature()" };
    const r = await post(drawBody({ submitOnRevert: true }));
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ status: "reverted", simulated: "reverted", decodedError: "BadSignature()" });
    expect(chain.sent.length).toBe(1);
    expect(chain.sent[0]!.gas).toBe(700_000n);
  });
});

describe("window manager", () => {
  it("reuses a healthy scoped window", async () => {
    await post(drawBody());
    expect(chain.windows).toBe(0);
  });
  it.each([
    ["not live", { live: false }],
    ["out of txs", { remainingTxs: 1n }],
    ["out of value", { remainingValueUqor: 10n }],
    ["near expiry", { remainingBlocks: 5n }],
    ["wrong scope", { allowedTargets: ["0x0000000000000000000000000000000000000001"] }],
  ])("opens a new window when %s", async (_, patch) => {
    chain.win = { ...chain.win, ...(patch as Partial<WindowStatus>) };
    await post(drawBody());
    expect(chain.windows).toBe(1);
    expect(chain.sent.length).toBe(1);
  });
});

describe("queue", () => {
  it("concurrent intents are sent one at a time, in arrival order", async () => {
    chain.sendDelay = 10; // earlier sends take longer: a race would reorder them
    const bodies = [0, 1, 2, 3, 4].map((i) => drawBody({ fields: { ...drawBody().fields, nonce: String(i) } }));
    const results = await Promise.all(bodies.map((b) => post(b)));
    expect(results.every((r) => r.status === 200)).toBe(true);
    expect(chain.sent.map((s) => s.nonce)).toEqual([0, 1, 2, 3, 4]);
  });
});

describe("logging", () => {
  it("never logs signatures or field values beyond the signer", async () => {
    await post(drawBody());
    await post(drawBody({ intent: "Nope" }));
    const all = logs.join("\n");
    expect(all).not.toContain("cdcdcdcd");
    expect(all).not.toContain("30000000000");
    expect(all).toContain('"intent":"Draw"');
  });
});

describe("every intent is routable", () => {
  it.each(["BindKey", "RegisterObligation", "ConfirmByBuyer", "ConfirmShipment", "MarkDisputed", "PostOffer", "AcceptOffer", "Draw"])("%s", async (intent) => {
    const fields: Record<string, string> = {};
    intentFields(intent as never).forEach((f, i) => {
      fields[f.name] = f.type === "address" ? EXPORTER : f.type === "bytes32" ? keccak256(stringToHex(String(i))) : String(i + 1);
    });
    const extra = intent === "AcceptOffer" ? { maxAmount: "1", salt: keccak256(stringToHex("s")) } : undefined;
    const r = await post({ intent, fields, extra, sig: SIG });
    expect(r.status).toBe(200);
  });
});
