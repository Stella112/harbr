// P4 live smoke on Diana against the running relayer (pnpm --filter @harbr/relayer start).
// Uses a separate SMOKE invoice, so the demo's cocoa invoice fingerprint stays unused.
//  1. EXPORTER signs RegisterObligation (client-side ML-DSA-87) → relayer → success, ObligationRegistered decoded
//  2. tampered signature + submitOnRevert → mined on-chain revert, BadSignature()
//  3. same tampered intent without submitOnRevert → 409, nothing sent
//  4. v5 token move: FIN_A signs FundCredit (ML-DSA receive authorisation on hUSD) for 1 hUSD; the relayer delivers it
//     to CollateralController.fundPQ. No holder window is opened (Q-Day drill W1, docs/QDAY_DRILL.md).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { keccak256, stringToHex, toHex, type Hex } from "viem";
import { roleKeys, fingerprint, invoiceKey, irnKey, type InvoiceIdentity } from "@harbr/pq";
import { publicClient, signIntent, ADDRESSES, ObligationRegistryAbi, CollateralControllerAbi, HarbrTestUSDAbi } from "@harbr/chain";

const RELAYER = process.env.RELAYER_URL ?? "http://localhost:8788";
const env = readFileSync(resolve(import.meta.dirname, "../../../.env"), "utf8");
const mnemonic = (r: string) => env.match(new RegExp(`^${r}_MNEMONIC="?([^"\\r\\n]+)"?`, "m"))![1]!;
const [exporter, buyer, carrier, finA] = await Promise.all(["EXPORTER", "BUYER", "CARRIER", "FIN_A"].map((r) => roleKeys(mnemonic(r))));
const out: Record<string, unknown> = {};
const post = async (body: unknown) => {
  const r = await fetch(`${RELAYER}/v1/intents`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { http: r.status, ...(await r.json()) };
};

async function registerIntent(tag: string) {
  const nonce = (await publicClient.readContract({ address: ADDRESSES.ObligationRegistry, abi: ObligationRegistryAbi, functionName: "nonces", args: [exporter.evm] })) as bigint;
  const block = await publicClient.getBlock();
  const inv: InvoiceIdentity = { sellerId: "SMOKE-SELLER (fictional)", buyerId: "SMOKE-BUYER (fictional)", invoiceNumber: `SMOKE-${tag}`, amount: "1000.00", currency: "USD", issueDate: "2026-11-30" };
  const fields = {
    fingerprint: fingerprint(inv), invoiceKey: invoiceKey(inv), irnHash: irnKey(inv),
    exporter: exporter.evm, buyer: buyer.evm, carrier: carrier.evm,
    amount: (1_000n * 1_000_000n).toString(), // $1,000 in hUSD base units (smoke only)
    dueDate: (block.timestamp + 90n * 86400n).toString(),
    docHash: keccak256(stringToHex(`smoke doc ${tag}`)),
    nonce: nonce.toString(),
    deadline: (block.timestamp + 3600n).toString(),
  };
  const { sig } = signIntent("RegisterObligation", fields, exporter.dsa.secretKey);
  return { intent: "RegisterObligation", fields, sig };
}

const st = await (await fetch(`${RELAYER}/v1/status`)).json();
out.statusBefore = { relayer: st.relayer, live: st.window.live, remainingTxs: st.window.remainingTxs, targets: st.window.allowedTargets.length };

// 1. valid intent lands
const tag = String(Date.now());
const ok = await post(await registerIntent(tag));
out.valid = { http: ok.http, txHash: ok.txHash, status: ok.status, gasUsed: ok.gasUsed, simulated: ok.simulated };
if (ok.txHash) {
  const rc = await (await fetch(`${RELAYER}/v1/tx/${ok.txHash}`)).json();
  out.validEvents = rc.events?.map((e: any) => `${e.contract}.${e.event}`);
}

// 2. tampered → mined revert
const t = await registerIntent(`${tag}-tampered`);
const b = Buffer.from(t.sig.slice(2), "hex");
b[2000]! ^= 0x01;
const tampered = { ...t, sig: ("0x" + b.toString("hex")) as Hex };
const rev = await post({ ...tampered, submitOnRevert: true });
out.tamperedMined = { http: rev.http, txHash: rev.txHash, status: rev.status, decodedError: rev.decodedError, gasUsed: rev.gasUsed };

// 3. tampered without submitOnRevert → 409, nothing sent
const refused = await post(tampered);
out.tamperedRefused = { http: refused.http, error: refused.error, decodedError: refused.decodedError, submitted: refused.submitted };

// 4. v5 token move through the relayer: FIN_A funds 1 hUSD with an ML-DSA receive authorisation
const liq = () => publicClient.readContract({ address: ADDRESSES.CollateralController, abi: CollateralControllerAbi, functionName: "liquidity", args: [finA.evm] }) as Promise<bigint>;
const before = await liq();
const tokNonce = (await publicClient.readContract({ address: ADDRESSES.HarbrTestUSD, abi: HarbrTestUSDAbi, functionName: "nonces", args: [finA.evm] })) as bigint;
const fb = await publicClient.getBlock();
const fundFields = {
  from: finA.evm, to: ADDRESSES.CollateralController, value: "1000000", purpose: keccak256(toHex("harbr.fund")),
  nonce: tokNonce.toString(), deadline: (fb.timestamp + 3600n).toString(),
};
const fund = await post({ intent: "FundCredit", fields: fundFields, sig: signIntent("FundCredit", fundFields, finA.dsa.secretKey).sig });
out.pqFund = { http: fund.http, txHash: fund.txHash, status: fund.status, decodedError: fund.decodedError, gasUsed: fund.gasUsed, liquidityDelta: ((await liq()) - before).toString() };

console.log(JSON.stringify(out, null, 1));
const pass = ok.status === "success" && (out.validEvents as string[] | undefined)?.includes("ObligationRegistry.ObligationRegistered")
  && rev.status === "reverted" && rev.decodedError === "BadSignature()" && refused.http === 409 && refused.submitted === false
  && fund.status === "success" && (out.pqFund as any).liquidityDelta === "1000000";
console.log(pass ? "RELAYER SMOKE PASS" : "RELAYER SMOKE FAIL");
process.exit(pass ? 0 : 1);
