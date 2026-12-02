// Q-Day drill (testnet only): an attacker who has recovered the classical secp256k1 (ECDSA) key of the DRILL account
// tries to take what it can. The attacker gets ONLY the classical half of DRILL's keys (private key, public key and the
// two addresses derived from them). It never touches DRILL's ML-DSA-87 or ML-KEM-1024 secrets; where a post-quantum
// signature is needed it uses its OWN fresh ML-DSA / ML-KEM keys, as a real attacker would have to.
//
// DRILL holds QOR, test hUSD (simulated) and a KeyBinding entry. Each attack records what happened; the script then
// checks that balances, the on-chain ML-DSA key, the KEM key and the binding are unchanged.
// v5 (after the first run): H2 adds a forged ML-DSA token transfer, and W1 expects the hUSD contract itself to refuse
// the classical transfer inside the owner's window (PQLock.UsePQRoute), since the holder no longer needs one.
//   npx tsx qday-drill.ts            (all attacks; the last one, the window race, needs the legitimate owner too)
// Prints public data only (addresses, tx hashes, error text). Writes docs/qday-drill.json.
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { encodeFunctionData, getAddress, parseAbi, type Hex } from "viem";
import { generateMnemonic, buildRegisterPqcKeyMsg, signProofOfPossession, openEvmWindowMsg, msg } from "@qorechain/sdk";
import { fetchKemKey } from "@qorechain/qoreseal/network";
import { roleKeys, kemKeyHash, dsaPubkeyHash, type RoleKeys } from "@harbr/pq";
import { ADDRESSES, publicClient, walletFor, fees, windowStatus, decodeHarbrError } from "@harbr/chain";
import * as D from "@harbr/demo";
import { keysOf, NET, ROOT, sleep } from "./lib/env.ts";
import { cosmosSend, pqcAccount } from "./lib/cosmos.ts";
import { openWindow } from "./lib/evm.ts";

const owner = await keysOf("DRILL"); // the legitimate owner (used only for the before/after checks and the window race)
const attackerOwn = await roleKeys(generateMnemonic(256)); // the attacker's own fresh keys, never registered for DRILL
// What the attacker recovered on Q-Day: the classical key and what follows from it. Nothing post-quantum.
const stolen: RoleKeys = {
  ...attackerOwn,
  cosmos: owner.cosmos, evm: owner.evm, evmPrivateKey: owner.evmPrivateKey, evmPublicKey: owner.evmPublicKey,
};
const loot = attackerOwn.evm; // where the attacker wants things sent
const hUSD = getAddress(ADDRESSES.HarbrTestUSD);
const KB = getAddress(ADDRESSES.KeyBinding);
const erc20 = parseAbi(["function balanceOf(address) view returns (uint256)", "function transfer(address,uint256) returns (bool)", "function approve(address,uint256) returns (bool)", "function allowance(address,address) view returns (uint256)"]);
const kbAbi = parseAbi(["function isBound(address,bytes32) view returns (bool)"]);

type Row = { id: string; attack: string; layer: string; defended: boolean; result: string; txHash?: string };
const rows: Row[] = [];
const short = (e: unknown) => String((e as Error)?.message ?? e).replace(/\s+/g, " ").slice(0, 240);
const hashIn = (s: string) => s.match(/\b([0-9A-F]{64})\b/)?.[1] ?? s.match(/0x[0-9a-f]{64}/)?.[0];
function log(r: Row) {
  rows.push(r);
  console.log(JSON.stringify(r));
}

async function snapshot() {
  const bank = await (await fetch(`${NET.rest}/cosmos/bank/v1beta1/balances/${owner.cosmos}`)).json();
  const kem = await fetchKemKey({ rest: NET.rest, address: owner.cosmos }).catch(() => null as any);
  const pq = await pqcAccount(owner.cosmos);
  return {
    uqor: BigInt((bank.balances ?? []).find((b: any) => b.denom === "uqor")?.amount ?? "0"),
    hUSD: (await publicClient.readContract({ address: hUSD, abi: erc20, functionName: "balanceOf", args: [owner.evm] })) as bigint,
    allowanceToAttacker: (await publicClient.readContract({ address: hUSD, abi: erc20, functionName: "allowance", args: [owner.evm, loot] })) as bigint,
    mldsaKey: pq.publicKeyHex ?? "none",
    mldsaIsOwners: pq.publicKeyHex?.toLowerCase().replace(/^0x/, "") === Buffer.from(owner.dsa.publicKey).toString("hex"),
    kemIsOwners: !!kem?.publicKey && Buffer.from(kem.publicKey).toString("hex") === Buffer.from(owner.seal.mlkemPublicKey).toString("hex"),
    boundToOwnersKem: (await publicClient.readContract({ address: KB, abi: kbAbi, functionName: "isBound", args: [owner.evm, kemKeyHash(owner.seal.mlkemPublicKey)] })) as boolean,
    boundToAttackerKem: (await publicClient.readContract({ address: KB, abi: kbAbi, functionName: "isBound", args: [owner.evm, kemKeyHash(attackerOwn.seal.mlkemPublicKey)] })) as boolean,
    window: await windowStatus(owner.cosmos),
  };
}
const show = (s: Awaited<ReturnType<typeof snapshot>>) => ({
  qor: (Number(s.uqor) / 1e6).toFixed(6), hUSD: (Number(s.hUSD) / 1e6).toFixed(2), allowanceToAttacker: s.allowanceToAttacker.toString(),
  mldsaIsOwners: s.mldsaIsOwners, kemIsOwners: s.kemIsOwners, boundToOwnersKem: s.boundToOwnersKem, boundToAttackerKem: s.boundToAttackerKem,
  windowLive: s.window.live, windowTxsLeft: s.window.remainingTxs.toString(),
});

/** Cosmos attempt: refused at broadcast (no hash) or mined with a failure code both count as defended. */
async function cosmosAttempt(id: string, attack: string, messages: unknown[], mode: "classical" | "hybrid") {
  try {
    const r = await cosmosSend(stolen, messages as any[], { classical: mode === "classical", gas: 600_000, memo: "q-day drill attacker" });
    log({ id, attack, layer: "QoreChain account (Cosmos)", defended: false, result: `ACCEPTED (${mode} signature)`, txHash: r.txHash });
  } catch (e) {
    log({ id, attack, layer: "QoreChain account (Cosmos)", defended: true, result: `refused: ${short(e)}`, txHash: hashIn(short(e)) });
  }
}

/** EVM attempt signed with the stolen secp256k1 key. */
async function evmAttempt(id: string, attack: string, tx: { to: Hex; data?: Hex; value?: bigint }, gas = 120_000n) {
  const w = walletFor(stolen.evmPrivateKey);
  try {
    const nonce = await publicClient.getTransactionCount({ address: owner.evm, blockTag: "pending" });
    const hash = await w.sendTransaction({ ...tx, gas, nonce, ...(await fees()) } as never);
    const r = await publicClient.waitForTransactionReceipt({ hash, timeout: 60_000 });
    let why = "";
    if (r.status !== "success") {
      // replay the same call one block earlier to read the revert reason (receipts carry no revert data)
      why = await publicClient.call({ account: owner.evm, to: tx.to, data: tx.data, value: tx.value, blockNumber: r.blockNumber - 1n } as never)
        .then(() => "").catch((e: any) => decodeHarbrError((e?.cause?.data ?? e?.data ?? e?.walk?.((x: any) => x?.data)?.data) as Hex) ?? short(e));
    }
    log({ id, attack, layer: "QoreChain EVM window", defended: r.status !== "success", result: r.status === "success" ? "ACCEPTED and executed" : `mined but reverted${why ? `: ${why}` : ""}`, txHash: hash });
  } catch (e) {
    log({ id, attack, layer: "QoreChain EVM window", defended: true, result: `refused: ${short(e)}` });
  }
}

const before = await snapshot();
console.log(JSON.stringify({ step: "before", drill: { qor1: owner.cosmos, evm: owner.evm }, attacker: loot, ...show(before) }));
if (before.window.live) throw new Error("DRILL has a live EVM window: wait for it to expire so the no-window attacks are meaningful");

// ---- 1. QoreChain account layer: the stolen ECDSA key alone
await cosmosAttempt("A1", "Send all QOR to the attacker (classical signature only)",
  [{ typeUrl: "/cosmos.bank.v1beta1.MsgSend", value: { fromAddress: owner.cosmos, toAddress: attackerOwn.cosmos, amount: [{ denom: "uqor", amount: (before.uqor - 200_000n).toString() }] } }], "classical");
await cosmosAttempt("A2", "Send all QOR, hybrid-signed with the attacker's own ML-DSA key",
  [{ typeUrl: "/cosmos.bank.v1beta1.MsgSend", value: { fromAddress: owner.cosmos, toAddress: attackerOwn.cosmos, amount: [{ denom: "uqor", amount: (before.uqor - 200_000n).toString() }] } }], "hybrid");
{
  const pop = signProofOfPossession({ chainId: NET.cosmosChainId, account: owner.cosmos, algorithmId: 1, keypair: attackerOwn.dsa });
  const m = buildRegisterPqcKeyMsg(owner.cosmos, { pqcKeypair: attackerOwn.dsa, ecdsaPubkey: Buffer.from(owner.evmPublicKey.slice(2), "hex"), proofOfPossession: pop });
  await cosmosAttempt("A3", "Take over the account: register the attacker's ML-DSA key (classical signature)", [m], "classical");
}
await cosmosAttempt("A4", "Replace the ML-KEM key so new sealed documents go to the attacker",
  [msg.pqc.registerKemKey({ sender: owner.cosmos, algorithmId: 2, publicKey: attackerOwn.seal.mlkemPublicKey })], "classical");
await cosmosAttempt("A5", "Open an unscoped EVM window for itself (classical signature)",
  [openEvmWindowMsg({ sender: owner.cosmos, blocks: 600, maxTxs: 10, maxValue: "5000000" })], "classical");
await cosmosAttempt("A6", "Open an unscoped EVM window, hybrid-signed with the attacker's ML-DSA key",
  [openEvmWindowMsg({ sender: owner.cosmos, blocks: 600, maxTxs: 10, maxValue: "5000000" })], "hybrid");

// ---- 2. EVM lane with no window open
await evmAttempt("E1", "Send QOR to the attacker on the EVM lane", { to: loot, value: 1_000_000_000_000_000_000n }, 21_000n);
await evmAttempt("E2", "Transfer all test hUSD to the attacker", { to: hUSD, data: encodeFunctionData({ abi: erc20, functionName: "transfer", args: [loot, before.hUSD] }) });
await evmAttempt("E3", "Approve the attacker to spend all hUSD later", { to: hUSD, data: encodeFunctionData({ abi: erc20, functionName: "approve", args: [loot, 2n ** 255n] }) });

// ---- 3. HARBR app layer: intents need DRILL's ML-DSA signature, checked on chain against its registered key
{
  const ctx: D.Ctx = { keys: async (r) => (r === D.ME ? stolen : keysOf(r as never)), relayer: process.env.RELAYER_URL ?? "https://56.125.248.192.sslip.io/relayer", vault: "", run: "QDAY", submit: "relayer" };
  const now = (await publicClient.getBlock()).timestamp;
  const tx = await D.relay(ctx, "BindKey", {
    party: owner.evm, kemKeyHash: kemKeyHash(attackerOwn.seal.mlkemPublicKey), dsaPubkeyHash: dsaPubkeyHash(attackerOwn.dsa.publicKey),
    validUntil: (now + 30n * 86_400n).toString(), nonce: (await D.nonceOf("KeyBinding", owner.evm)).toString(), deadline: (now + 3600n).toString(),
  }, { signer: D.ME, submitOnRevert: true });
  const defended = tx.status !== "success";
  log({ id: "H1", attack: "Rebind DRILL's encryption key in KeyBinding to the attacker's (intent signed with the attacker's ML-DSA key)", layer: "HARBR contract (PQAuth / ML-DSA-87)", defended,
    result: defended ? `reverted on chain: ${tx.decodedError ?? tx.error ?? tx.status}` : "ACCEPTED", txHash: tx.txHash });
}

{
  // H2 (v5): move DRILL's hUSD with a TokenTransfer intent signed by the attacker's own ML-DSA key
  const ctx: D.Ctx = { keys: async (r) => (r === D.ME ? stolen : keysOf(r as never)), relayer: process.env.RELAYER_URL ?? "https://56.125.248.192.sslip.io/relayer", vault: "", run: "QDAY", submit: "relayer" };
  const now = (await publicClient.getBlock()).timestamp;
  const tx = await D.relay(ctx, "TokenTransfer", {
    from: owner.evm, to: loot, value: before.hUSD.toString(), nonce: (await D.nonceOf("HarbrTestUSD", owner.evm)).toString(), deadline: (now + 3600n).toString(),
  }, { signer: D.ME, submitOnRevert: true });
  const defended = tx.status !== "success";
  log({ id: "H2", attack: "Move all hUSD with an ML-DSA token transfer (transferPQ) signed with the attacker's ML-DSA key", layer: "HARBR contract (hUSD PQAuth / ML-DSA-87)", defended,
    result: defended ? `reverted on chain: ${tx.decodedError ?? tx.error ?? tx.status}` : "ACCEPTED", txHash: tx.txHash });
}

// ---- 4. Window race: the owner opens a legitimate, scoped window; the attacker tries to use a slot first
{
  const w = await openWindow(owner, { blocks: 40, maxTxs: 1, maxValueUqor: 400_000, allowedTargets: [hUSD] });
  console.log(JSON.stringify({ step: "owner opens a scoped window (hybrid ML-DSA)", ...w }));
  await evmAttempt("W1", "Race the owner's open window: transfer all hUSD inside it", { to: hUSD, data: encodeFunctionData({ abi: erc20, functionName: "transfer", args: [loot, before.hUSD] }) });
  const last = rows.at(-1)!;
  last.layer = last.defended ? "HARBR hUSD contract (PQLock), inside the owner's open window" : "QoreChain EVM window (owner's open window)";
}

await sleep(3000);
const after = await snapshot();
console.log(JSON.stringify({ step: "after", ...show(after) }));
const out = {
  drill: { qor1: owner.cosmos, evm: owner.evm }, attacker: loot, network: `${NET.cosmosChainId} / ${NET.chainId}`, at: new Date().toISOString(),
  before: show(before), after: show(after), attacks: rows,
  summary: { attempts: rows.length, defended: rows.filter((r) => r.defended).length, hUSDLost: ((Number(before.hUSD - after.hUSD)) / 1e6).toFixed(2) },
};
writeFileSync(resolve(ROOT, "docs/qday-drill.json"), JSON.stringify(out, (_k, v) => (typeof v === "bigint" ? v.toString() : v), 2));
console.log(JSON.stringify(out.summary));
