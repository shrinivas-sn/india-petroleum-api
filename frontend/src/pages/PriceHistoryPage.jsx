import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import CodeSnippet from '../components/CodeSnippet';
import historyData from '../generated/petrol-price-history.json';
import { formatChange, formatDate } from '../lib/format';
import { CITY_SLUGS, FUEL_SLUGS, cityName, fuelName } from '../lib/series';
import { useOrigin } from '../lib/site';

function summarizeByYear(items, city, fuel) {
  const byYear = new Map();
  for (const row of items) {
    const year = row.date.slice(0, 4);
    if (!byYear.has(year)) byYear.set(year, row);
  }
  const out = [];
  let prev = null;
  for (const [year, row] of byYear) {
    const price = row[fuel]?.[city];
    if (typeof price !== 'number') continue;
    const change = prev !== null ? Math.round((price - prev) * 100) / 100 : null;
    out.push({ year, date: row.date, price, change });
    prev = price;
  }
  return out;
}

export default function PriceHistoryPage() {
  const origin = useOrigin();
  const [city, setCity] = useState('delhi');
  const [fuel, setFuel] = useState('petrol');
  const [liveSeries, setLiveSeries] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const abortRef = useRef(null);

  const fallback = historyData.series[city]?.[fuel] || historyData.series.delhi.petrol;
  const rows = liveSeries?.rows || fallback.rows;
  const latest = liveSeries?.latest || fallback.latest;
  const lastDate = latest?.date || historyData.meta.last_date;

  useEffect(() => {
    if (city === 'delhi' && fuel === 'petrol') {
      setLiveSeries(null);
      setError('');
      return undefined;
    }
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLoading(true);
    setError('');
    const url = `/v1/prices?city=${encodeURIComponent(city)}&fuel=${encodeURIComponent(fuel)}&from=${encodeURIComponent(historyData.meta.first_date)}&to=${encodeURIComponent(historyData.meta.last_date)}`;
    fetch(url, { signal: ctrl.signal })
      .then((res) => res.json())
      .then((json) => {
        if (ctrl.signal.aborted) return;
        if (!json.success || !Array.isArray(json.data) || json.data.length === 0) {
          setError(json?.error?.message || 'Could not load price history.');
          return;
        }
        const computed = summarizeByYear(json.data, city, fuel);
        const lastItem = json.data[json.data.length - 1];
        setLiveSeries({
          rows: computed,
          latest: { date: json.meta?.coverage?.last_date || lastItem.date, price: lastItem[fuel]?.[city] },
        });
      })
      .catch((err) => {
        if (err.name !== 'AbortError') setError(err.message || 'Failed to load live history.');
      })
      .finally(() => {
        if (abortRef.current === ctrl) setLoading(false);
      });
    return () => ctrl.abort();
  }, [city, fuel]);

  const svgPoints = useMemo(() => {
    const pts = [...rows, ...(latest ? [{ year: 'Latest', date: latest.date, price: latest.price }] : [])];
    if (pts.length < 2) return { path: '', min: 0, max: 0 };
    const prices = pts.map((p) => p.price);
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    const span = max - min || 1;
    const width = 640;
    const height = 180;
    const padX = 24;
    const padY = 20;
    const coords = pts.map((p, i) => {
      const x = padX + (i / (pts.length - 1)) * (width - padX * 2);
      const y = height - padY - ((p.price - min) / span) * (height - padY * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    return { path: `M ${coords.join(' L ')}`, min, max };
  }, [rows, latest]);

  return (
    <>
      <section className="wrap hero">
        <div className="hero__text">
          <h1>Petrol and diesel price history in India (four metros)</h1>
          <p className="lede">
            Year-by-year {fuelName(fuel).toLowerCase()} prices in {cityName(city)} from{' '}
            {formatDate(historyData.meta.first_date)} to {formatDate(lastDate)}. Latest {cityName(city)}{' '}
            {fuelName(fuel).toLowerCase()} price on {formatDate(lastDate)}: ₹{Number(latest?.price).toFixed(2)} per litre.
            Only Delhi, Mumbai, Chennai and Kolkata are served; other cities are not included.
          </p>
          <p className="muted">Source: {historyData.meta.attribution}.</p>
        </div>
      </section>

      <section className="wrap section">
        <div className="control-bar" style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
          <label>
            <span>City</span>
            <select
              aria-label="City"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              style={{ minHeight: '44px' }}
            >
              {CITY_SLUGS.map((c) => (
                <option key={c} value={c}>
                  {cityName(c)}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Fuel</span>
            <select
              aria-label="Fuel"
              value={fuel}
              onChange={(e) => setFuel(e.target.value)}
              style={{ minHeight: '44px' }}
            >
              {FUEL_SLUGS.map((f) => (
                <option key={f} value={f}>
                  {fuelName(f)}
                </option>
              ))}
            </select>
          </label>
        </div>

        {loading && <p className="muted">Loading {cityName(city)} {fuelName(fuel).toLowerCase()} series…</p>}
        {error && <p role="alert">{error}</p>}

        {svgPoints.path && (
          <figure style={{ marginBottom: '24px' }}>
            <svg
              role="img"
              aria-label={`${cityName(city)} ${fuelName(fuel)} yearly price trend from ${historyData.meta.first_date} to ${lastDate}`}
              viewBox="0 0 640 180"
              style={{ width: '100%', maxWidth: '640px', height: 'auto', display: 'block' }}
            >
              <path d={svgPoints.path} fill="none" stroke="currentColor" strokeWidth="2.5" />
            </svg>
            <figcaption className="muted">
              Range: ₹{svgPoints.min.toFixed(2)} to ₹{svgPoints.max.toFixed(2)} per litre ({cityName(city)}, {fuelName(fuel)}).
            </figcaption>
          </figure>
        )}

        <h2>
          {cityName(city)} {fuelName(fuel).toLowerCase()} price on first available date each year
        </h2>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Year</th>
                <th>Date</th>
                <th>Price (INR/L)</th>
                <th>Change vs prior year</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.year}>
                  <td>{r.year}</td>
                  <td>{formatDate(r.date)}</td>
                  <td>₹{r.price.toFixed(2)}</td>
                  <td>{r.change !== null ? formatChange(r.change) : '—'}</td>
                </tr>
              ))}
              {latest && (
                <tr>
                  <td>Latest</td>
                  <td>{formatDate(latest.date)}</td>
                  <td>₹{Number(latest.price).toFixed(2)}</td>
                  <td>—</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="wrap section">
        <h2>Use this as an API</h2>
        <p className="measure">Query daily metro fuel prices by city, fuel, and date range over keyless JSON.</p>
        <CodeSnippet
          label="Example curl"
          code={`curl "${origin}/v1/prices?city=${city}&fuel=${fuel}&from=${historyData.meta.first_date}&to=${historyData.meta.last_date}"`}
        />
        <p>
          <Link to="/docs">Read /v1/prices documentation</Link>
        </p>
      </section>
    </>
  );
}
