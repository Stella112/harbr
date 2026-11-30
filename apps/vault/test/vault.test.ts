import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import { generateSealKeys, recipientOf, seal } from "@qorechain/qoreseal";
import { dsaKeygen } from "@harbr/pq";
import { sealDoc, signEnvelope, parseContainer, SEAL_CHAIN_ID } from "@harbr/seal";
import { createVault } from "../src/server.js";

const MARKER = "PLAINTEXT-MARKER-vault-cocoa";
const plaintext = new TextEncoder().encode(JSON.stringify({ marker: MARKER, invoice: "INV-001", amount: "100000.00", note: "fictional" }));
const EXPORTER = "0xbE6393dbAaD7B4985069655F333283304641f7a7" as const;
const exporterDsa = dsaKeygen(), otherDsa = dsaKeygen();
const buyer = generateSealKeys();
const logs: string[] = [];
let dir: string, base: string, close: () => void;

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "harbr-vault-"));
  const server = createVault({
    storeDir: dir,
    registeredKey: async (sender) => (sender.toLowerCase() === EXPORTER.toLowerCase() ? exporterDsa.publicKey : undefined),
    log: (e) => logs.push(JSON.stringify(e)),
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  close = () => server.close();
});
afterAll(() => {
  close();
  rmSync(dir, { recursive: true, force: true });
});

const put = (body: Uint8Array) => fetch(`${base}/v1/blob`, { method: "PUT", body });
const good = () => sealDoc({ plaintext, purpose: "harbr/invoice", sender: { evm: EXPORTER, dsa: exporterDsa }, recipients: [{ keys: recipientOf(buyer) }] });

describe("vault rejects non-envelopes", () => {
  it("random bytes -> NOT_HARBR_CONTAINER", async () => {
    const r = await put(crypto.getRandomValues(new Uint8Array(512)));
    expect(r.status).toBe(400);
    expect((await r.json()).error).toBe("NOT_HARBR_CONTAINER");
  });
  it("plaintext JSON -> NOT_HARBR_CONTAINER (and never stored)", async () => {
    const r = await put(plaintext);
    expect((await r.json()).error).toBe("NOT_HARBR_CONTAINER");
  });
  it("a bare (unsigned) QoreSeal envelope -> NOT_HARBR_CONTAINER", async () => {
    const env = seal({ chainId: SEAL_CHAIN_ID, purpose: "harbr/invoice", plaintext, recipients: [recipientOf(buyer)] });
    expect((await (await put(env)).json()).error).toBe("NOT_HARBR_CONTAINER");
  });
  it("bad signature -> BAD_SIGNATURE", async () => {
    const d = await good();
    const t = d.container.slice(); t[t.length - 2]! ^= 1;
    expect((await (await put(t)).json()).error).toBe("BAD_SIGNATURE");
  });
  it("signed by a key that is not the sender's registered key -> KEY_MISMATCH", async () => {
    const c = parseContainer((await good()).container);
    const forged = signEnvelope(c.envelope, { purpose: c.purpose, sender: EXPORTER, dsa: otherDsa });
    expect((await (await put(forged)).json()).error).toBe("KEY_MISMATCH");
  });
  it("sender with no registered key -> KEY_NOT_REGISTERED", async () => {
    const d = await sealDoc({ plaintext, purpose: "harbr/invoice", sender: { evm: "0x104456304833B21508815998df2f8A35d0C7E888", dsa: otherDsa }, recipients: [{ keys: recipientOf(buyer) }] });
    expect((await (await put(d.container)).json()).error).toBe("KEY_NOT_REGISTERED");
  });
  it("over 5 MB -> TOO_LARGE", async () => {
    const r = await put(new Uint8Array(5 * 1024 * 1024 + 1));
    expect(r.status).toBe(413);
  });
});

describe("vault stores and serves valid containers", () => {
  it("PUT then GET returns identical bytes; id = sha256; idempotent", async () => {
    const d = await good();
    const r = await put(d.container);
    expect(r.status).toBe(201);
    const j = await r.json();
    expect(j).toMatchObject({ id: d.id, bytes: d.container.length, sender: EXPORTER, purpose: "harbr/invoice", mode: "hybrid", recipients: 1 });
    const g = await fetch(`${base}/v1/blob/${d.id}`);
    expect(g.status).toBe(200);
    expect(new Uint8Array(await g.arrayBuffer())).toEqual(d.container);
    expect((await put(d.container)).status).toBe(200); // already stored
  });
  it("unknown or malformed ids", async () => {
    expect((await fetch(`${base}/v1/blob/0x${"0".repeat(64)}`)).status).toBe(404);
    expect((await fetch(`${base}/v1/blob/../../etc/passwd`)).status).toBe(404);
    expect((await fetch(`${base}/v1/blob/0x1234`)).status).toBe(400);
  });
  it("a store file corrupted on disk is never served", async () => {
    const d = await good();
    await put(d.container);
    const file = join(dir, "blobs", `${d.id.slice(2)}.bin`);
    const b = readFileSync(file); b[b.length - 1]! ^= 1; writeFileSync(file, b);
    const g = await fetch(`${base}/v1/blob/${d.id}`);
    expect(g.status).toBe(500);
    expect((await g.json()).error).toBe("STORE_INTEGRITY");
  });
});

describe("no plaintext anywhere (definition of done #3)", () => {
  it("store files and logs never contain the plaintext marker", async () => {
    await put((await good()).container);
    const files = readdirSync(join(dir, "blobs"));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      const b = readFileSync(join(dir, "blobs", f));
      expect(b.includes(Buffer.from(MARKER))).toBe(false);
      expect(b.includes(Buffer.from("INV-001"))).toBe(false);
    }
    const all = logs.join("\n");
    expect(all).not.toContain(MARKER);
    expect(all).not.toContain("INV-001");
    expect(logs.length).toBeGreaterThan(5);
  });
});
