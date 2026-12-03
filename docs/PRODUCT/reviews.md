# Reviews

## Plan findings

| Lens | Plan | Finding | Severity | Status |
|---|---|---|---|---|
| security | e11b2bcb9ef5 | J4 adds 5 public `/v1/*` endpoints (`/v1/consumption`, `/v1/production`, `/v1/trade`, `/v1/products`, `/v1/stats/latest`) without specifying in `design.md` or verifying in `J4-1` / `http-api/input-validation` that they pass through `express-rate-limit` (`429 RATE_LIMITED`) and configure `trust proxy` for Vercel so callers cannot bypass limits or share one proxy bucket — resolved in `design.md` (`trust proxy` 1 + `/v1` `express-rate-limit`) and `J4-1` | major | closed |
| security | e11b2bcb9ef5 | J6 remote GitHub refresh (`DataStore` / `StatsStore`) lacks specified or checked guards in `J6-1` / `J6-F1` for fetch timeout (`AbortController`), redirect rejection on `DATA_BASE_URL` (preventing HTTPS downgrade or SSRF via 30x redirects), `MAX_BYTES` (8 MB) enforcement, and atomic validation of all 5 `data/stats/*.json` files together (`backend/src/stats-dataset.js` is omitted from `J6-F1` `covers`) before swapping in memory — resolved in `design.md` and `J6-F1` (added `backend/src/stats-dataset.js` to `covers`) | major | closed |
| security | e11b2bcb9ef5 | J6 sends `DATA_GOV_API_KEY` in the `api.data.gov.in` query string (`?api-key=...`) without specifying `redirect: 'error'` (or same-origin HTTPS check) in `design.md` / `J6/outside-data-api/no-secret-leak` to block credential leakage on HTTP redirects, and `J6-1` lists `.github/workflows/` in `covers` without running `ingest/workflows.test.js` to verify least-privilege `permissions` and safe `env:` handling in `.github/workflows/stats-ingest.yml` — resolved in `design.md`, `J6/outside-data-api/no-secret-leak`, and `J6-1` (added `ingest/workflows.test.js`) | major | closed |
| security | e11b2bcb9ef5 | J4 and J6 expose `refresh_error` on public keyless `GET /v1/meta` (`base/errors-visible`, `J6-F1`) without specifying sanitization of local file paths, stack traces, `DATA_BASE_URL` details, or raw upstream response bodies, and `http-api/input-validation` (`J4`) does not check repeated/array or object query parameters in Express 5 (e.g., `?product=a&product=b` or `?year[]=2024`) returning 400 JSON rather than unhandled 500 `TypeError`s — resolved in `design.md`, `J6-F1`, and `http-api/input-validation` | minor | closed |
| security | e11b2bcb9ef5 | J5 marks `hostile-input` as `Not needed`, but `prerender.mjs` / `geo.mjs` embeds external `data.gov.in` strings (`source_product`, `notes`) into static HTML and inline `<script>` blocks (needing `<` escaped as `\u003c` in inline JSON to prevent stored XSS) and `/playground` constructs URLs/snippets from user inputs (needing `URLSearchParams` encoding) — resolved in `product.md`, `design.md`, and `J5-1` (added `hostile-input` angle) | minor | closed |
| owner | e11b2bcb9ef5 | none found | none | closed |
| security | d4281363f4b1 | none found | none | closed |
| owner | d4281363f4b1 | none found | none | closed |

## Findings

| Lens | Head | Finding | Severity | Status |
|---|---|---|---|---|
