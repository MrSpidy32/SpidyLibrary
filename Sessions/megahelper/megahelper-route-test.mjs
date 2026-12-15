// MegaHelper route smoke test.
// Setup: npm i playwright && npx playwright install chromium
// Run:   xvfb-run -a node reports/megahelper-route-test.mjs
// Cloudflare challenges curl and headless Chromium, so this uses full Chromium under Xvfb.
import { chromium } from "playwright";

const base = "https://megahelper.liquidx.eu.org";
const pages = [
  ["/", /Fast MEGA Downloads/],
  ["/help", /Help & FAQ/],
  ["/help/", /Help & FAQ/],
  ["/changelog", /Changelog/],
  ["/dmca", /DMCA/],
  ["/donate", /Donate/],
  ["/index.html", /Fast MEGA Downloads/],
  ["/HELP", null],
  ["/this-route-should-not-exist-12345", null],
];
const assets = [
  "/style.css", "/theme-init.js", "/app.js", "/report.js", "/sw.js", "/changelog.js", "/qrcode.min.js",
  "/changes.json", "/robots.txt", "/sitemap.xml", "/favicon.ico",
  "/lib/resolve.js", "/lib/mega-crypto.js", "/lib/downloads.js", "/lib/engine.js", "/lib/transfer.js",
  "/lib/zip-builders.js", "/lib/crc32.js", "/lib/tickets.js", "/lib/swsink.js", "/lib/picker.js",
  "/lib/tray.js", "/lib/diagnostics.js",
];
const apis = [
  { path: "/api/turnstile/config" },
  { path: "/api/turnstile/verify", method: "POST", body: JSON.stringify({ token: "invalid" }) },
  { path: "/api/issues", method: "POST", body: "{}" },
  { path: "/api/urls", method: "POST", body: "{}" },
  { path: "/api/urls", method: "POST", body: JSON.stringify({ file: "x" }), headers: { "cf-clearance-token": "invalid" } },
  { path: "/api/report", method: "POST", body: "{}" },
  { path: "/api/issues" },
  { path: "/api/urls" },
  { path: "/api/nope" },
];

const browser = await chromium.launch({
  channel: "chromium",
  headless: false,
  args: ["--disable-blink-features=AutomationControlled", "--no-sandbox"],
});
const context = await browser.newContext({
  userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/160.0.0.0 Safari/537.36",
  viewport: { width: 1366, height: 900 },
  locale: "en-US",
});
await context.addInitScript(() => Object.defineProperty(navigator, "webdriver", { get: () => undefined }));
const page = await context.newPage();
const report = { startedAt: new Date().toISOString(), pages: [], assets: [], apis: [], beacon: [] };
page.on("response", (r) => {
  if (r.url().includes("/api/report")) report.beacon.push({ status: r.status(), type: r.headers()["content-type"] });
});

for (const [path, marker] of pages) {
  const t0 = Date.now();
  const res = await page.goto(base + path, { waitUntil: "domcontentloaded", timeout: 60000 });
  const title = await page.title();
  const body = await page.locator("body").innerText().catch(() => "");
  report.pages.push({
    path, status: res.status(), title, ms: Date.now() - t0,
    bytes: (await res.body().catch(() => Buffer.alloc(0))).length,
    challenged: /Just a moment/i.test(title),
    markerOk: marker ? marker.test(body) : null,
  });
}

const fetched = await page.evaluate(async ({ assets, apis }) => {
  const out = { assets: [], apis: [] };
  for (const path of assets) {
    const t = performance.now();
    try {
      const res = await fetch(path, { credentials: "same-origin" });
      const text = await res.text();
      out.assets.push({
        path, status: res.status, ms: Math.round(performance.now() - t), bytes: text.length,
        type: res.headers.get("content-type"), cache: res.headers.get("cache-control"),
        cfCache: res.headers.get("cf-cache-status"),
      });
    } catch (e) { out.assets.push({ path, error: String(e) }); }
  }
  for (const a of apis) {
    const t = performance.now();
    try {
      const res = await fetch(a.path, {
        method: a.method || "GET", credentials: "same-origin",
        headers: {
          ...(a.body ? { "Content-Type": "application/json" } : {}),
          ...(a.headers || {}),
        },
        body: a.body,
      });
      const text = await res.text();
      out.apis.push({
        path: a.path, method: a.method || "GET", status: res.status,
        ms: Math.round(performance.now() - t), bytes: text.length,
        type: res.headers.get("content-type"), snippet: text.slice(0, 160).replace(/\s+/g, " "),
      });
    } catch (e) { out.apis.push({ path: a.path, method: a.method || "GET", error: String(e) }); }
  }
  return out;
}, { assets, apis });
report.assets = fetched.assets;
report.apis = fetched.apis;

// The app sends this exact beacon for download telemetry.
await page.evaluate(() => navigator.sendBeacon(
  "/api/report",
  new Blob([JSON.stringify({ ok: true, bytes: 0, ms: 1 })], { type: "application/json" }),
));
await page.waitForTimeout(2000);
report.finishedAt = new Date().toISOString();

console.log(JSON.stringify(report, null, 2));
await browser.close();
