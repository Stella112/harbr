// Generates fixtures/cocoa/bill-of-lading.pdf: a minimal, valid one-page PDF (no PDF library), clearly marked
// SIMULATED / FICTIONAL. The carrier seals this file in the demo; it never leaves the browser in plaintext.
import { writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { ROOT } from "./lib/env.ts";

const lines = [
  ["F2", 18, "BILL OF LADING  (SIMULATED - FICTIONAL DEMO DOCUMENT)"],
  ["F1", 11, "B/L No: HRB-BL-2026-{RUN}            Date of issue: 2026-11-30"],
  ["F1", 11, "Carrier: Gulf of Guinea Demo Lines (fictional)"],
  ["F1", 11, "Shipper: Ashanti Golden Cocoa Exporters Ltd (fictional), Tema, Ghana"],
  ["F1", 11, "Consignee: To order of Rotterdam Fine Chocolate BV (fictional)"],
  ["F1", 11, "Vessel: MV Demo Harmattan (fictional)    Voyage: DH-2611"],
  ["F1", 11, "Port of loading: Tema, GH      Port of discharge: Rotterdam, NL"],
  ["F1", 11, "Goods: Cocoa beans, main crop, grade 1 - 25 metric tonnes in 400 jute bags"],
  ["F1", 11, "Container: DEMU 123456-7 (fictional)    Seal: HRB-0001"],
  ["F1", 11, "Shipped on board in apparent good order and condition."],
  ["F1", 9, "This document is a fictional fixture for the HARBR testnet demo. Not a real eBL; no legal effect."],
] as const;

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
let y = 780;
const content = ["BT"]
  .concat(lines.flatMap(([f, size, text]) => { const out = [`/${f} ${size} Tf`, `1 0 0 1 50 ${y} Tm`, `(${esc(text)}) Tj`]; y -= size === 18 ? 34 : 22; return out; }))
  .concat(["ET", "0.8 0 0 RG 2 w 40 40 515 760 re S"])
  .join("\n");

const objs = [
  "<< /Type /Catalog /Pages 2 0 R >>",
  "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
  "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>",
  `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`,
  "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>",
];
let pdf = "%PDF-1.4\n";
const offsets: number[] = [];
objs.forEach((o, i) => {
  offsets.push(Buffer.byteLength(pdf));
  pdf += `${i + 1} 0 obj\n${o}\nendobj\n`;
});
const xref = Buffer.byteLength(pdf);
pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
mkdirSync(resolve(ROOT, "fixtures/cocoa"), { recursive: true });
writeFileSync(resolve(ROOT, "fixtures/cocoa/bill-of-lading.pdf"), pdf, "latin1");
console.log(`wrote fixtures/cocoa/bill-of-lading.pdf (${Buffer.byteLength(pdf)} bytes)`);
