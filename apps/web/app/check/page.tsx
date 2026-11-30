"use client";
// P5 step 1: browser-compatibility check for the @harbr/* stack inside a Next.js client bundle.
import { useEffect, useState } from "react";
import { generateSealKeys, recipientOf } from "@qorechain/qoreseal";
import { sealDoc, openDoc } from "@harbr/seal";
import { signIntent, windowStatus, publicClient, ADDRESSES, KeyBindingAbi } from "@harbr/chain";
import { kemKeyHash } from "@harbr/pq";
import { keysOf } from "../../lib/keys";

export default function Check() {
  const [out, setOut] = useState<Record<string, string>>({ status: "running" });
  useEffect(() => {
    (async () => {
      const r: Record<string, string> = {};
      const step = async (name: string, f: () => Promise<string>) => {
        const t = performance.now();
        try {
          r[name] = `${await f()} (${(performance.now() - t).toFixed(0)} ms)`;
        } catch (e) {
          r[name] = `ERROR ${(e as Error).message}`;
        }
        setOut({ ...r, status: "running" });
      };
      await step("roleKeys(EXPORTER)", async () => (await keysOf("EXPORTER")).evm);
      await step("signIntent(Draw)", async () => {
        const k = await keysOf("EXPORTER");
        const { sig } = signIntent("Draw", { exporter: k.evm, amount: "1", to: k.evm, nonce: "0", deadline: "1" }, k.dsa.secretKey);
        return `${(sig.length - 2) / 2} bytes`;
      });
      await step("windowStatus (REST, CORS)", async () => `live=${(await windowStatus((await keysOf("EXPORTER")).cosmos)).live}`);
      await step("KeyBinding.isBound (EVM RPC, CORS)", async () => {
        const k = await keysOf("EXPORTER");
        const b = await publicClient.readContract({ address: ADDRESSES.KeyBinding, abi: KeyBindingAbi, functionName: "isBound", args: [k.evm, kemKeyHash(k.seal.mlkemPublicKey)] });
        return String(b);
      });
      await step("sealDoc + openDoc", async () => {
        const k = await keysOf("EXPORTER");
        const reader = generateSealKeys(), outsider = generateSealKeys();
        const d = await sealDoc({ plaintext: new TextEncoder().encode("check"), purpose: "harbr/check", sender: { evm: k.evm, dsa: k.dsa }, recipients: [{ keys: recipientOf(reader) }] });
        const ok = new TextDecoder().decode((await openDoc(d.container, reader)).plaintext);
        let o = "opened?!";
        try { await openDoc(d.container, outsider); } catch (e) { o = (e as { qoresealCode?: string }).qoresealCode ?? String(e); }
        return `${d.mode}, ${d.containerBytes} B, reader=${ok}, outsider=${o}`;
      });
      setOut({ ...r, status: "done" });
    })();
  }, []);
  return (
    <main style={{ fontFamily: "monospace", padding: 24 }}>
      <h1>HARBR · browser check</h1>
      <pre id="result">{JSON.stringify(out, null, 2)}</pre>
    </main>
  );
}
