// Helpers for PPAC monthly petroleum statistics URL building and UI state transitions.

export function statsPath(basePath, params = {}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      query.set(key, String(value).trim());
    }
  }
  const qs = query.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

export function statsSnapshotState(statsSnapshot) {
  return {
    status: 'snapshot',
    meta: statsSnapshot?.meta ?? null,
    latest: statsSnapshot?.latest ?? { consumption: [], production: [], trade: [], totals: [] },
    products: statsSnapshot?.products ?? [],
    message: statsSnapshot?.meta?.last_period
      ? `Showing build snapshot statistics through ${statsSnapshot.meta.last_period}.`
      : 'Showing build snapshot statistics.',
    notice: null,
    error: null,
  };
}

export function statsLoadingState(previousState) {
  return {
    ...previousState,
    status: 'loading',
    message: 'Loading live monthly petroleum statistics from the API…',
    error: null,
  };
}

export function statsLiveState({ meta, latest, products }) {
  return {
    status: 'live',
    meta,
    latest,
    products,
    message: meta?.last_period
      ? `Live from the API: latest monthly statistics through ${meta.last_period}.`
      : 'Live from the API.',
    notice: null,
    error: null,
  };
}

export function statsOfflineState(snapshotState, errorMessage = 'Could not reach the API.') {
  const period = snapshotState?.meta?.last_period;
  return {
    ...snapshotState,
    status: 'offline',
    notice: period
      ? `API is offline. Showing snapshot statistics from the build (through ${period}).`
      : 'API is offline. Showing snapshot statistics from the last build.',
    error: errorMessage,
  };
}

export function filterStatsRows(rows = [], { product = '', year = '', month = '', from = '', to = '', trade = '' } = {}) {
  const yr = year ? Number(year) : null;
  const mo = month ? Number(month) : null;
  return rows.filter(
    (r) =>
      (!product || r.product_slug === product) &&
      (!yr || r.year === yr) &&
      (!mo || r.month === mo) &&
      (!from || r.period >= from) &&
      (!to || r.period <= to) &&
      (!trade || r.trade === trade),
  );
}

export function statsEmptyState({ series = 'statistics', product = '', year = '', month = '', from = '', to = '', trade = '' } = {}) {
  const active = [
    product && `product=${product}`,
    trade && `trade=${trade}`,
    year && `year=${year}`,
    month && `month=${month}`,
    from && `from=${from}`,
    to && `to=${to}`,
  ].filter(Boolean);
  return {
    message: active.length
      ? `No ${series} records match ${active.join(', ')}. Clear one or more filters to view available periods.`
      : `No ${series} records are available for the selected view.`,
  };
}
