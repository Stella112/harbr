"use client";
// Demo run state, persisted in localStorage so a recording can resume after a reload. Holds only public data:
// ids, hashes, tx results and document metadata (QoreSeal hides payloads, not who-sent-to-whom). Never plaintext.
import { useEffect, useState, useCallback } from "react";
import type { DocMeta, TxResult, OfferTerms } from "@harbr/demo";
import { newRunId } from "@harbr/demo";
import type { Hex } from "viem";

export interface StepResult {
  label: string;
  role: string;
  at: string;
  ok: boolean;
  expectedRevert?: boolean;
  tx?: TxResult;
  txs?: { txHash: Hex; status: string; decodedError?: string; route?: "relayer" | "direct" }[];
  note?: string;
}

export interface RunState {
  run: string;
  invoice?: DocMeta;
  obligationId?: string;
  bl?: DocMeta;
  offers: { A?: { doc: DocMeta; offerId?: string; termsHash: Hex }; B?: { doc: DocMeta; offerId?: string; termsHash: Hex } };
  openedOffers?: { A?: OfferTerms; B?: OfferTerms };
  forged?: { doc: DocMeta; obligationId: string };
  // v2 (change orders 8, 9)
  summary?: DocMeta;
  totals?: DocMeta;
  fullPack?: DocMeta;
  auditPack?: DocMeta;
  auditRequestId?: string;
  historyPack?: DocMeta;
  naive?: { invoiceNumber: string; ids: string[] };
  v2: Record<string, any>;
  waterfall?: { toFinancier: string; toExporter: string };
  steps: Record<string, StepResult[]>;
}

const KEY = "harbr-run-v2";
const fresh = (): RunState => ({ run: newRunId(), offers: {}, steps: {}, v2: {} });
const replacer = (_: string, v: unknown) => (typeof v === "bigint" ? v.toString() : v);

export function useRun() {
  const [state, setState] = useState<RunState | null>(null);
  useEffect(() => {
    try {
      const s = localStorage.getItem(KEY);
      setState(s ? { v2: {}, ...JSON.parse(s) } : fresh());
    } catch {
      setState(fresh());
    }
  }, []);
  const update = useCallback((f: (s: RunState) => RunState) => {
    setState((prev) => {
      const next = f(prev ?? fresh());
      try {
        localStorage.setItem(KEY, JSON.stringify(next, replacer));
      } catch {
        /* private mode: state still works in memory */
      }
      return next;
    });
  }, []);
  const reset = useCallback(() => update(() => fresh()), [update]);
  return { state, update, reset };
}

export function addStep(s: RunState, step: string, r: StepResult): RunState {
  return { ...s, steps: { ...s.steps, [step]: [...(s.steps[step] ?? []), JSON.parse(JSON.stringify(r, replacer))] } };
}
