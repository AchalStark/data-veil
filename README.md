<div align="center">

<img src="frontend/public/favicon.svg" width="88" alt="DataVeil logo: a half-veiled eye" />

# DataVeil

### See where your money goes. Keep your statement to yourself.

Spending insights from your bank statement, computed in your browser. The server gets 315 bytes of percentages, never the statement.

[![Vue 3](https://img.shields.io/badge/Vue-3-42b883?logo=vuedotjs&logoColor=white)](https://vuejs.org)
[![Vite](https://img.shields.io/badge/Vite-8-646cff?logo=vite&logoColor=white)](https://vite.dev)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115+-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com)
[![Python](https://img.shields.io/badge/Python-3.12-3776ab?logo=python&logoColor=white)](https://www.python.org)
[![Node](https://img.shields.io/badge/Node-20.19+-5fa04e?logo=nodedotjs&logoColor=white)](https://nodejs.org)
[![Tests](https://img.shields.io/badge/tests-29%20passing-2ea44f)](#-tests)
[![Payload](https://img.shields.io/badge/payload-315%20bytes-2a78d6)](#-what-leaves-the-browser)

**SpectoV National Hackathon (SNH'26) · Web Development · SNH-WD-03 "DataShadow Web: Zero-Trust Personal Data Architecture"**

[Features](#-features) · [How it works](#-how-it-works) · [Quick start](#-quick-start) · [Demo](#-demo) · [Deploy](#-deploy) · [Limits](#-limits)

<br />

<img src="docs/screenshots/hero.jpg" alt="DataVeil landing page: headline, call to action and the full 315-byte payload" width="860" />

</div>

---

## 💡 The idea

Finance apps usually upload your whole statement to show you a few charts. DataVeil flips that: **the browser does every
sensitive computation**, and the server receives only the minimum it needs to add value — whole-percent category
shares and coarse bands — to compare you with similar households.

<div align="center">

| | Typical app | **DataVeil** |
|---|---:|---:|
| Bytes sent for one month (sample statement) | 19,901 | **315** |
| Account numbers, emails, merchant names | ✅ sent | ❌ never sent |
| Rupee amounts | ✅ sent | ❌ never sent |
| Works offline | ❌ | ✅ approximate result + outbox |

<sub>Both byte counts are measured live in the app's Payload inspector, not hard-coded.</sub>

</div>

## 🖼️ The site

One page, built like a product site: a sticky nav, a hero showing the exact payload that leaves your device, then a
**live demo** framed as an app window, followed by features, how it works, a *shared vs never shared* security panel and
a call to action. Click **Try the demo** anywhere and the sample statement loads and scrolls into view.

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/insights.jpg" alt="Insights tab: possible saving, bar chart of your shares against similar households, and a table with local merchant names" /></td>
    <td width="50%"><img src="docs/screenshots/payload.jpg" alt="Payload inspector: 19,901 bytes a typical app would send next to the 315 bytes DataVeil sends" /></td>
  </tr>
  <tr>
    <td align="center"><sub><b>Insights</b>: server flags, rebuilt locally with merchants and ₹ savings</sub></td>
    <td align="center"><sub><b>Payload inspector</b>: what a typical app sends vs what DataVeil sends</sub></td>
  </tr>
</table>

The look is a dark SaaS theme with a violet-to-cyan brand gradient and the half-veiled-eye mark. It uses **system fonts
only and no CDN**, so the page makes no third-party requests; a privacy app should not leak visits to a font host. The
layout is checked down to 375 px phones, and wide tables scroll inside their card.

## ✨ Features

| Brief requirement | How DataVeil does it | Demo tab |
|---|---|---|
| 🔍 **Identify sensitive fields** | Rates every column SAFE → CRITICAL from its header and its values: email, PAN, Aadhaar, card numbers (Luhn-checked), phone, account numbers | Field map |
| 🧭 **Decide local vs remote automatically** | A policy engine picks LOCAL / REMOTE / HYBRID / QUEUE / BLOCK for each step at runtime, from detected fields, group sizes, guard result, connectivity and consent — with the reason | Execution timeline |
| 🔒 **Transform before sending** | Aggregation → whole-percent shares, income and count bucketing, city → tier, small-group suppression; a guard checks the allowlist and scans every key **and** value | Payload inspector |
| 📡 **Restricted connectivity** | Cached benchmark snapshot gives a labelled approximate result; the minimized payload waits in an IndexedDB outbox and is delivered on reconnect (4 s timeout). A service worker caches the app shell, so a reload works offline | Insights |
| 🧩 **Rebuild results without raw data** | The server returns flags and rule IDs; the browser joins them back to local merchants and computes ₹ savings | Insights |
| 📜 **Transparency** | Every decision and every byte sent is logged; two built-in attacks (“Inject account number”, “Back up raw CSV”) are blocked before any request | Audit log |

## 🏗️ How it works

```mermaid
flowchart LR
  subgraph B["🖥️ Browser — raw data stays here"]
    CSV["Bank statement CSV"] --> W["Web Worker<br/>parse · classify · aggregate"]
    W --> T["Transformer<br/>shares · bands · suppression"]
    T --> G{"Payload guard<br/>allowlist + PII scan"}
    P["Policy engine<br/>LOCAL · REMOTE · HYBRID · QUEUE · BLOCK"] -. decides .-> G
    G -- "violation" --> X["🚫 blocked, nothing sent"]
    S[("IndexedDB<br/>snapshot + outbox")]
    R["Rehydrate<br/>merchants · ₹ savings"]
  end
  subgraph API["☁️ FastAPI"]
    V["Pydantic allowlist<br/>422 on anything else"] --> BM["Benchmark medians<br/>+ rules catalogue"]
  end
  G -- "315 bytes" --> V
  BM -- "flags + rule IDs" --> R
  G -. "offline / timeout" .-> S
  S -. "approximate result" .-> R
```

1. **Local** — a Web Worker parses the CSV, classifies columns, categorizes debits, detects salary, and totals the latest month.
2. **Transform** — totals become whole-percent shares; income becomes a band, city a tier; categories with fewer than 5 transactions merge into `other`.
3. **Guard** — `guardedPost()` is the only way anything is sent. It rejects unknown keys and any value that looks like personal data.
4. **Remote** — the server compares the shares with benchmark medians for the same income band and city tier, and returns flags and rule IDs.
5. **Rehydrate** — the browser names the merchants behind each flag and computes what a cut would save. The server never sees them.

## 📦 What leaves the browser

This is the entire request for the sample statement:

```json
{
  "request_id": "7b1c6f0e-2d4a-4c9b-9a51-0f3e8c2d7a10",
  "schema_version": "2.0",
  "operation": "benchmark_compare",
  "consent": true,
  "data": {
    "period": "2026-11",
    "income_band": "50k-75k",
    "city_tier": "tier1",
    "txn_count_band": "50-100",
    "category_shares": { "groceries": 16, "food_delivery": 13, "transport": 12, "shopping": 15, "other": 44 }
  }
}
```

The server answers *“food delivery: you 13%, similar households 6%, flag high, rule R07”*. The browser turns that into
*“16 Zomato/Swiggy orders, ₹9,397 — about ₹5,215 a month above the median”* using data the server never saw.

### Rules the code enforces

- 🚫 No endpoint accepts a CSV or a transaction. `/api/v1/analyze` takes only the allowlisted shape, max 4 KB.
- 🔑 Category keys come from a fixed list of 13; `period` is a regex; `request_id` is a UUID4; every model forbids extra fields.
- 👥 Categories with fewer than 5 transactions merge into `other`; `other` under 5 is dropped and shares rescale.
- 🙈 422 responses never echo the input. The server logs only request id, operation, status and size.

## 🚀 Quick start

**Backend** — Python 3.12

```bash
cd backend
py -3.12 -m venv venv            # macOS/Linux: python3.12 -m venv venv
venv\Scripts\activate            # macOS/Linux: source venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

**Frontend** — Node 20.19+, in a second terminal

```bash
cd frontend
npm install
npm run dev                      # http://localhost:5173 — /api is proxied to :8000
```

Open the app and click **Try the demo** (or **Use sample statement** in the demo window), tick consent, then
**Compare with similar households**.

## 🧪 Tests

```bash
cd frontend && npm test                    # 9 core logic tests (no dependencies)
cd backend && pytest -q                    # 20 API tests, incl. 15 attack payloads → all 422
```

| Attack | Result |
|---|---|
| `account_number` added to the payload | Blocked by the browser guard; 422 from the server |
| Email used as a category key, or hidden in `period` | 422 |
| Absolute amount such as `"groceries": 8200`, or shares summing to 140 | 422 |
| `consent: false` | 422 |
| Offline during analysis | Approximate result, request queued, delivered on reconnect |

## 🎬 Demo

A timed 5-minute walkthrough with talking points and a ready-to-paste `curl` attack is in **[DEMO.md](DEMO.md)**.

## 🗂️ Project structure

```
frontend/
├─ src/
│  ├─ services/      categories · classifier · transformer · payloadGuard · policyEngine
│  │                 pipeline (worker wrapper) · store (IndexedDB snapshot + outbox)
│  ├─ workers/       pipeline.worker.js — parse + classify + aggregate off the main thread
│  ├─ components/    SiteHeader (nav + hero) · SiteFooter (features, how it works, security, footer)
│  │                 BrandMark (logo) · FieldMap · ExecutionTimeline · PayloadInspector · InsightsView · AuditLog
│  ├─ style.css      product-site theme, system fonts only
│  └─ App.vue        landing page + demo window; planner decision → guardedPost / snapshot / outbox, demo attacks
├─ public/           sample-statement.csv · favicon.svg
├─ vite.config.js    dev proxy · vite-plugin-pwa app-shell cache (build files only, never /api)
└─ tests/core.test.mjs
backend/
├─ app/              schemas.py (allowlist) · main.py (3 endpoints) · benchmarks.py (synthetic)
└─ tests/test_api.py
docs/screenshots/                    images used in this README
scripts/make_sample_csv.py           fake bank statement (Oct–Nov 2026)
render.yaml                          Render blueprint for the API
```

## ☁️ Deploy

1. **Backend → Render**: New → Blueprint → this repo (uses `render.yaml`). Set `FRONTEND_ORIGIN` to the Vercel URL — exact origin, no trailing slash.
2. **Frontend → Vercel**: import the repo with root directory `frontend` (Vite is auto-detected). Set `VITE_API_BASE` to the Render URL, e.g. `https://dataveil-api.onrender.com`, then redeploy.
3. Open the Vercel URL, run the sample once, and check the Audit log shows `POST /api/v1/analyze → 200`.

Both hosts serve HTTPS, and CORS allows only `FRONTEND_ORIGIN`.

## ⚖️ Limits

We'd rather say these than have a judge find them:

- **Benchmarks are synthetic.**
- The 5-transaction group rule is a basic guard, **not formal anonymity** (no k-anonymity or differential privacy).
- A compromised browser, extension or dependency can read local data. Client checks are defence in depth; the **server schema is the hard boundary**.
- Offline comparison uses a coarser snapshot (city tier only, no income band), so it is labelled approximate.
- Offline reload needs one earlier online visit, so the service worker can cache the app. The service worker runs in production builds only (`npm run build`), not in `npm run dev`.
- The outbox flushes on the `online` event, on page load and after any successful send; it does not poll.
- The audit log lives in memory for the session only.
- Render's free tier sleeps: the first request after idle can exceed the 4 s timeout and land in the outbox. Open `/api/v1/health` a minute before a demo.

<div align="center">
<sub>Built in 24 hours for SNH'26 · all data in this repo is synthetic</sub>
</div>
