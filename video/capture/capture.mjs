// Captures real footage for the demo video from the live site (harbr-trade-finance.vercel.app) and the QoreChain
// explorer. Everything recorded here is a real testnet action; nothing is mocked.
//   node capture/capture.mjs lab        record the Live test lab playing all 13 steps, save its tx hashes
//   node capture/capture.mjs explorer   screenshot each saved tx (plus the Q-Day drill's) on the explorer, testnet
//   node capture/capture.mjs pages      record the evidence + verify interactions, screenshot the other pages
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";

const EXE = "C:/Users/Admin/AppData/Local/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-win64/chrome-headless-shell.exe";
const SITE = "https://harbr-trade-finance.vercel.app";
const EXPLORER = "https://dashboard.qorechain.io/explorer/tx/";
const OUT = path.resolve("public/cap");
const VIEW = { width: 1920, height: 1080 };
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: EXE });
async function ctx(video) {
  const c = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 1, colorScheme: "dark", ...(video ? { recordVideo: { dir: OUT, size: VIEW } } : {}) });
  await c.addInitScript(() => { try { localStorage.setItem("harbr-theme", "dark"); } catch {} });
  return c;
}
async function saveVideo(page, name) {
  const v = page.video();
  await page.context().close();
  if (v) fs.renameSync(await v.path(), path.join(OUT, name));
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function lab() {
  const c = await ctx(true);
  const p = await c.newPage();
  await p.goto(`${SITE}/lab`, { waitUntil: "networkidle" });
  await wait(2500);
  await p.getByRole("button", { name: "Seal and register the invoice" }).click();
  await p.getByRole("button", { name: /play all remaining steps/ }).waitFor({ timeout: 120000 });
  await wait(1500);
  await p.getByRole("button", { name: /play all remaining steps/ }).click();
  await p.getByText("The story is complete", { exact: false }).waitFor({ timeout: 600000 });
  await wait(2500);
  await p.screenshot({ path: path.join(OUT, "lab-done.png") });
  // the log: label, status, explorer link for each step
  const rows = await p.$$eval("a[href*='/explorer/tx/']", (as) => as.map((a) => {
    const row = a.closest("li, tr, div");
    return { hash: a.getAttribute("href").split("/tx/")[1], text: (row?.innerText ?? "").replace(/\s+/g, " ").slice(0, 160) };
  }));
  fs.writeFileSync(path.join(OUT, "lab-txs.json"), JSON.stringify(rows, null, 1));
  await saveVideo(p, "lab.webm");
  console.log(rows.length, "tx links saved");
}

async function explorerShot(hash, name) {
  const c = await ctx(false);
  const p = await c.newPage();
  await p.goto(EXPLORER + hash, { waitUntil: "networkidle", timeout: 90000 });
  await p.getByText("Testnet", { exact: true }).first().click();
  await p.getByText("Transaction Overview", { exact: false }).waitFor({ timeout: 60000 }).catch(() => {});
  await wait(3000);
  for (let i = 0; i < 5; i++) { // the cookie banner appears late; decline it (privacy-preserving choice)
    const d = p.getByRole("button", { name: "Decline" });
    if (await d.isVisible().catch(() => false)) { await d.click(); break; }
    await wait(800);
  }
  await wait(800);
  await p.screenshot({ path: path.join(OUT, name) });
  console.log(name, (await p.innerText("main").catch(() => "")).includes("FAILED") ? "FAILED" : "ok");
  await c.close();
}

async function explorer() {
  const rows = JSON.parse(fs.readFileSync(path.join(OUT, "lab-txs.json"), "utf8"));
  const pick = (re) => rows.find((r) => re.test(r.text))?.hash;
  const want = {
    "ex-register.png": pick(/Seal and register/i),
    "ex-duplicate.png": pick(/same invoice again/i),
    "ex-overlimit.png": pick(/borrow \$60,000/i),
    "ex-forged.png": pick(/fake the buyer/i),
    "ex-pay.png": pick(/Pay the \$100,000/i),
    draw30: pick(/Borrow \$30,000/i),
    draw50: pick(/remaining \$50,000/i),
    "ex-qday-w1.png": JSON.parse(fs.readFileSync("../docs/qday-drill.json", "utf8")).attacks.find((a) => a.id === "W1").txHash,
  };
  fs.writeFileSync(path.join(OUT, "explorer-txs.json"), JSON.stringify(want, null, 1));
  for (const [name, hash] of Object.entries(want)) if (!hash) console.log("missing", name); else if (name.endsWith(".png")) await explorerShot(hash, name);
}

async function pages() {
  // evidence: a visitor's browser fails to open a sealed pack
  {
    const c = await ctx(true); const p = await c.newPage();
    await p.goto(`${SITE}/evidence`, { waitUntil: "networkidle" }); await wait(2000);
    await p.getByRole("button", { name: /Try to open it in this browser/ }).click();
    await p.locator(".denied").waitFor({ timeout: 60000 }); await wait(3500);
    await p.screenshot({ path: path.join(OUT, "evidence-denied.png") });
    await saveVideo(p, "evidence.webm");
  }
  // trade assets: verify one obligation in the browser, then with one byte changed
  {
    const c = await ctx(true); const p = await c.newPage();
    await p.goto(`${SITE}/assets`, { waitUntil: "networkidle" }); await wait(4000);
    await p.locator("tbody tr").first().click(); await wait(1500);
    await p.getByRole("button", { name: /Verify in this browser/ }).first().click();
    await p.locator(".check-row").first().waitFor({ timeout: 90000 }); await wait(6000);
    await p.screenshot({ path: path.join(OUT, "assets-verified.png") });
    await p.getByRole("button", { name: /one byte changed/ }).first().click(); await wait(8000);
    await p.screenshot({ path: path.join(OUT, "assets-tampered.png") });
    await saveVideo(p, "assets.webm");
  }
  for (const [route, name, settle] of [["/", "landing.png", 3000], ["/dashboard", "overview.png", 9000], ["/judges", "judges.png", 2500],
    ["/profile", "profile.png", 8000], ["/program", "program.png", 9000], ["/pool", "pool.png", 8000], ["/collateral", "collateral.png", 9000]]) {
    const c = await ctx(false); const p = await c.newPage();
    await p.goto(SITE + route, { waitUntil: "networkidle" }); await wait(settle);
    await p.screenshot({ path: path.join(OUT, name) });
    await c.close(); console.log(name);
  }
}

const job = process.argv[2];
try {
  if (job === "lab") await lab();
  else if (job === "explorer") await explorer();
  else if (job === "pages") await pages();
  else console.log("usage: lab | explorer | pages");
} finally { await browser.close(); }
