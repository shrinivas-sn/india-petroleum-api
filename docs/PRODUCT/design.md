# Design

## System design
- **Scale & growth (checked 2026-12-03)**: Current `data.gov.in` PPAC resources contain 660 consumption rows (12 products, 2022–2026), 825 production rows (16 products, 2022–2026), and 3,882 raw trade rows (~1,300 normalized import/export product-month rows, 2022–2026) — roughly 2,800 normalized records (< 1 MB JSON), growing by ~45 rows/month (~540/year). At 10× scale (~28,000 rows, < 10 MB), in-memory filtering in Node.js remains sub-millisecond; `data-store.js` caps streamed remote JSON reads at 8 MB per file (`MAX_BYTES`, easily bumped if needed).
- **Storage & runtime data flow**:
  - `ingest/run-stats.js` runs in GitHub Actions (`.github/workflows/stats-ingest.yml`, least-privilege `permissions` and `env: DATA_GOV_API_KEY: ${{ secrets.DATA_GOV_API_KEY }}` verified by `ingest/workflows.test.js`) or locally with `DATA_GOV_API_KEY`, fetches all pages from the 3 `api.data.gov.in` resources, strips non-data header/section/footnote rows and footnote marks (`!`, `#`, `$`, `%`, `&`), normalizes product aliases across series, marks recent provisional periods, records `vintage` (`fetched_at` and upstream `updated_date`), validates schema/completeness, and writes `data/stats/{consumption,production,trade,products,meta}.json`.
  - The Express 5 backend (`backend/src/stats-service.js` + `backend/src/stats-dataset.js`) loads `data/stats/*.json` at startup and refreshes asynchronously via `StatsStore` / `DataStore` from `raw.githubusercontent.com/.../data/stats` within `DATA_TTL_SECONDS`. Remote refresh uses per-request `AbortController` timeout (`timeoutMs`), `deadlineMs` cap, `redirect: 'error'` (blocking 30x redirects / SSRF / HTTPS downgrade), streamed `MAX_BYTES` (8 MB) cap, and atomic validation of all 5 `data/stats/*.json` files together via `stats-dataset.js` before swapping in memory; `refresh_error` in `/v1/meta` is sanitized (`show()` / 300-char cap, stripping local paths, stack traces, URLs, and raw upstream bodies). It never calls `data.gov.in` at request time.
- **`outside-data-api` pack & fallback handling**:
  - **Missing/refused credential & redirect safety (`credential-refused`, `no-secret-leak`)**: `ingest/stats-client.js` checks `DATA_GOV_API_KEY` before any network call; if missing or HTTP 401/403, it throws immediately naming `DATA_GOV_API_KEY` without ever printing, interpolating, or logging the key value (redacting `api-key=...` from any URL/error text). Every `fetch` to `https://api.data.gov.in` enforces `https:` and `redirect: 'error'` so `?api-key=...` can never leak across a redirect.
  - **Throttling, 5xx & timeouts (`retry-backoff`, `timeout`)**: `fetchWithRetry` uses `AbortController` per-request timeout (default 15s) and retries 429/5xx/network/timeout errors with jittered exponential backoff up to a configured max attempts, then fails closed leaving existing `data/stats/*.json` untouched.
  - **Sandbox/test mode**: Integration test (`J6-L1`) calls `api.data.gov.in` with `limit=1` per resource using `DATA_GOV_API_KEY` when available (or local `.env` in dev) and verifies non-empty live records without mutating `data/stats/`.
- **Stack & tools (checked 2026-12-03 in `package.json` & `frontend/package.json`)**:
  - Runtime: Node >= 22 (built-in `node:test`, `node:assert/strict`, global `fetch`, zero new npm dependencies).
  - Backend: `express@^5.3.0`, `cors@^2.8.6`, `express-rate-limit@^8.7.1`.
  - Frontend: `react`, `react-router-dom`, `vite` (same prerender + SEO + GEO pipeline).

## Interfaces
- **Ingest CLI (`ingest/run-stats.js`)**: Reads `DATA_GOV_API_KEY` from `process.env`; supports `--out-dir` (default `data/stats`), `--dry-run`, and `--max-pages`; exits `0` on success/no-change, `2` on missing/refused key, `1` on fetch/validation failure without partial writes (writes via temp files or after full validation).
- **Stored JSON (`data/stats/`)**:
  - `consumption.json` & `production.json`: `{ records: [{ period, year, month, product_slug, product, source_product, unit: "'000 MT", quantity_kt, provisional, updated_date }] }`
  - `trade.json`: `{ records: [{ period, year, month, trade: "import" | "export", product_slug, product, source_product, quantity_kt, value_inr_crore, value_usd_million, provisional, updated_date, notes }], totals: [{ period, year, month, metric, product_import_kt, total_import_kt, total_product_export_kt, net_import_kt, ... }] }`
  - `products.json`: `{ products: [{ slug, name, series, aliases }] }`
  - `meta.json`: `{ source, attribution, source_url, fetched_at, vintage, first_period, last_period, counts, resources: { consumption, production, trade } }`
- **HTTP API (`backend/src/app.js`)** — all under `/v1` behind `app.set('trust proxy', 1)` and `express-rate-limit` (`100` req / 15 min / IP per instance returning `429 RATE_LIMITED`), keyless, CORS `*`, JSON envelope `{ success, data, meta }`:
  - `GET /v1/consumption[?product=&year=&month=&from=&to=]`
  - `GET /v1/production[?product=&year=&month=&from=&to=]`
  - `GET /v1/trade[?trade=import|export&product=&year=&month=&from=&to=]`
  - `GET /v1/products[?series=consumption|production|trade]`
  - `GET /v1/stats/latest`
  - `GET /health` & `GET /v1/meta`: keep all existing fields, add `statistics` summary block (`first_period`, `last_period`, `counts`, `vintage`, `data_source`, sanitized `refresh_error`).
  - Query parsing rejects repeated/array or object query parameters (`typeof v !== 'string'`) with 400/404 JSON rather than 500 `TypeError`. Error codes added to `apiReference.js` (`ERRORS`): `UNKNOWN_PRODUCT` (404), `UNKNOWN_TRADE` (404), `UNKNOWN_SERIES` (404), `INVALID_YEAR` (400), `INVALID_MONTH` (400), `INVALID_PERIOD` (400).
- **Frontend (`frontend/src/`)**:
  - New route `/statistics` (`StatisticsPage.jsx`), navbar entry `Statistics`, homepage summary card linking to `/statistics`, extended `/playground` (dataset switch between Retail Fuel Prices and Monthly Statistics; query strings built exclusively with `URLSearchParams`), updated `/docs` (`apiReference.js`), updated `/status` (fuel feed + statistics feed), updated `prerender.mjs` / `pageMeta.js` / `geo.mjs` (`jsonLdScript` escaping `<` as `\u003c` and React escaping text nodes such as `source_product` and `notes`) / `vercel.json` (explicit `/statistics` rewrite, `data/stats/**` in `includeFiles`, `Cache-Control` for new `/v1/*` paths).

## Impact
- **Existing API callers (`J1`)**: Zero breaking changes to `/v1/prices/latest`, `/v1/prices`, `/v1/prices/changes`, `/v1/cities`, `/v1/meta`, or `/health`; existing fields and error codes are preserved verbatim, and `statistics` metadata is strictly additive.
- **Existing portal routes (`J2`)**: `/`, `/docs`, `/playground`, `/guides`, `/guides/:id`, `/status`, `/about`, and `/404.html` remain at their exact URLs; `docs-parity.test.mjs` expands to check both `fuel-service.js` and `stats-service.js`.
- **Existing ingestion & data (`J3`)**: `data/fuel/*.json`, `ingest/run-fuel.js`, and `.github/workflows/fuel-ingest.yml` are untouched.
- **Branch & PR safety**: All edits live on `feat/petroleum-statistics` so `main` and open `public-apis#9777` remain unaffected until owner review/merge.
