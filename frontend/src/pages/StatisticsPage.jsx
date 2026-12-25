import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import StatusBadge from '../components/StatusBadge';
import { PPAC_TERMS_URL } from '../content/site';
import snapshot from '../generated/snapshot.json';
import { apiGet } from '../lib/api';
import { formatCount, formatDateTime, formatMonthYear } from '../lib/format';
import {
  filterStatsRows,
  statsEmptyState,
  statsLoadingState,
  statsOfflineState,
  statsPath,
  statsSnapshotState,
} from '../lib/stats';

const SERIES_TABS = [
  ['consumption', 'Consumption'],
  ['production', 'Production'],
  ['trade', 'Imports & exports'],
];

const INITIAL_STATS = statsSnapshotState(snapshot.statistics);
const MAX_DISPLAY_ROWS = 120;

function formatNumber(val) {
  if (val === null || val === undefined) return '—';
  return Number(val).toLocaleString('en-IN', { maximumFractionDigits: 2 });
}

export default function StatisticsPage() {
  const [series, setSeries] = useState('consumption');
  const [product, setProduct] = useState('');
  const [year, setYear] = useState('');
  const [trade, setTrade] = useState('');
  const [catalog, setCatalog] = useState({
    meta: INITIAL_STATS.meta,
    latest: INITIAL_STATS.latest,
    products: INITIAL_STATS.products,
  });
  const [statusState, setStatusState] = useState(INITIAL_STATS);
  const [rows, setRows] = useState(() => INITIAL_STATS.latest.consumption || []);
  const controllerRef = useRef(null);

  const products = catalog.products || [];
  const seriesProducts = products.filter((p) => p.series.includes(series));
  const meta = catalog.meta;

  const years = [];
  if (meta?.first_period && meta?.last_period) {
    const startY = Number(meta.first_period.slice(0, 4));
    const endY = Number(meta.last_period.slice(0, 4));
    for (let y = endY; y >= startY; y -= 1) years.push(String(y));
  }

  useEffect(() => {
    const ctrl = new AbortController();
    (async () => {
      try {
        const [latestRes, metaRes, prodRes] = await Promise.all([
          apiGet('/v1/stats/latest', { signal: ctrl.signal }),
          apiGet('/v1/meta', { signal: ctrl.signal }),
          apiGet('/v1/products', { signal: ctrl.signal }),
        ]);
        const nextMeta = metaRes.body?.data?.statistics || INITIAL_STATS.meta;
        const nextLatest = latestRes.body?.data || INITIAL_STATS.latest;
        const nextProducts = prodRes.body?.data || INITIAL_STATS.products;
        setCatalog({ meta: nextMeta, latest: nextLatest, products: nextProducts });
        setStatusState((prev) =>
          prev.status === 'loading'
            ? prev
            : {
                ...prev,
                status: 'live',
                meta: nextMeta,
                latest: nextLatest,
                products: nextProducts,
                notice: null,
                error: null,
              },
        );
      } catch (err) {
        if (err.name === 'AbortError') return;
        setStatusState((prev) => statsOfflineState(prev, err.message));
      }
    })();
    return () => ctrl.abort();
  }, []);

  useEffect(() => {
    controllerRef.current?.abort();
    const hasFilter = Boolean(product || year || (series === 'trade' && trade));
    if (!hasFilter) {
      setRows(catalog.latest?.[series] || []);
      return;
    }

    const ctrl = new AbortController();
    controllerRef.current = ctrl;
    setStatusState((prev) => statsLoadingState(prev));
    const path = statsPath(`/v1/${series}`, {
      product,
      year,
      trade: series === 'trade' ? trade : '',
    });

    (async () => {
      try {
        const res = await apiGet(path, { signal: ctrl.signal });
        setRows(res.body?.data || []);
        setStatusState((prev) => ({
          ...prev,
          status: 'live',
          notice: null,
          error: null,
          message: `Showing ${formatCount(res.body?.data?.length || 0)} ${series} rows from ${path}.`,
        }));
      } catch (err) {
        if (err.name === 'AbortError') return;
        const fallback = filterStatsRows(catalog.latest?.[series] || [], {
          product,
          year,
          trade: series === 'trade' ? trade : '',
        });
        setRows(fallback);
        setStatusState((prev) => statsOfflineState(prev, err.message));
      }
    })();

    return () => ctrl.abort();
  }, [series, product, year, trade, catalog.latest]);

  const emptyInfo = rows.length === 0 ? statsEmptyState({ series, product, year, trade }) : null;
  const activePeriod = catalog.latest?.periods?.[series] || meta?.last_period;
  const shownRows = rows.slice(0, MAX_DISPLAY_ROWS);

  return (
    <div className="wrap section">
      <h1>Monthly petroleum statistics</h1>
      <p className="measure">
        Official monthly India petroleum consumption, refinery production, and crude or product imports and exports from{' '}
        {'Petroleum Planning & Analysis Cell (PPAC)'} via data.gov.in ({meta?.first_period} to {meta?.last_period}).
        Quantities are in thousand metric tonnes (<code className="unit-code">&apos;000 MT</code>); trade values are in{' '}
        <code className="unit-code">Rs crore</code> and <code className="unit-code">US$ million</code>.
      </p>

      {statusState.notice && (
        <p className="notice notice--warn" role="status">
          <strong>Snapshot fallback</strong> {statusState.notice} ({statusState.error})
        </p>
      )}

      <div className="chart-controls">
        <div className="segmented" role="group" aria-label="Statistics series">
          {SERIES_TABS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={series === id}
              onClick={() => {
                setSeries(id);
                setProduct('');
                setTrade('');
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <form
        className="query"
        onSubmit={(event) => event.preventDefault()}
        aria-label="Filter statistics"
      >
        <label>
          Product
          <select value={product} onChange={(e) => setProduct(e.target.value)} autoComplete="off">
            <option value="">All products</option>
            {seriesProducts.map((p) => (
              <option key={p.slug} value={p.slug}>
                {p.name}
              </option>
            ))}
          </select>
        </label>

        <label>
          Year
          <select value={year} onChange={(e) => setYear(e.target.value)} autoComplete="off">
            <option value="">Latest month ({activePeriod ? formatMonthYear(activePeriod) : 'latest'})</option>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>

        {series === 'trade' && (
          <label>
            Direction
            <select value={trade} onChange={(e) => setTrade(e.target.value)} autoComplete="off">
              <option value="">Imports and exports</option>
              <option value="import">Imports only</option>
              <option value="export">Exports only</option>
            </select>
          </label>
        )}

        {(product || year || trade) && (
          <button
            type="button"
            className="text-button"
            onClick={() => {
              setProduct('');
              setYear('');
              setTrade('');
            }}
          >
            Reset filters
          </button>
        )}
      </form>

      <p className="muted" role="status">
        {statusState.status === 'loading'
          ? statusState.message
          : rows.length > MAX_DISPLAY_ROWS
            ? `Showing ${formatCount(shownRows.length)} of ${formatCount(rows.length)} matching records — filter by product or year to narrow.`
            : `${formatCount(rows.length)} records shown.`}
      </p>

      {emptyInfo ? (
        <p className="notice" role="status">
          {emptyInfo.message}
        </p>
      ) : (
        <div className="table-scroll" role="region" aria-label={`PPAC monthly ${series} statistics`} tabIndex={0}>
          <table className="data">
            <thead>
              <tr>
                <th scope="col">Period</th>
                {series === 'trade' && <th scope="col">Direction</th>}
                <th scope="col">Product</th>
                <th scope="col" className="num">Quantity (&apos;000 MT)</th>
                {series === 'trade' && (
                  <>
                    <th scope="col" className="num">Value (Rs crore)</th>
                    <th scope="col" className="num">Value (US$ million)</th>
                  </>
                )}
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {shownRows.map((row) => (
                <tr key={`${row.period}-${row.trade || series}-${row.product_slug}`}>
                  <td>{formatMonthYear(row.period)}</td>
                  {series === 'trade' && <td>{row.trade}</td>}
                  <td>
                    {row.product} <span className="muted">({row.source_product})</span>
                  </td>
                  <td className="num">{formatNumber(row.quantity_kt)}</td>
                  {series === 'trade' && (
                    <>
                      <td className="num">{formatNumber(row.value_inr_crore)}</td>
                      <td className="num">{formatNumber(row.value_usd_million)}</td>
                    </>
                  )}
                  <td>
                    {row.provisional ? (
                      <StatusBadge tone="warn">Provisional</StatusBadge>
                    ) : (
                      <span className="muted">Final</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2>Dataset summary</h2>
      <dl className="facts">
        <div>
          <dt>Consumption rows</dt>
          <dd>{formatCount(meta?.counts?.consumption ?? 0)}</dd>
        </div>
        <div>
          <dt>Production rows</dt>
          <dd>{formatCount(meta?.counts?.production ?? 0)}</dd>
        </div>
        <div>
          <dt>Trade rows</dt>
          <dd>{formatCount(meta?.counts?.trade ?? 0)}</dd>
        </div>
        <div>
          <dt>Dataset vintage</dt>
          <dd>
            {meta?.vintage || '—'}
            {meta?.fetched_at && (
              <span className="muted"> · fetched {formatDateTime(meta.fetched_at)}</span>
            )}
          </dd>
        </div>
      </dl>

      <p className="measure muted">
        {meta?.attribution}. Reused under PPAC{' '}
        <a href={PPAC_TERMS_URL} rel="noopener noreferrer">
          terms
        </a>
        . Query these endpoints directly in the <Link to="/playground">playground</Link> or read the{' '}
        <Link to="/docs#consumption">API documentation</Link>.
      </p>
    </div>
  );
}
