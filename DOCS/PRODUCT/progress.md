# Progress

## Survey
<!-- What exists, what runs, what is proven: the commands run and their output. -->

### Owner's notes (2026-12-03)
- "ok what new apis we have scouted and they are ready to build with go "pass""
- "why its under india petroleum api tell me what is difference between both combined?"
- "ok but how will we display that into one frontend app with same backend or what? tell me in simples way"
- "ok do you hve everything what you need to integrate whatever you are telling if so then go ahead /goal set a goal complete it make sure you don't create pr bcs i think its already built and merged into public-apis right? so goa ehad and report me back when you re done/goal"
- Clarifications (2026-12-03): "ok sorry i thought it is merged so go ahead with your best choice without breaking whatever is good do that" and "Reuse mandi-api's DATA_GOV_API_KEY now (and I will verify the licence later)"

### Inventory
- **Backend (`backend/src/`)**: `app.js`, `index.js`, `fuel-service.js`, `data-store.js`, `dataset.js`, `api/index.js` (Express 5 + CORS + `express-rate-limit`).
- **Ingest (`ingest/`)**: `run-fuel.js`, `fetch-daily.js`, `parse-metro.js`, `build-fuel-data.js`, `check-continuity.js`, `diff-history.js`, `days.js`, `freshness.js`, `log.js`, `summarize-proof.js`, `approved-moves.json`, `approved-restatements.json`, `known-gaps.json`, `fixtures/`.
- **Frontend (`frontend/`)**: React + Vite portal (`App.jsx`, `pages/`: `HomePage`, `DocsPage`, `PlaygroundPage`, `GuidesPage`, `StatusPage`, `AboutPage`, `NotFoundPage`), `scripts/build-snapshot.mjs`, `scripts/prerender.mjs`, `scripts/geo.mjs`, `scripts/verify-seo.mjs`.
- **Data (`data/fuel/`)**: `daily.json`, `changes.json`, `meta.json` (`2017-06-16` to `2026-12-02`).
- **Tests**: `ingest/**/*.test.js`, `backend/test/**/*.test.js`, `frontend/**/*.test.mjs`, `frontend/scripts/after-build/*.test.mjs`.
- **Docs & Config**: `api.json`, `vercel.json`, `package.json`, `README.md`, `LICENSE`, `MOBILE.md`, `DOCS/{DATA-NOTES,DECISIONS,GO-LIVE,RESEARCH}.md`, `.github/workflows/{ci,fuel-ingest,fetch-proof}.yml`.

### Commands & output
- `$env:SITE_URL='https://ci.example'; npm run verify` → exit 0:
  - `npm test`: `# tests 167`, `# pass 167`, `# fail 0`
  - `npm run test:frontend`: `# tests 108`, `# pass 108`, `# fail 0`
  - `npm run build`: `[prerender] Rendered 9 pages, 404.html, llms.txt, llms-full.txt and openapi.json.`
  - `npm --prefix frontend run test:build`: `# tests 8`, `# pass 8`, `# fail 0`
  - `npm --prefix frontend run verify:seo`: `verify-seo: build dist, 9 pages from the sitemap` / `0 errors, 0 warnings.`
- `$env:DATA_REMOTE='off'; $env:PORT='3456'; node backend/src/index.js` + `GET http://127.0.0.1:3456/health` → exit 0: `{"success":true,"data":{"name":"India Petroleum API (PPAC fuel prices)","coverage":{"first_date":"2017-06-16","last_date":"2026-12-02"},"data_source":"bundled","status":"operational"},...}`.
- `node api.data.gov.in probe` (using `mandi-api`'s `DATA_GOV_API_KEY`) → HTTP 200 on all 3 PPAC resources: `7b624b4a...` (consumption, 660 rows, updated `2026-12-02T22:15:22Z`), `8b75d7c2...` (production, 825 rows, updated `2026-11-26T03:01:35Z`), `518e560e...` (trade, 3,882 rows, updated `2026-11-13T04:00:48Z`).
- `wf check J1-1 J2-1 J2-2 J3-1 J3-F1` (QA helper on baseline) → exit 0 (`J1-1` 6319ms, `J2-1` 2846ms, `J2-2` 1286ms, `J3-1` 711ms, `J3-F1` 5696ms).

### Works / Claimed / Missing
- **Works**: Module A backend (`/health`, `/v1/prices*`, `/v1/cities`, `/v1/meta`), `DataStore` remote refresh/validation, `ingest/` PPAC metro PDF parser & continuity checks, React+Vite portal & SSG prerender/SEO/GEO build (`npm run verify` passes 167+108+8 tests with `SITE_URL` set).
- **Claimed**: Live Vercel deployment (`https://india-petroleum-api.vercel.app`) & `fuel-ingest.yml` 3-hourly GitHub Actions cron (not re-run locally); `dist.test.mjs` requires `SITE_URL` or `VERCEL_PROJECT_PRODUCTION_URL` at build time (fails if built without `SITE_URL`).
- **Missing**: Module B (`India Petroleum Statistics API (PPAC)`): `data/stats/` files, `data.gov.in` ingest + validation + workflow, backend `/v1/consumption`, `/v1/production`, `/v1/trade`, `/v1/products` routes, frontend `/statistics` route + docs/playground/status updates, and `DATA_GOV_API_KEY` secret on `shrinivas-sn/india-petroleum-api` GitHub repo (per owner, browser licence verification deferred to owner).

## Log
<!-- Newest last: date, stage, done, verified, next. -->
- 2026-12-03 job fix: check all my api project health and ci if anything broken fix them properly not temperuary fix i need proper fix
- 2026-12-03 tiny fix: check all my api project health and ci if anything broken fix them properly not temperuary fix i need proper fix (baseline: test exit 1, 1 failing lines; build none)
- 2026-12-03 tiny escalated: 7 files (max 3); the job continues at size small
- 2026-12-03 survey: started change job on `feat/petroleum-statistics`, added profiles (`http-api`, `web-ui`, `data-pipeline`), set size `small`, inventoried codebase, verified `npm run verify` (`167+108+8` pass, SEO `0/0`) with `SITE_URL`, verified `data.gov.in` PPAC resources; awaiting QA baseline checks.
- 2026-12-03 job change: integrate Module B: India Petroleum Statistics API (PPAC) into india-petroleum-api; cleared tiny
- 2026-12-03 lock J1-1, J2-1, J2-2, J3-1, J3-F1: Survey step 11: lock existing tests mapped to observed journeys J1, J2, J3
- 2026-12-03 survey: QA mapped & locked J1-1, J2-1, J2-2, J3-1, J3-F1; `wf check` exit 0 across all 5 baseline checks (`usage-report.js` had no separate helper line for the Antigravity subagent). Next: shape.
- 2026-12-03 shape: drafted Module B journeys `J4`, `J5`, `J6` (`outside-data-api` pack), `## Similar products`, `## Risks`, `## Changes`, and `## Owner said` in `product.md`. Next: specify.
- 2026-12-03 specify: tech-lead filled `design.md`; QA added all Module B journey/failure/release/profile/pack checks to `checks.json` and marked `http-api/repeat-safe` `na`; `wf lint` clean (`findings: []`). Next: plan-review (`security`, `owner`).
- 2026-12-03 specify: `owner` plan-review (`e11b2bcb9ef5`) found `none`; `security` plan-review (`e11b2bcb9ef5`) raised 3 major + 2 minor findings; updated `design.md`, `product.md`, and `checks.json` (`d4281363f4b1`). Next: re-review (`security`, `owner`) at `d4281363f4b1`.
- 2026-12-03 specify: `owner` and `security` re-reviews at `d4281363f4b1` both returned `none found` (`closed`); all 5 prior `e11b2bcb9ef5` findings closed. Next: owner plan approval.
- 2026-12-03 design: owner approved plan (`"go ahead"` at `d4281363f4b1`); wrote `PICKS.md` keeping existing PPAC circular system for `/statistics` & portal updates; paused at design approval (`owner_needed: true`) per owner request to resume from AGY terminal.
- 2026-12-06 lock J3-L1, J4-1, J5-1, J6-1, J6-F1, J6-L1, J6/outside-data-api/retry-backoff, J6/outside-data-api/timeout, J6/outside-data-api/credential-refused, J6/outside-data-api/no-secret-leak, base/skeleton, base/secrets, base/dependencies, base/errors-visible, base/config-checked, base/data-restore, base/rollback, http-api/contract, http-api/input-validation, http-api/health, web-ui/mobile, web-ui/screen-states, web-ui/speed-budget, web-ui/slop, web-ui/copy, data-pipeline/rerun-safe, data-pipeline/crash-resume, data-pipeline/upstream-change, data-pipeline/backfill, data-pipeline/freshness-alert, data-pipeline/copy-run: Module B and quality checks written
- 2026-12-06 foundation: added `react-router` mitigation note (`DOCS/DECISIONS.md`), built Module B ingest (`ingest/stats-*.js`, `ingest/run-stats.js`, `.github/workflows/stats-ingest.yml`), fetched live PPAC `data/stats/` (`2022-04..2026-10`; verified ingest + smoke + leak + retry + workflow checks). Next: inspect OGD consumption duplicate keys (`660 -> 515`), then build Module B Backend & Frontend to clear remaining `foundation` (`base/skeleton`) and `build` checks.
- 2026-12-06 lock J6-1: Fix alphabetical sort expectation (production.json before products.json) in ingest/run-stats.test.js
- 2026-12-06 lock J6-1, J6-F1, web-ui/slop, J2-2, J5-1: Fix test bugs in stats-store, slop regex word boundary, and verify-build /statistics route
- 2026-12-06 build: confirmed PPAC consumption 145 duplicates carry identical values; built Module B backend (stats-dataset, stats-service, StatsStore, app routes), updated frontend (/statistics, Home, Playground, Docs, Status, Navbar, prerender, geo) + README/api.json/vercel.json; `wf check --needed` 36/36 exit 0 (`npm run verify` 227+114+17 + SEO 0/0 pass). Next: refresh checks on clean commit and run `wf next` into verify.
- 2026-12-06 verify: ran fresh security (deep) and multi-lens (code/reliability/product/ai-look/owner) reviews at `e731fb6`; logged 4 blocker, 5 major, 4 minor findings in `reviews.md`. Next: resolve all findings in Build and hold 1 re-review round.
- 2026-12-06 lock J6-L1, J3-1, J6-1, J2-1, J5-1, http-api/contract, web-ui/screen-states: Fix live-smoke glob isolation, docs-parity stats-service coverage, and StatisticsPage Final badge/control checks
- 2026-12-06 build: resolved all 13 verify findings (`app.js` sanitized startup error & removed `/health` field, `stats-ingest.yml` `freshness` `contents: read`, `api.json`/`example-paths.mjs`/`PlaygroundPage` `lpg` production slug, `StatisticsPage` `.chart-controls`/`.segmented`, plain `Final` text, summary below table, race fix, slice count text, `StatusPage`/`DocsPage` copy, `503 STATS_UNAVAILABLE` parity) and QA isolated `ingest-live/`. Next: commit, `wf check --needed`, and re-review round 1.
- 2026-12-06 verify: re-review round 1 at `9dcfe3a` returned `none found` across all 6 lenses; closed all `e731fb6` rows (`J3-1`, `J6-1`, `J5-1`, `web-ui/screen-states`); `npm run verify` (`227+114+18`, SEO `0/0`) and `real-data-gate.js` (`0` findings) pass; `wf next` -> `accept` (`owner_needed: true`). Next: owner result approval & release from `feat/petroleum-statistics`.
- 2026-12-07 verify: all six lenses re-reviewed at 729a839 (third round, over the cap of 2, because STATUS asked for it after the merge of main): 0 blockers, 2 majors, 5 minors open in reviews.md.
  Lead's answer to the majors, rows left open for the owner at Accept: identity.json matches the generator (`sync-identity.js --check` -> OK 1 projects, exit 0); the spec and menu links are removed on purpose (api-projects/CONVENTIONS.md, Footer and GEO rules).
  Next: owner accepts the result; DATA_GOV_API_KEY secret still missing.
- 2026-12-25 job change: fix the slow start in address-parser and petroleum, reduce my vercel usage
- 2026-12-25 tiny change: fix the slow start in address-parser and petroleum, reduce my vercel usage (parks the open change job at foundation; baseline: test exit 0, 0 failing lines; build none)

## Problems

| # | Stage found | What | Impact | Sent to stage | Status |
|---|---|---|---|---|---|
| 1 | foundation | `backend/test/stats-store.test.js:229` sets `hugeRemote.fail = null` on `meta.json` before `consumption.json` is fetched, throwing `hugeRemote.fail is not a function` | `J6-1` and `J6-F1` cannot pass for any `StatsStore` fetching `meta.json` first | foundation (qa) | closed (`wf check J6-1 J6-F1` exit 0) |
| 2 | foundation | `frontend/scripts/after-build/slop.test.mjs:29` checks `/Inter\|Space Grotesk\|Plus Jakarta Sans\|Poppins/i` without word boundaries, matching `pointer` / `pointer-events` in `index.css` | `web-ui/slop` false-positives on standard CSS `pointer` rules | foundation (qa) | closed (`wf check web-ui/slop` exit 0) |
| 3 | foundation | `frontend/scripts/after-build/verify-build.test.mjs:13` omits `/statistics` from `ROUTES`, failing `sitemap.xml` count (`10 !== 9`) after Module B adds `/statistics` | `J2-2` and `J5-1` fail whenever `/statistics` is prerendered | foundation (qa) | closed (`wf check J2-2 J5-1` exit 0) |
| 4 | verify | `ingest/stats-live-smoke.test.js` (`J6-L1` release check) sits under `ingest/**/*.test.js`, making `npm test` (`ci.yml`, `fuel-ingest.yml`, `stats-ingest.yml`, `J3-1`) fail without `DATA_GOV_API_KEY` | Blocks `code`, `reliability`, and `owner` lenses | build (qa) | closed (`ingest-live/`, `npm test` & `J3-1` exit 0) |
| 5 | verify | `frontend/scripts/docs-parity.test.mjs` checks only `fuel-service.js` instead of both `fuel-service.js` and `stats-service.js` (missing `503 STATS_UNAVAILABLE` parity) | `code` major finding; `app.js` had to duplicate error codes | build (qa) | closed (`docs-parity.test.mjs` & `contract.test.js` exit 0) |
| 6 | verify | No test asserts `StatisticsPage.jsx` avoids `StatusBadge tone="ok"` (`--petrol`) on `Final` rows | Needed to close `ai-look` blocker on `Final` badge colour | build (qa) | closed (`stats-ui.test.mjs` exit 0) |

## Usage

| Date | Stage | Role | Effort | How started | Tokens | Minutes |
|---|---|---|---|---|---|---|
| 2026-12-03 | survey | qa | standard | subagent (`qa-write`) | not reported | 3.5 |
| 2026-12-03 | specify | qa | standard | subagent (`qa-write`) | not reported | 2.8 |
| 2026-12-03 | specify | reviewer | standard | subagent (`plan-review`: `owner`) | not reported | 0.9 |
| 2026-12-03 | specify | reviewer | deep | subagent (`plan-review`: `security`) | not reported | 1.9 |
| 2026-12-03 | specify | qa | standard | subagent (`qa-write` re-edit) | not reported | 0.7 |
| 2026-12-03 | specify | reviewer | standard | subagent (`plan-review` re-review: `owner`) | not reported | 0.6 |
| 2026-12-03 | specify | reviewer | deep | subagent (`plan-review` re-review: `security`) | not reported | 0.6 |
| 2026-12-06 | foundation | qa | standard | subagent (`qa-write`, 34 test files + lock) | not reported | 4.0 |
| 2026-12-06 | foundation | qa | standard | subagent (`wf-qa`, 3 test fixes + relock 5 checks) | not reported | 1.0 |
| 2026-12-06 | verify | reviewer (`security`) | deep | subagent (`wf-reviewer`) | not reported | 6.8 |
| 2026-12-06 | verify | reviewer (`code`, `reliability`, `product`, `ai-look`, `owner`) | standard | subagent (`wf-reviewer`) | not reported | 5.0 |
| 2026-12-06 | build | qa | standard | subagent (`wf-qa`, verify blockers/majors + relock 7 checks) | not reported | 2.0 |
| 2026-12-06 | verify | reviewer (`security`, re-review) | deep | subagent (`wf-reviewer`) | not reported | 1.5 |
| 2026-12-06 | verify | reviewer (`code`, `reliability`, `product`, `ai-look`, `owner`, re-review) | light | subagent (`wf-reviewer`) | not reported | 1.5 |
| 2026-12-07 | verify | reviewer (`security`, re-review) | deep | subagent (sonnet; lens security and a v1 journey names a feature pack) | 70898 | 2.3 |
| 2026-12-07 | verify | reviewer (`code`, `reliability`, `product`, `ai-look`, `owner`, re-review) | light | subagent (haiku; reasoning low and coding low) | 91239 | 3.5 |
