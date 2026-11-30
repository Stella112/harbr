// HARBR vault: a content-addressed ciphertext store (prompt §4 "Off-chain: Vault").
// - Stores ciphertext only: every upload must be a HARBR container (QoreSeal envelope + sender's ML-DSA-87
//   signature) that verifies; anything else is refused with a stable code.
// - Content-addressed by sha256(container), so tampering changes the id and the on-chain docHash check fails.
// - Logs only method, path id, size, sender and result code. Never bodies (CLAUDE.md rule 4).
import { createServer, type IncomingMessage, type ServerResponse, type Server } from "node:http";
import { mkdirSync, existsSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { verifyEnvelope, isHarbrSealError, type VerifyOptions } from "@harbr/seal";
import { verifyRecipientCard, type RecipientCard } from "@qorechain/qoreseal";

export const MAX_BODY_BYTES = 5 * 1024 * 1024;
const ID_RE = /^0x[0-9a-f]{64}$/;
const QOR_RE = /^qor1[02-9ac-hj-np-z]{38}$/;

export interface ChainKeys {
  pqPublicKey: Uint8Array;
  mlkemPublicKey: Uint8Array;
}

export interface VaultOptions {
  storeDir: string;
  /** On-chain ML-DSA key lookup for container senders. Omit only in tests that inject their own. */
  registeredKey?: VerifyOptions["registeredKey"];
  /** On-chain ML-DSA + ML-KEM keys for a qor1 address (recipient card checks). */
  chainKeys?: (address: string) => Promise<ChainKeys | undefined>;
  chainId?: string;
  log?: (entry: Record<string, unknown>) => void;
  corsOrigin?: string;
}

export function createVault(opts: VaultOptions): Server {
  const blobs = join(opts.storeDir, "blobs");
  const cards = join(opts.storeDir, "cards");
  mkdirSync(blobs, { recursive: true });
  mkdirSync(cards, { recursive: true });
  const log = opts.log ?? ((e) => console.log(JSON.stringify(e)));
  const chainId = opts.chainId ?? "qorechain-diana";

  return createServer(async (req, res) => {
    const started = Date.now();
    const entry: Record<string, unknown> = { method: req.method, route: routeOf(req.url ?? "") };
    const send = (status: number, body: unknown, extra: Record<string, unknown> = {}) => {
      Object.assign(entry, extra, { status, ms: Date.now() - started });
      if (status >= 400 && body && typeof body === "object" && "error" in body) entry.code = (body as { error: string }).error;
      log(entry);
      res.writeHead(status, { "content-type": "application/json", ...cors(opts.corsOrigin) });
      res.end(JSON.stringify(body));
    };
    try {
      if (req.method === "OPTIONS") {
        res.writeHead(204, cors(opts.corsOrigin));
        return res.end();
      }
      const url = new URL(req.url ?? "/", "http://vault");
      const parts = url.pathname.split("/").filter(Boolean);

      if (req.method === "GET" && url.pathname === "/health") return send(200, { ok: true, service: "harbr-vault" });

      // ---- blobs ----------------------------------------------------------------------------------------
      if (parts[0] === "v1" && parts[1] === "blob" && req.method === "PUT" && parts.length === 2) {
        const body = await readBody(req);
        entry.bytes = body.length;
        let v;
        try {
          v = await verifyEnvelope(body, { registeredKey: opts.registeredKey });
        } catch (e) {
          if (isHarbrSealError(e)) return send(400, { error: e.code, message: e.message });
          throw e;
        }
        const id = v.id;
        const path = join(blobs, `${id.slice(2)}.bin`);
        const existed = existsSync(path);
        if (!existed) atomicWrite(path, body);
        return send(existed ? 200 : 201, { id, bytes: body.length, sender: v.sender, purpose: v.purpose, mode: v.mode, recipients: v.recipients, stored: !existed },
          { id, sender: v.sender });
      }
      if (parts[0] === "v1" && parts[1] === "blob" && req.method === "GET" && parts.length === 3) {
        const id = parts[2]!.toLowerCase();
        if (!ID_RE.test(id)) return send(400, { error: "BAD_ID" });
        const path = join(blobs, `${id.slice(2)}.bin`);
        if (!existsSync(path)) return send(404, { error: "NOT_FOUND" }, { id });
        const bytes = readFileSync(path);
        const actual = "0x" + createHash("sha256").update(bytes).digest("hex");
        if (actual !== id) return send(500, { error: "STORE_INTEGRITY" }, { id }); // never serve tampered bytes
        Object.assign(entry, { id, bytes: bytes.length, status: 200, ms: Date.now() - started });
        log(entry);
        res.writeHead(200, { "content-type": "application/octet-stream", "x-harbr-id": id, ...cors(opts.corsOrigin) });
        return res.end(bytes);
      }

      // ---- recipient cards (public, signed; enable QoreSeal hybrid mode by address) ----------------------
      if (parts[0] === "v1" && parts[1] === "cards" && parts.length === 3) {
        const address = parts[2]!;
        if (!QOR_RE.test(address)) return send(400, { error: "BAD_ADDRESS" });
        const path = join(cards, `${address}.json`);
        if (req.method === "GET") {
          if (!existsSync(path)) return send(404, { error: "NOT_FOUND" });
          return send(200, JSON.parse(readFileSync(path, "utf8")), { address });
        }
        if (req.method === "PUT") {
          if (!opts.chainKeys) return send(501, { error: "CARDS_DISABLED" });
          const body = await readBody(req, 64 * 1024);
          let card: RecipientCard;
          try {
            card = JSON.parse(new TextDecoder().decode(body));
          } catch {
            return send(400, { error: "BAD_JSON" });
          }
          if (card.address !== address) return send(400, { error: "ADDRESS_MISMATCH" });
          const keys = await opts.chainKeys(address);
          if (!keys) return send(400, { error: "KEY_NOT_REGISTERED" }, { address });
          try {
            verifyRecipientCard({ card, chainId, pqPublicKey: keys.pqPublicKey, mlkemPublicKey: keys.mlkemPublicKey });
          } catch (e) {
            return send(400, { error: "CARD_INVALID", message: (e as Error).message }, { address });
          }
          atomicWrite(path, Buffer.from(JSON.stringify(card)));
          return send(201, { address, stored: true }, { address });
        }
      }
      return send(404, { error: "NO_ROUTE" });
    } catch (e) {
      if ((e as Error).message === "TOO_LARGE") return send(413, { error: "TOO_LARGE" });
      return send(500, { error: "INTERNAL", message: (e as Error).message });
    }
  });
}

function routeOf(url: string) {
  // route only, never query strings or bodies
  return url.split("?")[0]!.replace(/\/0x[0-9a-fA-F]{64}$/, "/:id").replace(/\/qor1[0-9a-z]+$/, "/:address");
}

function cors(origin = "*"): Record<string, string> {
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "GET, PUT, OPTIONS",
    "access-control-allow-headers": "content-type",
    "access-control-expose-headers": "x-harbr-id",
  };
}

async function readBody(req: IncomingMessage, max = MAX_BODY_BYTES): Promise<Uint8Array> {
  const chunks: Buffer[] = [];
  let n = 0;
  for await (const c of req) {
    n += (c as Buffer).length;
    if (n > max) throw new Error("TOO_LARGE");
    chunks.push(c as Buffer);
  }
  return new Uint8Array(Buffer.concat(chunks));
}

function atomicWrite(path: string, data: Uint8Array) {
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, data);
  renameSync(tmp, path);
}

export type { ServerResponse };
