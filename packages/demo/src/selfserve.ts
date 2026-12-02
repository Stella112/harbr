// "Try with your wallet (test)": a visitor's OWN HARBR identity, beside the demo-role mode (which stays unchanged).
//
// Why a derived identity rather than the wallet's own key: HARBR authorises every action with ML-DSA-87 (checked on chain
// by pqcVerify), and on QoreChain every EVM sender also needs a registered PQC key and an open window (OPEN_QUESTIONS
// Q4, sdk README "EVM authorisation window"). A browser EVM wallet (EIP-1193, e.g. MetaMask) signs secp256k1 only. So
// the wallet signs ONE fixed message, and its signature seeds a BIP-39 mnemonic from which this browser derives the
// visitor's unified account (secp256k1 + ML-DSA-87) and ML-KEM-1024 key, exactly as the demo roles are derived. Same
// wallet → same identity; nothing is stored server-side. LABELLED TEST: the root of this identity is a classical
// signature, so it is a convenience for trying HARBR, not a quantum-safe key ceremony. Without a wallet, a random
// identity is generated and kept in this browser.
//
// Everything below runs in the browser: keys never leave it; plaintext never leaves it.
import { entropyToMnemonic } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english";
import { generateMnemonic, buildRegisterPqcKeyMsg, signProofOfPossession, msg } from "@qorechain/sdk";
import { fetchKemKey } from "@qorechain/qoreseal/network";
import { roleKeys, kemKeyHash, dsaPubkeyHash, type RoleKeys } from "@harbr/pq";
import { cosmosSend, publicClient, ADDRESSES, ABIS, NET } from "@harbr/chain";
import { bytesToHex, hexToBytes, sha256, type Hex } from "viem";
import {
  relay, ev, sealAndUpload, registerFields, carrierSealsBlAndConfirms, confirmByBuyer, limitOf, nonceOf, deadline,
  invoiceText, USD, DEMO, type Ctx, type TxResult, type DocMeta, type Role,
} from "./flows.js";
import type { InvoiceIdentity } from "@harbr/pq";
import { offerAndAccept } from "./flows2.js";

/** Pseudo-role for the visitor's own identity. ctx.keys("ME") must return it. */
export const ME = "ME" as Role;

/** The one message the wallet signs. Fixed, so the same wallet always derives the same identity. */
export const WALLET_MESSAGE =
  "HARBR test identity v1\n\nSign to derive your HARBR test keys (ML-DSA-87 + ML-KEM-1024) in this browser.\n" +
  "Network: QoreChain Diana testnet (chain 9800). This signature never leaves your browser and moves no funds.";

/** Wallet signature → 32 bytes of entropy (SHA-256) → 24-word BIP-39 mnemonic → HARBR unified account + seal keys. */
export async function identityFromWalletSignature(signature: Hex): Promise<{ mnemonic: string; keys: RoleKeys }> {
  const mnemonic = entropyToMnemonic(sha256(hexToBytes(signature), "bytes"), wordlist);
  return { mnemonic, keys: await roleKeys(mnemonic) };
}
export async function randomIdentity(): Promise<{ mnemonic: string; keys: RoleKeys }> {
  const mnemonic = generateMnemonic(256);
  return { mnemonic, keys: await roleKeys(mnemonic) };
}
export async function identityFromMnemonic(mnemonic: string) {
  return { mnemonic, keys: await roleKeys(mnemonic) };
}

/** Spendable QOR (uqor) on the visitor's qor1 address. */
export async function qorBalanceUqor(cosmos: string): Promise<bigint> {
  const j = await (await fetch(`${NET.rest}/cosmos/bank/v1beta1/balances/${cosmos}`)).json();
  return BigInt((j.balances ?? []).find((b: any) => b.denom === "uqor")?.amount ?? "0");
}
/** Fees for the two key registrations, with margin (measured 2 Dec: 0.32 QOR for both). */
export const MIN_UQOR = 500_000n;

export interface SelfStatus { pqc: boolean; kem: boolean; bound: boolean; boundState: number }
export async function selfStatus(k: RoleKeys): Promise<SelfStatus> {
  const [pqcJ, kem, state, bound] = await Promise.all([
    fetch(`${NET.rest}/qorechain/pqc/v1/account/${k.cosmos}`).then((r) => r.json()).catch(() => ({})),
    fetchKemKey({ rest: NET.rest, address: k.cosmos }).catch(() => ({ registered: false }) as { registered: false }),
    publicClient.readContract({ address: ADDRESSES.KeyBinding, abi: ABIS.KeyBinding, functionName: "stateOf", args: [k.evm] } as never) as Promise<number>,
    publicClient.readContract({ address: ADDRESSES.KeyBinding, abi: ABIS.KeyBinding, functionName: "isBound", args: [k.evm, kemKeyHash(k.seal.mlkemPublicKey)] } as never) as Promise<boolean>,
  ]);
  const pqc = !!pqcJ?.found;
  const kemOk = kem.registered && "publicKey" in kem && bytesToHex(kem.publicKey!) === bytesToHex(k.seal.mlkemPublicKey);
  return { pqc, kem: !!kemOk, bound, boundState: Number(state) };
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Register the visitor's ML-DSA-87 key (classical bootstrap + proof of possession) and ML-KEM-1024 key on chain.
 *  Hybrid-signed Cosmos txs from the visitor's own account (it pays the fees). Idempotent. Same messages as
 *  scripts/lib/cosmos.ts ensureKeys (sources: @qorechain/sdk 0.14.0 README; spike S4). */
export async function registerSelfKeys(k: RoleKeys) {
  const out: { pqcTx?: string; kemTx?: string } = {};
  let s = await selfStatus(k);
  if (!s.pqc) {
    const pop = signProofOfPossession({ chainId: NET.cosmosChainId, account: k.cosmos, algorithmId: 1, keypair: k.dsa });
    const m = buildRegisterPqcKeyMsg(k.cosmos, { pqcKeypair: k.dsa, ecdsaPubkey: hexToBytes(k.evmPublicKey), proofOfPossession: pop });
    out.pqcTx = (await cosmosSend(k, [m], { classical: true, gas: 800_000, memo: "harbr test identity: register ML-DSA-87" })).txHash;
    await pause(3000);
  }
  s = await selfStatus(k);
  if (!s.kem) {
    const m = msg.pqc.registerKemKey({ sender: k.cosmos, algorithmId: 2, publicKey: k.seal.mlkemPublicKey });
    out.kemTx = (await cosmosSend(k, [m], { gas: 800_000, memo: "harbr test identity: register ML-KEM-1024" })).txHash;
    await pause(3000);
  }
  return out;
}

/** Bind the ML-KEM key to the ML-DSA identity in KeyBinding (BindKey intent signed here, relayed). 30-day expiry. */
export async function bindSelf(ctx: Ctx): Promise<TxResult> {
  const k = await ctx.keys(ME);
  const now = (await publicClient.getBlock()).timestamp;
  return relay(ctx, "BindKey", {
    party: k.evm, kemKeyHash: kemKeyHash(k.seal.mlkemPublicKey), dsaPubkeyHash: dsaPubkeyHash(k.dsa.publicKey),
    validUntil: (now + 30n * 86_400n).toString(), nonce: (await nonceOf("KeyBinding", k.evm)).toString(), deadline: (await deadline()).toString(),
  }, { signer: ME });
}

/** The visitor's own $100,000 invoice to the (fictional, demo-key) buyer. Seller = the visitor's qor1 address. */
export async function ownInvoice(ctx: Ctx) {
  const k = await ctx.keys(ME);
  const base = JSON.parse(invoiceText(ctx.run));
  const inv = {
    ...base,
    invoiceNumber: `TRY-${k.evm.slice(2, 8).toUpperCase()}-${ctx.run}`,
    seller: { ...base.seller, name: "You (HARBR test identity)", id: k.cosmos },
    note: "TEST: issued by a visitor's own HARBR test identity. Fictional goods, buyer and carrier.",
  };
  const identity: InvoiceIdentity = { sellerId: inv.seller.id, buyerId: inv.buyer.id, invoiceNumber: inv.invoiceNumber, amount: inv.total, currency: inv.currency, issueDate: inv.issueDate };
  return { inv, identity, amount: 100_000n * USD };
}

/** Seal your invoice to the buyer (in this browser) and register it under YOUR ML-DSA key. */
export async function registerOwnInvoice(ctx: Ctx): Promise<{ doc: DocMeta; tx: TxResult; obligationId?: string; identity: InvoiceIdentity }> {
  const { inv, identity, amount } = await ownInvoice(ctx);
  const doc = await sealAndUpload(ctx, { sender: ME, recipients: ["BUYER"], purpose: "harbr/invoice", plaintext: new TextEncoder().encode(JSON.stringify(inv)) });
  const tx = await relay(ctx, "RegisterObligation", await registerFields(ctx, ME, identity, amount, doc.id), { signer: ME });
  return { doc, tx, obligationId: ev(tx, "ObligationRegistered", "id"), identity };
}

/** The demo carrier seals the bill of lading (to you, the buyer and Financier A) and confirms shipment. */
export const carrierShips = (ctx: Ctx, obligationId: string) => carrierSealsBlAndConfirms(ctx, obligationId, ME);
/** Demo Financier A seals an offer (80% advance, 2% fee, up to $80,000) to YOU; you open it in this browser and
 *  accept it with your ML-DSA key. Only financed obligations count toward a limit. */
export const financierOffers = (ctx: Ctx, obligationId: string) => offerAndAccept(ctx, "FIN_A", ME, obligationId, DEMO.offerA);
/** The demo buyer accepts (goods received). */
export const buyerAccepts = (ctx: Ctx, obligationId: string) => confirmByBuyer(ctx, obligationId);

/** Try to register the SAME invoice again (new nonce, same fingerprint): mined on chain as DuplicateFingerprint. */
export async function registerAgain(ctx: Ctx, identity: InvoiceIdentity, docHash: Hex) {
  return relay(ctx, "RegisterObligation", await registerFields(ctx, ME, identity, 100_000n * USD, docHash), { signer: ME, submitOnRevert: true });
}

export const myLimit = async (ctx: Ctx) => limitOf((await ctx.keys(ME)).evm);

/** Obligation ids registered by an exporter (oldest first). */
export async function obligationsOf(exporter: Hex): Promise<bigint[]> {
  return (await publicClient.readContract({ address: ADDRESSES.ObligationRegistry, abi: ABIS.ObligationRegistry, functionName: "obligationsOf", args: [exporter] } as never)) as bigint[];
}
