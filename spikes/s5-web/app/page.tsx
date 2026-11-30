"use client";
// S5 browser half: everything below runs in the browser. Keys are generated in-page (throwaway, no secrets).
import { useEffect, useState } from "react";
import { generateSealKeys, seal, open, recipientOf, isQoreSealError } from "@qorechain/qoreseal";

export default function Page() {
  const [out, setOut] = useState<Record<string, string>>({ status: "running" });
  useEffect(() => {
    const t0 = performance.now();
    const a = generateSealKeys(), b = generateSealKeys(), outsider = generateSealKeys();
    const chainId = "qorechain-diana", purpose = "harbr-invoice";
    const pt = new TextEncoder().encode("fictional cocoa invoice INV-001 $100,000");
    const env = seal({ chainId, purpose, recipients: [recipientOf(a), recipientOf(b)], plaintext: pt });
    const tryOpen = (k: ReturnType<typeof generateSealKeys>) => {
      try { return new TextDecoder().decode(open({ chainId, purpose, envelope: env, keys: k })) === new TextDecoder().decode(pt) ? "OK" : "WRONG"; }
      catch (e) { return isQoreSealError(e) ? `ERR ${e.code}` : `ERR ${String(e)}`; }
    };
    setOut({ status: "done", envelopeBytes: String(env.length), recipientA: tryOpen(a), recipientB: tryOpen(b),
      outsider: tryOpen(outsider), ms: (performance.now() - t0).toFixed(0), userAgent: navigator.userAgent });
  }, []);
  return (<main><h1>HARBR · S5 QoreSeal in the browser</h1><pre id="result">{JSON.stringify(out, null, 2)}</pre></main>);
}
