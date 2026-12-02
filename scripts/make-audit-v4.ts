// Builds docs/audit/HARBR-v4-audit.sol (the paste for the Contract Auditor's third run) from the v3 bundle: the four
// contracts changed in v4 (CreditHistory, ObligationRegistry, HarbrPoolVault, PoolCommittee) are replaced by their
// current sources, and the header lists the v4 addresses. Everything else is byte-identical to the v3 bundle.
//   npx tsx make-audit-v4.ts
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { execSync } from "node:child_process";
import { ROOT } from "./lib/env.ts";

const v3 = readFileSync(resolve(ROOT, "docs/audit/HARBR-v3-audit.sol"), "utf8").replace(/\r\n/g, "\n");
const d = JSON.parse(readFileSync(resolve(ROOT, "deployments/diana.json"), "utf8"));
const MARK = "// ---------------------------------------------------------------- ";
const body = (file: string) =>
  readFileSync(resolve(ROOT, "contracts", file), "utf8").replace(/\r\n/g, "\n").split("\n")
    .filter((l) => !l.startsWith("// SPDX") && !l.startsWith("pragma ") && !l.startsWith("import "))
    .join("\n").replace(/^\n+/, "");

let out = v3;
for (const f of ["src/CreditHistory.sol", "src/ObligationRegistry.sol", "src/HarbrPoolVault.sol", "src/PoolCommittee.sol"]) {
  const start = out.indexOf(MARK + f);
  if (start < 0) throw new Error(`section ${f} not found`);
  const next = out.indexOf("\n// ", out.indexOf("\n", start) + 1);
  // the section ends at the next section marker or [omitted] line
  const ends = [out.indexOf("\n" + MARK, start + 1), out.indexOf("\n// [omitted", start + 1)].filter((i) => i > 0);
  const end = Math.min(...ends);
  void next;
  out = out.slice(0, start) + `${MARK}${f}\n${body(f)}\n` + out.slice(end);
}

const headerEnd = out.indexOf("pragma solidity");
const commit = execSync("git rev-parse HEAD", { cwd: ROOT }).toString().trim();
const names = ["HarbrTestUSD", "KeyBinding", "PqHolderEligibility", "NaiveInvoiceRegistry", "CreditHistory", "ObligationRegistry", "OfferBook", "PoolCommittee", "HarbrPoolVault", "CollateralController", "BuyerProgram", "Lockbox", "DisclosureLog"];
const header = `// SPDX-License-Identifier: MIT
// =====================================================================================================================
// HARBR v4 — quantum-safe trade finance on QoreChain Diana testnet (chain 9800). STAGE 3 AUDIT SOURCE (v4).
// Commit ${commit}. Solidity 0.8.28, optimizer 200, via_ir, EVM cancun.
// Deployed on Diana (${d.deployedAt}):
${names.map((n) => `//   ${n.padEnd(22)} ${d.contracts[n].address}`).join("\n")}
// Design notes for the reviewer:
//  - Authorisation is ML-DSA-87 (FIPS 204), NOT msg.sender: signed intents are relayed; PQAuth reads the signer's key
//    from the pqcKeyStatus precompile (0x0A02; registered, algorithm 1, possessionProven) and verifies with pqcVerify
//    (0x0A01). An inactive precompile (empty return) fails closed. Nonces sequential per signer; deadlines checked.
//  - Token holders act directly (fund, pay, deposit, redeem): msg.sender is the token owner by necessity.
//  - No admin after deploy: each wire() is deployer-only and one-time. Nothing is upgradeable.
//  - HarbrTestUSD is a SIMULATED test token (testnet only). NaiveInvoiceRegistry is a DELIBERATELY INSECURE weak
//    control used only for a side-by-side demo; it holds no funds.
//  - Stages 1 and 2 (2026-12-01) and their regression tests: docs/AUDIT.md. v3 added credit notes, two-party dispute
//    resolution, carrier delivery, 60/40 syndication, PoolCommittee and the ERC-3643 MultisigAgent (appended).
//  - v4 (2026-12-02) changes four contracts: ObligationRegistry (invoiceKey + IRN uniqueness, checkDuplicate view),
//    CreditHistory (Tier 1 needs allowed buyers and 2 distinct counterparties), HarbrPoolVault (approved carriers,
//    first-loss reserve, writeOff), PoolCommittee (setCarriers). Tests: contracts/test/V4Fixes.t.sol.
//  - OpenZeppelin Contracts v5.5.0 (commit fcbae5394ae8ad52d8e580a3477db99814b9d565) is used unchanged; library files
//    other than ERC4626 are omitted below for size and marked. The Asset Kit vault (Apache-2.0) is vendored unchanged.
// =====================================================================================================================
`;
out = header + out.slice(headerEnd);
writeFileSync(resolve(ROOT, "docs/audit/HARBR-v4-audit.sol"), out);
console.log(`docs/audit/HARBR-v4-audit.sol: ${out.length} bytes`);
