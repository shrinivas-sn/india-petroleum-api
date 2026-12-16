// Client for PPAC monthly petroleum statistics hosted on data.gov.in (OGD Platform India).
// Enforces HTTPS, disables redirects so DATA_GOV_API_KEY is never forwarded, bounds every request
// with AbortController timeouts, and redacts credentials from all errors.

export const DEFAULT_BASE_URL = 'https://api.data.gov.in/resource';

export const PPAC_RESOURCES = {
  consumption: '7b624b4a-1456-4945-80d0-dfb5e40ddcff',
  production: '8b75d7c2-814b-4eb2-9698-c96d69e5f128',
  trade: '518e560e-7fa7-4f5b-8aed-3b90323ed965',
};

// More rows than any of the three tables has, so each comes in one request. data.gov.in does not keep
// one row order between requests: on 2026-12-08 pages of 500 gave 524 to 538 of the 660 consumption rows.
export const PAGE_LIMIT = 10000;

export class StatsAuthError extends Error {
  constructor(message) {
    super(message);
    this.name = 'StatsAuthError';
    this.code = 2;
  }
}

export function sanitizeSecret(text, secret = '') {
  let out = String(text ?? '');
  if (secret && secret.length > 0) {
    out = out.split(secret).join('[REDACTED]');
    try {
      const encoded = encodeURIComponent(secret);
      if (encoded !== secret) out = out.split(encoded).join('[REDACTED]');
    } catch {
      // ignore malformed secret encoding
    }
  }
  return out.replace(/([?&])api-key=[^&\s'"`)]+/gi, '$1[REDACTED]').replace(/api-key=[^&\s'"`)]+/gi, '[REDACTED]');
}

function assertSafeHttpsBaseUrl(baseUrl) {
  let parsed;
  try {
    parsed = new URL(baseUrl);
  } catch {
    throw new Error('data.gov.in baseUrl must be a valid https URL');
  }
  if (parsed.protocol !== 'https:' || !parsed.hostname) {
    throw new Error('data.gov.in baseUrl must use https');
  }
  return baseUrl.replace(/\/+$/, '');
}

// Where one page comes from: data.gov.in itself, or the relay (api/data-gov.js) when its address is set.
function buildRequest({ resourceId, key, offset, limit, baseUrl, relayUrl, relaySecret }) {
  if (!relayUrl) {
    const url = `${assertSafeHttpsBaseUrl(baseUrl)}/${encodeURIComponent(resourceId)}?api-key=${encodeURIComponent(key)}&format=json&offset=${offset}&limit=${limit}`;
    return { url, headers: { Accept: 'application/json' } };
  }
  if (!relaySecret) throw new StatsAuthError('DATA_GOV_RELAY_URL is set but INGEST_RELAY_SECRET is missing');
  const url = `${assertSafeHttpsBaseUrl(relayUrl)}?resource=${encodeURIComponent(resourceId)}&offset=${offset}&limit=${limit}`;
  return { url, headers: { Accept: 'application/json', Authorization: `Bearer ${relaySecret}`, 'x-data-gov-api-key': key } };
}

export async function fetchResourcePage({
  resourceId,
  apiKey = process.env.DATA_GOV_API_KEY,
  offset = 0,
  limit = 100,
  baseUrl = DEFAULT_BASE_URL,
  relayUrl = '',
  relaySecret = '',
  timeoutMs = 15000,
  fetchFn = globalThis.fetch,
} = {}) {
  const key = typeof apiKey === 'string' ? apiKey.trim() : '';
  if (!key) {
    throw new StatsAuthError('Missing DATA_GOV_API_KEY environment variable');
  }
  if (!resourceId || typeof resourceId !== 'string') {
    throw new Error('PPAC resourceId is required');
  }

  const secret = String(relaySecret ?? '').trim();
  const { url, headers } = buildRequest({ resourceId, key, offset, limit, baseUrl, relayUrl, relaySecret: secret });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let res;
  try {
    res = await fetchFn(url, {
      redirect: 'error',
      signal: controller.signal,
      headers,
    });
  } catch (err) {
    if (err?.name === 'AbortError' || /abort/i.test(String(err?.message))) {
      const e = new Error(`data.gov.in request aborted after ${timeoutMs}ms timeout`);
      e.retryable = true;
      throw e;
    }
    // "fetch failed" alone hides the reason; the network error's code is in `cause`.
    const cause = err?.cause?.code ? ` (${err.cause.code})` : '';
    const e = new Error(sanitizeSecret(sanitizeSecret(`${err?.message || 'Upstream fetch failed'}${cause}`, key), secret));
    e.retryable = true;
    throw e;
  } finally {
    clearTimeout(timer);
  }

  if (relayUrl && res.status === 401) {
    throw new StatsAuthError('INGEST_RELAY_SECRET refused by the relay (HTTP 401)');
  }
  if (res.status === 401 || res.status === 403) {
    throw new StatsAuthError(`DATA_GOV_API_KEY rejected by data.gov.in (HTTP ${res.status})`);
  }

  if (!res.ok) {
    const err = new Error(`data.gov.in${relayUrl ? ' relay' : ''} HTTP ${res.status} for resource ${resourceId}`);
    err.status = res.status;
    err.retryable = res.status === 429 || res.status >= 500;
    throw err;
  }

  let payload;
  try {
    if (typeof res.json === 'function') {
      payload = await res.json();
    } else {
      payload = JSON.parse(await res.text());
    }
  } catch (err) {
    throw new Error(`Invalid JSON from data.gov.in resource ${resourceId}: ${sanitizeSecret(err?.message, key)}`);
  }

  if (!payload || !Array.isArray(payload.records)) {
    throw new Error(`Unexpected response structure from data.gov.in resource ${resourceId}: missing records array`);
  }

  const hasTotal = payload.total !== undefined && payload.total !== null && String(payload.total).trim() !== '';
  const parsedTotal = hasTotal ? Number(payload.total) : NaN;
  return {
    records: payload.records,
    total: Number.isFinite(parsedTotal) && parsedTotal >= 0 ? parsedTotal : payload.records.length,
    updated_date: payload.updated_date || payload.date_updated || null,
  };
}

export async function fetchAllResourceRecords({
  resourceId,
  apiKey = process.env.DATA_GOV_API_KEY,
  limit = PAGE_LIMIT,
  baseUrl = DEFAULT_BASE_URL,
  relayUrl = '',
  relaySecret = '',
  timeoutMs = 15000,
  maxAttempts = 4,
  baseDelayMs = 250,
  fetchFn = globalThis.fetch,
  sleepFn = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  randomFn = Math.random,
} = {}) {
  const key = typeof apiKey === 'string' ? apiKey.trim() : '';
  if (!key) {
    throw new StatsAuthError('Missing DATA_GOV_API_KEY environment variable');
  }
  assertSafeHttpsBaseUrl(baseUrl);

  const records = [];
  let offset = 0;
  let total = null;
  let updatedDate = null;

  for (;;) {
    let page = null;
    let lastErr = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        page = await fetchResourcePage({
          resourceId,
          apiKey: key,
          offset,
          limit,
          baseUrl,
          relayUrl,
          relaySecret,
          timeoutMs,
          fetchFn,
        });
        break;
      } catch (err) {
        if (err instanceof StatsAuthError || /must use https/i.test(String(err?.message))) {
          throw err;
        }
        lastErr = err;
        const canRetry = err?.retryable !== false && attempt < maxAttempts;
        if (!canRetry) {
          throw new Error(sanitizeSecret(err?.message || `Failed after ${attempt} attempts`, key));
        }
        const jitter = 1 + Math.max(0, Math.min(0.25, randomFn() * 0.25));
        const waitMs = Math.max(1, Math.round(baseDelayMs * (2 ** (attempt - 1)) * jitter));
        await sleepFn(waitMs);
      }
    }

    if (!page) {
      throw new Error(sanitizeSecret(lastErr?.message || `Failed fetching resource ${resourceId}`, key));
    }

    if (page.updated_date && (!updatedDate || page.updated_date > updatedDate)) {
      updatedDate = page.updated_date;
    }
    if (total === null) {
      total = page.total;
    }

    records.push(...page.records);
    if (page.records.length === 0 || records.length >= total || page.records.length < limit) {
      break;
    }
    offset += page.records.length;
  }

  const distinct = new Set(records.map((row) => JSON.stringify(row))).size;
  if (distinct < total) {
    throw new Error(`Incomplete data.gov.in resource ${resourceId}: ${distinct} of ${total} rows`);
  }

  return {
    records,
    total: total ?? records.length,
    updated_date: updatedDate,
  };
}
