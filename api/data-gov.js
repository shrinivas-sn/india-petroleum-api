// Relay for ingest/run-stats.js. GitHub's runners could not connect to api.data.gov.in, so the
// monthly job asks this function, which runs in Mumbai (vercel.json `regions`). It is not part of the
// public API: it needs INGEST_RELAY_SECRET, and it fetches only the three PPAC resources. The
// data.gov.in key arrives in a header from the job and is not stored here.
import { createHash, timingSafeEqual } from 'node:crypto';
import { DEFAULT_BASE_URL, PPAC_RESOURCES } from '../ingest/stats-client.js';

const UPSTREAM_TIMEOUT_MS = 12000;
const MAX_LIMIT = 1000;
const RESOURCES = new Set(Object.values(PPAC_RESOURCES));

const digest = (text) => createHash('sha256').update(text).digest();
const wholeNumber = (value) => (typeof value === 'string' && /^\d{1,7}$/.test(value) ? Number(value) : null);

export function createRelay({
  getSecret = () => process.env.INGEST_RELAY_SECRET,
  fetchFn = (...args) => globalThis.fetch(...args),
  log = console.error,
} = {}) {
  return async function relay(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    const refuse = (status, code, message) => res.status(status).json({ success: false, error: { code, message } });

    if (req.method !== 'GET') return refuse(405, 'METHOD_NOT_ALLOWED', 'Only GET is allowed.');
    const secret = (getSecret() || '').trim();
    if (!secret) return refuse(503, 'RELAY_NOT_CONFIGURED', 'The relay has no secret set.');
    const auth = req.headers?.authorization;
    if (typeof auth !== 'string' || !timingSafeEqual(digest(auth), digest(`Bearer ${secret}`))) {
      return refuse(401, 'UNAUTHORIZED', 'Missing or wrong relay secret.');
    }

    const header = req.headers['x-data-gov-api-key'];
    const key = typeof header === 'string' ? header.trim() : '';
    if (!key) return refuse(400, 'MISSING_API_KEY', 'Header x-data-gov-api-key is required.');
    const { resource } = req.query ?? {};
    if (typeof resource !== 'string' || !RESOURCES.has(resource)) return refuse(400, 'INVALID_RESOURCE', 'Unknown resource.');
    const offset = wholeNumber(req.query.offset);
    const limit = wholeNumber(req.query.limit);
    if (offset === null || limit === null || limit < 1 || limit > MAX_LIMIT) {
      return refuse(400, 'INVALID_PAGE', `offset must be a whole number and limit 1 to ${MAX_LIMIT}.`);
    }

    const url = new URL(`${DEFAULT_BASE_URL}/${resource}`);
    url.search = new URLSearchParams({ 'api-key': key, format: 'json', offset: String(offset), limit: String(limit) });
    try {
      const upstream = await fetchFn(url.href, {
        redirect: 'error',
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
        headers: { Accept: 'application/json' },
      });
      if (upstream.status === 401 || upstream.status === 403) return refuse(403, 'KEY_REFUSED', 'data.gov.in refused the key.');
      if (upstream.status === 429) return refuse(429, 'UPSTREAM_BUSY', 'data.gov.in is limiting requests.');
      if (!upstream.ok) return refuse(502, 'UPSTREAM_ERROR', `data.gov.in answered HTTP ${upstream.status}.`);
      return res.status(200).json(await upstream.json());
    } catch (err) {
      // Only the error's kind is logged: its message can hold the URL, and the URL holds the key.
      const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError';
      log(`data-gov relay failed: ${err?.cause?.code || err?.name || 'unknown'}`);
      return timedOut
        ? refuse(504, 'UPSTREAM_TIMEOUT', 'data.gov.in did not answer in time.')
        : refuse(502, 'UPSTREAM_UNREACHABLE', 'data.gov.in could not be read.');
    }
  };
}

export default createRelay();
