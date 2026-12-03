# Design Picks — India Petroleum API (Module B)

Stack: react, vite, plain-css (`frontend/src/index.css`)
Constraints source: DOCS/PRODUCT (record) -> `DOCS/PRODUCT/product.md`, `DOCS/PRODUCT/design.md`
Working context: Adding `/statistics` page and extending `/`, `/playground`, `/docs`, `/status` for Module B while keeping existing Module A pages intact on branch `feat/petroleum-statistics`.

## spacing
Picked: Existing PPAC circular spacing scale — `frontend/src/index.css` (`--space-1` through `--space-8`: `4, 8, 12, 16, 24, 32, 48, 64` px; `--gutter: 16px` mobile / `24px` desktop)
Source: existing project (`frontend/src/index.css`, checked 2026-12-03)
Code: `frontend/src/index.css`
License: MIT (project repo `LICENSE`, checked 2026-12-03)
Access: free
Stack: plain-css
Motion: none
Fit check: 2026-12-03 vs `DOCS/PRODUCT/product.md`, `DOCS/PRODUCT/design.md` — clean (all padding, margins, and gaps use values from `4, 8, 12, 16, 24, 32, 48, 64` px)
Picked by: owner (existing system kept per "without breaking whatever is good")

## palette
Picked: Existing PPAC price circular palette — `frontend/src/index.css` (`--paper: #f4f1e8`, `--sheet: #fbf9f3`, `--shade: #e9e4d5`, `--ink: #16201b`, `--muted: #56605a`, `--rule: #d5cfbe`, `--petrol: #064e3b`, `--diesel: #b8480a`, `--warn: #8a5a00`, `--danger: #9b1c1c`, `--focus: #1d4e9e`)
Source: existing project (`frontend/src/index.css`, checked 2026-12-03)
Code: `frontend/src/index.css`
License: MIT (project repo `LICENSE`, checked 2026-12-03)
Access: free
Stack: plain-css
Motion: none
Fit check: 2026-12-03 vs `DOCS/PRODUCT/product.md`, `DOCS/PRODUCT/design.md` — clean (one meaning per colour: `--petrol` `#064e3b` is link/action colour; `--warn` `#8a5a00` for provisional/stale badges; `--danger` `#9b1c1c` for error notices; light theme only)
Picked by: owner (existing system kept)

## typography
Picked: Existing circular font stack — `Source Serif 4` headings, `IBM Plex Sans` body, `IBM Plex Mono` tabular numerals (`frontend/src/index.css`)
Source: existing project (`frontend/src/index.css`, checked 2026-12-03)
Code: `frontend/src/index.css`
License: MIT (project repo `LICENSE`, checked 2026-12-03)
Access: free
Stack: plain-css
Motion: none
Fit check: 2026-12-03 vs `DOCS/PRODUCT/product.md`, `DOCS/PRODUCT/design.md` — clean
Picked by: owner (existing system kept)

## layout
Picked: Direct-to-data `/statistics` layout — Latest Monthly Snapshot board + series/year/product filter bar at top of `#main` (before explanatory notes), plus a compact summary block on `/` linking to `/statistics`
Source: existing project (`frontend/src/pages/HomePage.jsx`, `frontend/src/pages/PlaygroundPage.jsx`, checked 2026-12-03)
Code: `frontend/src/pages/StatisticsPage.jsx`
License: MIT (project repo `LICENSE`, checked 2026-12-03)
Access: free
Stack: react, plain-css
Motion: none
Fit check: 2026-12-03 vs `DOCS/PRODUCT/product.md`, `DOCS/PRODUCT/design.md` — clean (result of `J5` — latest monthly consumption, production, and trade figures — is visible immediately at `390px` phone width without scrolling past hero prose; no centred hero stack, no card grid, no eyebrow labels)
Picked by: owner (existing system kept)

## navigation
Picked: Existing `Navbar` top horizontal bar (`frontend/src/components/Navbar.jsx`) adding `/statistics` (`Statistics`) link with real `<NavLink>`
Source: existing project (`frontend/src/components/Navbar.jsx`, checked 2026-12-03)
Code: `frontend/src/components/Navbar.jsx`
License: MIT (project repo `LICENSE`, checked 2026-12-03)
Access: free
Stack: react, plain-css
Motion: none
Fit check: 2026-12-03 vs `DOCS/PRODUCT/product.md`, `DOCS/PRODUCT/design.md` — clean (real URL route `/statistics`, zero in-memory tab replacement for page routes)
Picked by: owner (existing system kept)

## tables-and-lists
Picked: Existing `.table-scroll` horizontal scroll container with `.data` tabular-numeral table + `.facts` definition list (`frontend/src/index.css`)
Source: existing project (`frontend/src/index.css`, `frontend/src/components/PlaygroundResult.jsx`, checked 2026-12-03)
Code: `frontend/src/index.css`
License: MIT (project repo `LICENSE`, checked 2026-12-03)
Access: free
Stack: react, plain-css
Motion: none
Fit check: 2026-12-03 vs `DOCS/PRODUCT/product.md`, `DOCS/PRODUCT/design.md` — clean (tables scroll inside `.table-scroll` at `390px` mobile width with 0px page overflow)
Picked by: owner (existing system kept)

## forms-and-inputs
Picked: Existing `.query` compact filter bar (`<select>` + `<input>` + `.button`) in `/statistics` and `/playground` (`frontend/src/pages/PlaygroundPage.jsx`)
Source: existing project (`frontend/src/pages/PlaygroundPage.jsx`, checked 2026-12-03)
Code: `frontend/src/pages/PlaygroundPage.jsx`
License: MIT (project repo `LICENSE`, checked 2026-12-03)
Access: free
Stack: react, plain-css
Motion: none
Fit check: 2026-12-03 vs `DOCS/PRODUCT/product.md`, `DOCS/PRODUCT/design.md` — clean (44px+ tap targets, `URLSearchParams` encoding)
Picked by: owner (existing system kept)

## empty-loading-and-error-states
Picked: Existing `DataBanner`, `StatusBadge`, `.notice--error` (`role="alert"`), and snapshot-first fallback state (`frontend/src/components/DataBanner.jsx`, `StatusBadge.jsx`, `lib/live.jsx`)
Source: existing project (`frontend/src/components/DataBanner.jsx`, `frontend/src/components/StatusBadge.jsx`, checked 2026-12-03)
Code: `frontend/src/components/StatusBadge.jsx`
License: MIT (project repo `LICENSE`, checked 2026-12-03)
Access: free
Stack: react, plain-css
Motion: none
Fit check: 2026-12-03 vs `DOCS/PRODUCT/product.md`, `DOCS/PRODUCT/design.md` — clean (shows snapshot figures on offline/failed API, explicit empty-filter state, and provisional badge for recent months)
Picked by: owner (existing system kept)

## motion
Picked: `none` — static circular look with at most `120ms` link/button colour transitions, disabled under `prefers-reduced-motion` (`frontend/src/index.css`)
Source: existing project (`frontend/src/index.css`, `DOCS/DECISIONS.md`, checked 2026-12-03)
Code: `frontend/src/index.css`
License: MIT (project repo `LICENSE`, checked 2026-12-03)
Access: free
Stack: plain-css
Motion: none — static circular aesthetic; at most 120ms colour transition, disabled under prefers-reduced-motion and on mobile touch
Fit check: 2026-12-03 vs `DOCS/PRODUCT/product.md`, `DOCS/PRODUCT/design.md` — clean
Picked by: owner (existing system kept)
