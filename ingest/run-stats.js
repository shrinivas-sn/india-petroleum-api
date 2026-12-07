// Entrypoint for PPAC monthly petroleum statistics ingestion.
// Fetches all 3 resources from data.gov.in, normalizes and validates deterministically,
// stages outputs in a temp folder, and atomically writes data/stats/*.json only on full success.
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { fetchAllResourceRecords, PAGE_LIMIT, PPAC_RESOURCES, sanitizeSecret, StatsAuthError } from './stats-client.js';
import { buildProductsCatalog, normalizeConsumption, normalizeProduction, normalizeTrade } from './stats-normalize.js';
import { validateStatsOutput } from './stats-validate.js';

const DEFAULT_OUT_DIR = fileURLToPath(new URL('../data/stats', import.meta.url));
const ATTRIBUTION = 'Petroleum Planning & Analysis Cell (PPAC), Ministry of Petroleum and Natural Gas, Government of India';

function minMaxPeriod(lists) {
  let first = '9999-99';
  let last = '0000-00';
  for (const list of lists) {
    for (const r of list) {
      if (r.period < first) first = r.period;
      if (r.period > last) last = r.period;
    }
  }
  return { first, last };
}

function writeAtomicBundle(outDir, files) {
  mkdirSync(outDir, { recursive: true });
  const stageDir = mkdtempSync(join(dirname(outDir), '.stats-stage-'));
  try {
    for (const [name, obj] of Object.entries(files)) {
      writeFileSync(join(stageDir, name), `${JSON.stringify(obj, null, 2)}\n`, 'utf8');
    }
    for (const name of Object.keys(files)) {
      renameSync(join(stageDir, name), join(outDir, name));
    }
  } finally {
    rmSync(stageDir, { recursive: true, force: true });
  }
}

export async function runStats({
  apiKey = process.env.DATA_GOV_API_KEY,
  outDir = DEFAULT_OUT_DIR,
  dryRun = false,
  limit = PAGE_LIMIT,
  baseUrl,
  relayUrl = (process.env.DATA_GOV_RELAY_URL || '').trim(),
  relaySecret = process.env.INGEST_RELAY_SECRET,
  timeoutMs = 15000,
  maxAttempts = 4,
  baseDelayMs = 250,
  fetchFn = globalThis.fetch,
  sleepFn,
  now = new Date(),
} = {}) {
  const key = typeof apiKey === 'string' ? apiKey.trim() : '';
  if (!key) {
    return {
      code: 2,
      error: 'Missing DATA_GOV_API_KEY environment variable',
      summary: 'Aborted: DATA_GOV_API_KEY not configured',
      report: 'Set DATA_GOV_API_KEY in environment variables or repository secrets before running stats ingest.',
    };
  }

  try {
    const common = { apiKey: key, limit, baseUrl, relayUrl, relaySecret, timeoutMs, maxAttempts, baseDelayMs, fetchFn, ...(sleepFn ? { sleepFn } : {}) };
    const consRaw = await fetchAllResourceRecords({ ...common, resourceId: PPAC_RESOURCES.consumption });
    const prodRaw = await fetchAllResourceRecords({ ...common, resourceId: PPAC_RESOURCES.production });
    const tradeRaw = await fetchAllResourceRecords({ ...common, resourceId: PPAC_RESOURCES.trade });

    const consumptionRecords = normalizeConsumption(consRaw.records, consRaw.updated_date);
    const productionRecords = normalizeProduction(prodRaw.records, prodRaw.updated_date);
    const tradeNorm = normalizeTrade(tradeRaw.records, tradeRaw.updated_date);
    const productList = buildProductsCatalog({
      consumption: consumptionRecords,
      production: productionRecords,
      trade: tradeNorm.records,
    });

    const vintages = [consRaw.updated_date, prodRaw.updated_date, tradeRaw.updated_date]
      .filter(Boolean)
      .map((v) => String(v).slice(0, 10))
      .sort();
    const vintage = vintages.at(-1) || now.toISOString().slice(0, 10);
    const { first, last } = minMaxPeriod([consumptionRecords, productionRecords, tradeNorm.records]);

    const bundle = {
      consumption: { records: consumptionRecords },
      production: { records: productionRecords },
      trade: { records: tradeNorm.records, totals: tradeNorm.totals },
      products: { products: productList },
      meta: {
        source: 'PPAC',
        attribution: ATTRIBUTION,
        source_url: 'https://api.data.gov.in/',
        fetched_at: now.toISOString(),
        vintage,
        first_period: first,
        last_period: last,
        counts: {
          consumption: consumptionRecords.length,
          production: productionRecords.length,
          trade: tradeNorm.records.length,
          products: productList.length,
        },
        resources: { ...PPAC_RESOURCES },
      },
    };

    validateStatsOutput(bundle);

    if (!dryRun) {
      writeAtomicBundle(outDir, {
        'consumption.json': bundle.consumption,
        'production.json': bundle.production,
        'trade.json': bundle.trade,
        'products.json': bundle.products,
        'meta.json': bundle.meta,
      });
    }

    const counts = bundle.meta.counts;
    return {
      code: 0,
      error: null,
      counts,
      summary: `PPAC statistics ${dryRun ? '(dry-run) ' : ''}ready: ${first}..${last} (consumption=${counts.consumption}, production=${counts.production}, trade=${counts.trade}, products=${counts.products})`,
      report: 'All 3 PPAC resources fetched, normalized, and validated.',
    };
  } catch (err) {
    const safeMsg = sanitizeSecret(err?.message || String(err), key);
    const code = err instanceof StatsAuthError ? 2 : 1;
    return {
      code,
      error: safeMsg,
      summary: `PPAC stats ingest failed (exit ${code}): ${safeMsg}`,
      report: safeMsg,
    };
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dryRun = process.argv.includes('--dry-run');
  const result = await runStats({ dryRun });
  if (result.code === 0) {
    console.log(result.summary);
  } else {
    console.error(result.summary);
  }
  process.exitCode = result.code;
}
