# Product

## Problem
Developers and analysts working with Indian energy data currently face two disconnected PPAC workflows: daily metro retail petrol/diesel prices locked inside a daily PDF, and monthly national consumption, refinery production, and crude/product import-export statistics split across three keyed `data.gov.in` resources and monthly PPAC Flash/Snapshot PDFs (with footnote/header clutter and silent provisional revisions). Combining both inside `india-petroleum-api` gives callers one free, keyless JSON API and portal for both retail prices and macro petroleum statistics.

## Users
- **Backend/app developers** building fuel calculators, macro dashboards, logistics estimators, or energy analysis tools who need a clean, keyless REST API without scraping PDFs or managing a `data.gov.in` API key.
- **Data analysts and researchers** browsing latest Indian fuel prices and monthly petroleum consumption, production, and trade figures in a browser via `/statistics`, `/playground`, and `/docs`.
- **Maintainer (owner)** running scheduled GitHub Actions ingestion jobs and verifying data freshness on `/status`.

## Journeys
<!-- One level-3 heading per journey; ids J1, J2, ... are never reused. Example below. -->

### J1 — Query daily metro retail fuel prices over HTTP
- Who: an API caller
- Steps: Calls `/health`, `/v1/prices/latest`, `/v1/prices?from=...&to=...`, `/v1/prices/changes`, `/v1/cities`, or `/v1/meta` over HTTP (observed); receives JSON with `success: true`, `data`, and `meta` carrying PPAC attribution and posted date (observed)
- Release: v1
- Depends on: none
- Empty, error and edge cases: Missing `from` or `to` returns 400 `MISSING_PARAM`; invalid date returns 400 `INVALID_DATE`; unknown city or fuel returns 404 with valid values; unknown `/v1/*` route returns 404 JSON; rate limit exceeded returns 429 `RATE_LIMITED` (observed)
- Features: none — serves bundled or GitHub-mirrored PPAC JSON with no caller key
- Not needed: before-after — existing Module A journey untouched by this change; outside-fails — J1 reads stored JSON only; twice-or-together — read-only GET endpoints; hostile-input — existing Module A validation already covered in J1-1; who-may — public keyless read-only API; data-life — read-only queries; user-told — existing JSON envelope untouched by this change; owner-sees — existing logging untouched by this change

### J2 — Browse daily metro fuel prices, playground, docs, guides, status, and about in a browser
- Who: a developer or visitor in a browser
- Steps: Opens `/`, `/docs`, `/playground`, `/guides`, `/guides/:id`, `/status`, or `/about` (observed); receives prerendered HTML with build snapshot figures and fetches live `/v1/meta`, `/v1/prices/latest`, and range history from the API (observed)
- Release: v1
- Depends on: none
- Empty, error and edge cases: Unreachable API retains build snapshot figures and shows an offline banner; data older than 2 days shows a stale banner; unknown paths render a 404 page (observed)
- Features: none — static React+Vite portal calling the project API
- Not needed: before-after — existing Module A browsing untouched by this change; outside-fails — covered by offline fallback to build snapshot; twice-or-together — read-only browsing; hostile-input — existing routes and 404 handling covered in J2-1/J2-2; who-may — public read-only portal; data-life — no user-saved data; user-told — existing banners untouched by this change; owner-sees — existing status page untouched by this change

### J3 — Ingest and validate PPAC daily metro fuel price PDF on schedule
- Who: the scheduled ingestion job (`fuel-ingest.yml`)
- Steps: Fetches PPAC's daily metro price PDF, parses text via `pdftotext -raw`, runs continuity, restatement, and plausibility checks, and commits updated `data/fuel/*.json` files (observed)
- Release: v1
- Depends on: PPAC daily metro PDF
- Empty, error and edge cases: Older PPAC file exits as a no-op; missing days, unapproved restatements, or implausible price spikes fail closed without committing; backend remote refresh falls back to last good data on fetch or validation error (observed)
- Features: none — fetches public keyless PPAC web page and PDF without credentials
- Not needed: before-after — existing daily PDF pipeline untouched by this change; outside-fails — existing fail-closed behaviour untouched and covered by J3-F1; twice-or-together — existing daily cron untouched; hostile-input — no caller input enters the scheduled ingest job; who-may — triggered only by GitHub Actions schedule/dispatch; data-life — existing `data/fuel/` lifecycle untouched; user-told — existing job logs untouched; owner-sees — existing ingest-failed issue workflow untouched

### J4 — Query monthly India petroleum consumption, production, and trade statistics over HTTP
- Who: an API caller
- Steps: Calls `GET /v1/consumption`, `GET /v1/production`, `GET /v1/trade`, `GET /v1/products`, or `GET /v1/stats/latest` (and `/v1/meta` / `/health`) with optional `product`, `year`, `month`, `from`, `to`, or `trade` filters; receives JSON `{ success: true, data, meta }` with canonical product names, normalized units (`'000 MT`, `Rs crore`, `US$ million`), `provisional` status, dataset `vintage`, and PPAC attribution without any caller API key.
- Release: v1
- Depends on: none
- Empty, error and edge cases: Unknown `product`, unknown `trade` (`import`/`export`), non-numeric/out-of-bounds `year`, or invalid `month` (1–12) returns 400/404 JSON error listing valid values; a valid filter combination with no rows returns `200` with `data: []` and `meta.count: 0`; existing `/v1/prices*`, `/v1/cities`, and `/v1/meta` responses stay backward-compatible.
- Features: none — reads stored JSON from `data/stats/` (or GitHub raw mirror) without calling `data.gov.in` at request time
- Not needed: outside-fails — J4 reads stored JSON only; twice-or-together — read-only GET endpoints; who-may — public keyless read-only HTTP API; data-life — read-only queries over committed JSON

### J5 — Browse monthly petroleum statistics, playground, docs, and status in the portal
- Who: a developer or analyst in a browser
- Steps: Opens `/statistics` (from the navbar or homepage), `/playground`, `/docs`, or `/status`; views prerendered latest monthly summary and interactive tables/filters for consumption, production, and import/export by year and product, tries statistics endpoints in `/playground`, and views both feeds' freshness in `/status`.
- Release: v1
- Depends on: none
- Empty, error and edge cases: If the live API fails, `/statistics` retains build-time snapshot figures with a visible notice; empty filter combination shows a clear empty-state message; at mobile (`390px`) tables scroll horizontally within their container with zero page overflow; prerendered JSON-LD/HTML escapes `<` as `\u003c` on external `source_product`/`notes` strings and `/playground` encodes filter inputs via `URLSearchParams`; unknown paths still return 404.
- Features: none — static React+Vite portal calling the same-origin API
- Not needed: twice-or-together — read-only browsing; who-may — public read-only portal; data-life — no user-saved data

### J6 — Ingest, clean, and validate PPAC monthly petroleum statistics from data.gov.in
- Who: the scheduled ingestion job (`stats-ingest.yml`) or maintainer running ingest locally
- Steps: Checks `DATA_GOV_API_KEY`, paginates the 3 PPAC `data.gov.in` resources (consumption, production, trade), strips non-data header/footnote rows and footnote symbols, maps product aliases to canonical slugs while preserving source labels and footnote notes, tracks `vintage` (`fetched_at` / `updated_date`) and `provisional` flags, validates completeness/monotonicity, and writes `data/stats/*.json` idempotently; backend `DataStore` refreshes `data/stats/` from GitHub raw URL and falls back to last good data on error.
- Release: v1
- Depends on: data.gov.in OGD API
- Empty, error and edge cases: Missing or rejected `DATA_GOV_API_KEY` stops before downloading without logging the secret; 429/5xx or timeout retries with jittered exponential backoff and exits non-zero keeping existing `data/stats/*.json` untouched; changed upstream field names or malformed records fail closed with a clear diagnostic; re-running on identical upstream data produces zero duplicates; stale output past 45 days is flagged by freshness check.
- Features: outside-data-api
- Not needed: hostile-input — no user-supplied input enters the scheduled ingest job; who-may — triggered only by GitHub Actions schedule/dispatch or maintainer CLI

## Scope
**v1 (this change):**
- Ingestion pipeline (`ingest/`) for the 3 PPAC `data.gov.in` resources (consumption, refinery production, crude & product import/export), product normalization, footnote/header cleanup, vintage & provisional tracking, retry/backoff/timeout, and `stats-ingest.yml` workflow.
- Bundled real `data/stats/` files (`consumption.json`, `production.json`, `trade.json`, `products.json`, `meta.json`) fetched via `mandi-api`'s `DATA_GOV_API_KEY`.
- Backend (`backend/src/`): `StatsService`, dataset validator, `DataStore` multi-module or stats-store refresh, and `/v1/consumption`, `/v1/production`, `/v1/trade`, `/v1/products`, `/v1/stats/latest` plus additive `statistics` coverage in `/health` and `/v1/meta`.
- Frontend (`frontend/`): new prerendered `/statistics` route, Navbar link, Home summary link to `/statistics`, Playground endpoint selector supporting both fuel prices and petroleum statistics, Docs parity + OpenAPI/llms.txt updates, Status dual-feed freshness section, and `vercel.json` explicit rewrite + cache headers.
- All work isolated on branch `feat/petroleum-statistics` so `main` and open `public-apis#9777` remain unaffected until the owner merges/deploys.

**later:**
- Merging `feat/petroleum-statistics` into `main`, adding `DATA_GOV_API_KEY` to `shrinivas-sn/india-petroleum-api` GitHub secrets, browser verification of `data.gov.in` dataset licence in `DOCS/DATA-NOTES.md`, and running `vercel deploy --prod`.
- Historical revision-diff viewer comparing provisional Flash estimates vs revised OGD vintages.

## Similar products
- Monthly petroleum consumption, production, and trade figures — seen in PPAC Flash & Snapshot PDFs (https://ppac.gov.in) — v1: J4
- Keyed REST access to PPAC OGD datasets — seen in data.gov.in (https://data.gov.in) — v1: J6
- Monthly petroleum consumption reprints — seen in FIPI Petroleum Statistics (https://fipi.org.in) — out: static PDF magazine reprints only
- OGD dataset catalog mirror — seen in AIKosh (https://aikosh.indiaai.gov.in) — out: catalog mirror without unified keyless REST endpoints or normalized products
- Revision-diff vintage history explorer — seen in PPAC Flash vs OGD series (https://ppac.gov.in) — later

## Never
- Never require an API key, signup, or auth header from callers of `/v1/*`.
- Never call `data.gov.in` or `ppac.gov.in` at HTTP request time; the API serves only stored/GitHub-mirrored JSON.
- Never print, log, commit, or embed `DATA_GOV_API_KEY` in any file, error message, or test output.
- Never break or rename existing Module A (`/v1/prices*`, `/v1/cities`, `/v1/meta`, `/health`) endpoints, envelopes, or routes.
- Never use single-page in-memory tab state as a replacement for a real prerendered URL route (`/statistics`), and never add wildcard page rewrites in `vercel.json`.

## Risks
- **Data quality / upstream schema quirks**: `data.gov.in` `trade` resource mixes section headers, `TOTAL` rows, and footnote text inside `PRODUCTS` and splits quantity/Rs crore/USD million across repeated month blocks. Mitigated by strict parser + schema validation + real-data fixture tests.
- **Provisional revisions**: PPAC revises provisional monthly numbers after initial publication. Mitigated by storing `vintage` (`fetched_at` / upstream `updated_date`) and flagging recent provisional months in metadata.
- **Upstream key & licence owner steps**: `DATA_GOV_API_KEY` is not yet configured in `shrinivas-sn/india-petroleum-api` GitHub secrets and browser-level `data.gov.in` dataset licence re-check is deferred to the owner. Mitigated by using `mandi-api`'s local key for initial build/verification on `feat/petroleum-statistics` and keeping `main` / PR #9777 untouched.
- **Scale assumptions**: ~660 consumption rows + ~825 production rows + ~3,882 raw trade rows (~1,300 normalized trade rows) = ~2,800 total monthly records (< 1 MB JSON), growing by ~45 rows/month (~540/year). In-memory JSON stays fast even at 10× scale (~28,000 rows).

## Open questions
- Owner post-completion steps (non-blocking for branch build): verify the per-dataset licence on `data.gov.in` in a normal browser and log it in `DOCS/DATA-NOTES.md`, copy `DATA_GOV_API_KEY` into `shrinivas-sn/india-petroleum-api` GitHub secrets, and merge `feat/petroleum-statistics` to `main` + deploy (`vercel deploy --prod`) once ready.

## Changes
- **Journeys added**: `J4` (monthly statistics HTTP endpoints), `J5` (portal `/statistics` page + extended `/playground`, `/docs`, `/status`), `J6` (scheduled `data.gov.in` ingest with `outside-data-api` pack).
- **Journeys unchanged**: `J1`, `J2`, `J3` remain intact and backward-compatible.
- **`http-api` change prompts**:
  - *Backward compatibility*: All existing routes (`/v1/prices/latest`, `/v1/prices`, `/v1/prices/changes`, `/v1/cities`, `/v1/meta`, `/health`) keep identical paths, parameters, and response shapes; `/health` and `/v1/meta` only add optional `statistics` fields without removing or renaming existing fields.
  - *Deprecations/removals*: None.
  - *Parallel callers*: Existing callers built against Module A keep working unchanged.
- **`web-ui` change prompts**:
  - *Telling users*: Homepage, `/docs`, `/playground`, `/status`, and `/about` update copy and navigation to reflect both daily retail fuel prices and monthly petroleum statistics.
  - *Existing URLs*: All existing routes (`/`, `/docs`, `/playground`, `/guides`, `/guides/:id`, `/status`, `/about`) remain at the exact same URLs.
  - *User data*: No user-stored data exists.
- **`data-pipeline` change prompts**:
  - *Output compatibility*: Existing `data/fuel/*.json` files and schemas are untouched; Module B writes separately to `data/stats/*.json`.
  - *Versioning*: New independent `data/stats/` dataset alongside `data/fuel/`.
  - *Producer/consumer order*: `data/stats/*.json` schemas and bundled initial files are committed together with `StatsService` and `DataStore` updates.

## Owner said
- 03/12/2026 "ok what new apis we have scouted and they are ready to build with go "pass""
- 03/12/2026 "why its under india petroleum api tell me what is difference between both combined?"
- 03/12/2026 "ok but how will we display that into one frontend app with same backend or what? tell me in simples way"
- 03/12/2026 "ok do you hve everything what you need to integrate whatever you are telling if so then go ahead /goal set a goal complete it make sure you don't create pr bcs i think its already built and merged into public-apis right? so goa ehad and report me back when you re done/goal"
- 03/12/2026 "ok sorry i thought it is merged so go ahead with your best choice without breaking whatever is good do that"
- 03/12/2026 "Reuse mandi-api's DATA_GOV_API_KEY now (and I will verify the licence later)"
