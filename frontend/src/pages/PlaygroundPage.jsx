import { useEffect, useRef, useState } from 'react';
import CodeSnippet from '../components/CodeSnippet';
import JsonViewer from '../components/JsonViewer';
import PlaygroundResult from '../components/PlaygroundResult';
import snapshot from '../generated/snapshot.json';
import { ApiError, apiGet, pricesPath } from '../lib/api';
import { useLiveData } from '../lib/live';
import { exampleWindow, windowFor } from '../lib/range';
import { CITIES, FUELS } from '../lib/series';
import { useOrigin } from '../lib/site';

// Every window is counted back from the newest day the API reports, never typed in.
const defaultFields = (last) => ({ city: 'delhi', fuel: '', ...exampleWindow(last, 30) });
const presetsFor = (first, last) => [
  { label: 'Delhi, last 30 days', fields: defaultFields(last) },
  { label: 'All four cities, last 7 days', fields: { city: '', fuel: '', ...exampleWindow(last, 7) } },
  { label: 'Delhi petrol, last 12 months', fields: { city: 'delhi', fuel: 'petrol', ...windowFor('1y', first, last) } },
];

const STATS_ENDPOINTS = [
  { value: '/v1/consumption', label: 'Consumption (/v1/consumption)' },
  { value: '/v1/production', label: 'Production (/v1/production)' },
  { value: '/v1/trade', label: 'Trade (/v1/trade)' },
  { value: '/v1/products', label: 'Products (/v1/products)' },
  { value: '/v1/stats/latest', label: 'Latest summary (/v1/stats/latest)' },
];

function buildStatsRequestPath(fields) {
  const params = new URLSearchParams();
  if (fields.endpoint === '/v1/stats/latest') return fields.endpoint;
  if (fields.endpoint === '/v1/products') {
    if (fields.series) params.set('series', fields.series);
  } else {
    if (fields.endpoint === '/v1/trade' && fields.trade) params.set('trade', fields.trade);
    if (fields.product) params.set('product', fields.product);
    if (fields.year) params.set('year', fields.year);
    if (fields.month) params.set('month', fields.month);
    if (fields.from) params.set('from', fields.from);
    if (fields.to) params.set('to', fields.to);
  }
  const qs = params.toString();
  return qs ? `${fields.endpoint}?${qs}` : fields.endpoint;
}

// What the page shows until the API has answered: the real answer for the default request, captured at build time.
const FIRST_PAINT = {
  path: snapshot.examples.playground.path,
  body: snapshot.examples.playground.body,
  ms: null,
};

const FIRST_STATS_PAINT = {
  path: snapshot.examples.consumption?.path || '/v1/consumption?product=hsd',
  body: snapshot.examples.consumption?.body || { success: true, data: [], meta: {} },
  ms: null,
};

export default function PlaygroundPage() {
  const origin = useOrigin();
  const { state } = useLiveData();
  const { first_date: first, last_date: last } = state.meta;
  const [mode, setMode] = useState('prices');
  const [fields, setFields] = useState(() => defaultFields(last));
  const [result, setResult] = useState(FIRST_PAINT);
  const [statsFields, setStatsFields] = useState({
    endpoint: '/v1/consumption',
    product: 'lpg',
    trade: '',
    series: '',
    year: last.slice(0, 4),
    month: '',
    from: '',
    to: '',
  });
  const [statsResult, setStatsResult] = useState(FIRST_STATS_PAINT);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const controller = useRef(null);
  const edited = useRef(false);

  const statsProducts = snapshot.statistics?.products || [];

  useEffect(() => () => controller.current?.abort(), []);

  async function run(next, { auto = false } = {}) {
    setError(null);
    if (!next.from || !next.to) {
      setError({ code: 'MISSING_PARAM', message: 'Choose both a first and a last date.' });
      return;
    }
    if (next.from > next.to) {
      setError({ code: 'INVALID_RANGE', message: `The first date (${next.from}) is after the last date (${next.to}).` });
      return;
    }
    controller.current?.abort();
    controller.current = new AbortController();
    setLoading(true);
    const path = pricesPath(next);
    try {
      const { body, ms } = await apiGet(path, { signal: controller.current.signal });
      setResult({ path, body, ms });
    } catch (failure) {
      if (failure.name === 'AbortError') return;
      if (auto) return;
      const apiError = failure instanceof ApiError ? failure : new ApiError(failure.message);
      setError({
        code: apiError.code,
        message:
          apiError.retryAfterSeconds && apiError.status === 429
            ? `${apiError.message} Try again in ${apiError.retryAfterSeconds} seconds.`
            : apiError.message,
      });
    } finally {
      setLoading(false);
    }
  }

  async function runStatsQuery(nextStats) {
    setError(null);
    controller.current?.abort();
    controller.current = new AbortController();
    setLoading(true);
    const path = buildStatsRequestPath(nextStats);
    try {
      const { body, ms } = await apiGet(path, { signal: controller.current.signal });
      setStatsResult({ path, body, ms });
    } catch (failure) {
      if (failure.name === 'AbortError') return;
      const apiError = failure instanceof ApiError ? failure : new ApiError(failure.message);
      setError({
        code: apiError.code,
        message:
          apiError.retryAfterSeconds && apiError.status === 429
            ? `${apiError.message} Try again in ${apiError.retryAfterSeconds} seconds.`
            : apiError.message,
      });
    } finally {
      setLoading(false);
    }
  }

  // Until the visitor changes a field, the form follows the newest day: it loads the live answer on arrival,
  // and again if the API reports a newer day than the build knew about.
  useEffect(() => {
    if (edited.current) return;
    const next = defaultFields(last);
    setFields(next);
    run(next, { auto: true });
  }, [last]);

  const set = (name) => (event) => {
    edited.current = true;
    setFields((current) => ({ ...current, [name]: event.target.value }));
  };

  const setStatField = (name) => (event) => {
    setStatsFields((current) => ({ ...current, [name]: event.target.value }));
  };

  const applyPreset = (preset) => {
    edited.current = true;
    setFields(preset.fields);
    run(preset.fields);
  };

  return (
    <div className="wrap section playground">
      <div className="playground__head">
        <h1>Playground</h1>
        <p className="measure">
          Switch between daily retail fuel prices (<code>/v1/prices</code>) and monthly petroleum statistics (
          <code>/v1/consumption</code>, <code>/v1/production</code>, <code>/v1/trade</code>, <code>/v1/products</code>).
          Requests go to this site&rsquo;s own API.
        </p>
      </div>

      <div className="chart-controls">
        <div className="segmented" role="group" aria-label="Dataset mode">
          <button
            type="button"
            aria-pressed={mode === 'prices'}
            onClick={() => {
              setError(null);
              setMode('prices');
            }}
          >
            Retail fuel prices
          </button>
          <button
            type="button"
            aria-pressed={mode === 'statistics'}
            onClick={() => {
              setError(null);
              setMode('statistics');
            }}
          >
            Monthly statistics
          </button>
        </div>
      </div>

      {mode === 'prices' ? (
        <>
          <form
            className="query"
            onSubmit={(event) => {
              event.preventDefault();
              run(fields);
            }}
          >
            <label>
              City
              <select value={fields.city} onChange={set('city')} autoComplete="off">
                <option value="">All four</option>
                {CITIES.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Fuel
              <select value={fields.fuel} onChange={set('fuel')} autoComplete="off">
                <option value="">Petrol and diesel</option>
                {FUELS.map((f) => (
                  <option key={f.slug} value={f.slug}>
                    {f.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              From
              <input type="date" value={fields.from} min={first} max={last} onChange={set('from')} autoComplete="off" required />
            </label>
            <label>
              To
              <input type="date" value={fields.to} min={first} max={last} onChange={set('to')} autoComplete="off" required />
            </label>
            <button type="submit" className="button" disabled={loading}>
              {loading ? 'Running…' : 'Run request'}
            </button>
          </form>

          <p className="presets">
            Examples:{' '}
            {presetsFor(first, last).map((preset) => (
              <button key={preset.label} type="button" className="text-button" onClick={() => applyPreset(preset)}>
                {preset.label}
              </button>
            ))}
          </p>

          {error && (
            <p className="notice notice--error" role="alert">
              <strong>{error.code}</strong> {error.message}
            </p>
          )}

          <PlaygroundResult result={result} loading={loading} first={first} last={last} origin={origin} />
        </>
      ) : (
        <>
          <form
            className="query"
            onSubmit={(event) => {
              event.preventDefault();
              runStatsQuery(statsFields);
            }}
          >
            <label>
              Endpoint
              <select value={statsFields.endpoint} onChange={setStatField('endpoint')} autoComplete="off">
                {STATS_ENDPOINTS.map((ep) => (
                  <option key={ep.value} value={ep.value}>
                    {ep.label}
                  </option>
                ))}
              </select>
            </label>

            {(statsFields.endpoint === '/v1/consumption' ||
              statsFields.endpoint === '/v1/production' ||
              statsFields.endpoint === '/v1/trade') && (
              <>
                <label>
                  Product
                  <select value={statsFields.product} onChange={setStatField('product')} autoComplete="off">
                    <option value="">All products</option>
                    {statsProducts.map((p) => (
                      <option key={p.slug} value={p.slug}>
                        {p.name} ({p.slug})
                      </option>
                    ))}
                  </select>
                </label>
                {statsFields.endpoint === '/v1/trade' && (
                  <label>
                    Trade
                    <select value={statsFields.trade} onChange={setStatField('trade')} autoComplete="off">
                      <option value="">Both</option>
                      <option value="import">import</option>
                      <option value="export">export</option>
                    </select>
                  </label>
                )}
                <label>
                  Year
                  <input type="text" value={statsFields.year} placeholder="2025" onChange={setStatField('year')} autoComplete="off" />
                </label>
                <label>
                  Month
                  <select value={statsFields.month} onChange={setStatField('month')} autoComplete="off">
                    <option value="">All months</option>
                    {Array.from({ length: 12 }, (_, i) => (
                      <option key={i + 1} value={String(i + 1)}>
                        {i + 1}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  From (YYYY-MM)
                  <input type="text" value={statsFields.from} placeholder="2024-01" onChange={setStatField('from')} autoComplete="off" />
                </label>
                <label>
                  To (YYYY-MM)
                  <input type="text" value={statsFields.to} placeholder="2025-12" onChange={setStatField('to')} autoComplete="off" />
                </label>
              </>
            )}

            {statsFields.endpoint === '/v1/products' && (
              <label>
                Series
                <select value={statsFields.series} onChange={setStatField('series')} autoComplete="off">
                  <option value="">All series</option>
                  <option value="consumption">consumption</option>
                  <option value="production">production</option>
                  <option value="trade">trade</option>
                </select>
              </label>
            )}

            <button type="submit" className="button" disabled={loading}>
              {loading ? 'Running…' : 'Run request'}
            </button>
          </form>

          {error && (
            <p className="notice notice--error" role="alert">
              <strong>{error.code}</strong> {error.message}
            </p>
          )}

          <section aria-busy={loading} aria-label="Statistics result">
            <h2 className="results-title">Result</h2>
            <p className="request-line">
              <code>GET {statsResult.path}</code>
              <span className="muted">
                {statsResult.ms === null ? ' captured when the site was built' : ` ${statsResult.ms} ms`}
              </span>
            </p>
            <div className="stack">
              <CodeSnippet label="curl" text={`curl "${origin}${statsResult.path}"`} />
              <JsonViewer value={statsResult.body} label="JSON response" maxLines={32} />
            </div>
          </section>
        </>
      )}
    </div>
  );
}
