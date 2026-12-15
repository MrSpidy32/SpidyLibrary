import { chromium } from "playwright";
const base = "https://megahelper.liquidx.eu.org";
const link = "https://mega.nz/folder/3owhWAII#T4PiUatYC4I2-oGNx17pBw";
const browser = await chromium.launch({ channel: "chromium", headless: false, args: ["--disable-blink-features=AutomationControlled", "--no-sandbox"] });
const context = await browser.newContext({ userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/160.0.0.0 Safari/537.36", viewport: { width: 1366, height: 900 } });
await context.addInitScript(() => Object.defineProperty(navigator, "webdriver", { get: () => undefined }));
const page = await context.newPage();
await page.goto(base + "/", { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(2000);
const res = await page.evaluate(async (link) => {
  try {
    const m = await import("/lib/resolve.js");
    const parsed = m.parseMegaLink(link);
    if (!parsed) return { error: "parse failed" };
    const model = await m.resolveLink(parsed);
    const files = model.files.map((f) => ({ handle: f.handle, name: f.name, path: f.path, size: f.size }));
    return { ok: true, name: model.name, kind: model.kind, fileCount: model.files.length, totalSize: model.files.reduce((a, f) => a + (f.size || 0), 0), files };
  } catch (e) { return { error: String(e) }; }
}, link);
console.log(JSON.stringify(res, null, 2));
const mint = await page.evaluate(async ({ folderHandle, handles }) => {
  const out = {};
  let r = await fetch("/api/urls", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ folder: folderHandle, handles }) });
  out.noToken = { status: r.status, text: (await r.text()).slice(0, 120) };
  r = await fetch("/api/urls", { method: "POST", headers: { "Content-Type": "application/json", "cf-clearance-token": "bogus" }, body: JSON.stringify({ folder: folderHandle, handles }) });
  out.bogusToken = { status: r.status, text: (await r.text()).slice(0, 120) };
  return out;
}, { folderHandle: "3owhWAII", handles: (res.files || []).map((f) => f.handle) });
console.log("mint attempt:", JSON.stringify(mint, null, 2));
await browser.close();
