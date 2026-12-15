# MegaHelper route test — 2026-12-15

Target: https://megahelper.liquidx.eu.org/ — public, read-only route smoke test (41 checks, non-destructive; no valid MEGA link, no real report creation, no download flow).

Automation: [/workspaces/Opencode-Config/reports/megahelper-route-test.mjs](/workspaces/Opencode-Config/reports/megahelper-route-test.mjs)

| Metric | Value |
|---|---|
| Checks | 41 |
| HTTP 200 | 29 |
| HTTP 400 (expected validation) | 1 |
| Cloudflare WAF 403 (HTML, not app JSON) | 4 |
| HTTP 404 / not found | 7 |
| HTTP 5xx | 0 |

## Method

- Route list built from the site's HTML, page scripts, module imports, and API fetch/sendBeacon literals (source crawl), cross-checked with REA's static JavaScript route inventory (`rea analyze-javascript-application` on the downloaded bundle). REA found 0 path routes (the app uses hash navigation, not path routes) and endpoint candidates for `/api/turnstile/config`, `/api/turnstile/verify`, `/api/issues`; the source crawl additionally found `/api/urls` and `/api/report`.
- Live execution used full Chromium under Xvfb: curl and headless Chromium get Cloudflare's managed challenge (403 HTML "Just a moment...") for documents and API paths.
- Tests were GET-based probes; POST probes used empty/invalid bodies only.

## Pages

| Route | Status | Title | Notes |
|---|---|---|---|
| `/` | 200 | MegaHelper — Fast MEGA Downloads | OK |
| `/help` | 200 | Help & FAQ — MegaHelper | OK |
| `/help/` | 200 | Help & FAQ — MegaHelper | duplicate of `/help` |
| `/changelog` | 200 | Changelog — MegaHelper | OK; `/changes.json` loads, 4 entries render |
| `/dmca` | 200 | DMCA & Copyright Policy — MegaHelper | OK |
| `/donate` | 200 | Donate & Support — MegaHelper | OK; QR code renders |
| `/index.html` | 200 | MegaHelper — Fast MEGA Downloads | duplicate of `/` |
| `/HELP` | 404 | Link Expired or Not Found — MegaHelper | case-sensitive routing |
| unknown path | 404 | Link Expired or Not Found — MegaHelper | custom branded 404 |

## Static assets (all under `/`)

21 assets return 200 with correct MIME type; `/favicon.ico` and `/sitemap.xml` return 404. All listed JS/CSS/JSON exist: `style.css`, `theme-init.js`, `app.js`, `report.js`, `sw.js`, `changelog.js`, `qrcode.min.js`, `changes.json`, and the 12 files under `/lib/`.

## API (JSON responses for app-level validation)

| Call | Result |
|---|---|
| `GET /api/turnstile/config` | 200, `{"enabled":true,"siteKey":"0x4A..."}` |
| `POST /api/turnstile/verify` (invalid token) | 403 JSON `{"success":false,"error":"Turnstile verification failed"}` |
| `POST /api/issues` (empty `{}`) | 400 JSON `{"error":"Invalid report."}` |
| `POST /api/urls` (empty `{}`) | 403 HTML (Cloudflare WAF block) |
| `POST /api/urls` (invalid `cf-clearance-token`) | 403 HTML (Cloudflare WAF block) |
| `POST /api/report` (empty `{}`) | 403 HTML (Cloudflare WAF block) |
| `GET /api/issues` | 404 |
| `GET /api/urls` | 404 |
| `GET /api/nope` | 404 |

The app's own code handles non-JSON as `data = null` in `lib/tickets.js` (request handling around `https://megahelper.liquidx.eu.org/lib/tickets.js`), so a WAF 403 on `/api/urls` would surface as a generic "Ticket request failed (403)" instead of the designed "Verification expired. Press Retry" message (which the code only emits for JSON with `code: "TURNSTILE_REQUIRED"`).

## Findings

1. **Medium — `/api/report` is blocked by Cloudflare WAF.** Both a `fetch` POST and the app's real `navigator.sendBeacon('/api/report', Blob(...))` receive a 403 HTML "Attention Required" page. Download telemetry is never recorded. Fix: let `/api/report` through the WAF like `/api/issues`/`/api/turnstile/verify` are allowed through.
2. **Medium — `/api/urls` is blocked by Cloudflare WAF before the app can return its designed JSON 403** (the app expects JSON `{"code":"TURNSTILE_REQUIRED"}` to trigger the re-verify prompt). With a missing or invalid `cf-clearance-token` the request never reaches the app. Validate with a real (expired) clearance token.
3. **Low — CSP is set only on `/`.** `/help`, `/changelog`, `/dmca`, `/donate` have no CSP header. On `/` the CSP (`script-src 'self' https://challenges.cloudflare.com`) blocks Cloudflare's injected inline bot-detection script (console violation, page still works).
4. **Low — No HSTS, no referrer-policy, no permissions-policy on any page** (only the challenge responses carry `referrer-policy: same-origin`). Add HSTS at the Cloudflare edge.
5. **Info — `/help` and `/changelog` reference no favicon**, so the browser requests `/favicon.ico` (404). `/sitemap.xml` is missing (404); `/robots.txt` exists but contains only Cloudflare content-signal comments (no crawl rules).
6. **Info — `/help/` and `/index.html` are duplicate content** (200, no canonical). `/HELP` is 404 (case-sensitive).
7. **Info — non-browser clients (curl) get the Cloudflare managed challenge** for pages and API paths; monitors must use a real browser.

## Not tested

Valid Turnstile clearance flow, real MEGA link resolution, valid issue/report creation, performance/load.

## Reproduce

Setup: from the repo root, `npm i playwright && npx playwright install chromium`. Run:

```bash
xvfb-run -a node reports/megahelper-route-test.mjs
```

Requires full Chromium under Xvfb: headless/curl get the Cloudflare challenge.
