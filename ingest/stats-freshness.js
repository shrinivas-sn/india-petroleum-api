// Freshness alarm for PPAC monthly petroleum statistics (threshold: 45 days).
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const STATS_STALE_DAYS = 45;
const DAY_MS = 86400000;

export function statsDaysBehind(meta, now = new Date()) {
  const ref = meta?.fetched_at || meta?.vintage;
  if (!ref) return Number.POSITIVE_INFINITY;
  const ts = Date.parse(ref);
  if (Number.isNaN(ts)) return Number.POSITIVE_INFINITY;
  return Math.max(0, Math.floor((now.getTime() - ts) / DAY_MS));
}

export function isStatsStale(meta, now = new Date(), { limit = STATS_STALE_DAYS } = {}) {
  return statsDaysBehind(meta, now) > limit;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = process.argv[2] || fileURLToPath(new URL('../data/stats/meta.json', import.meta.url));
  const meta = JSON.parse(readFileSync(file, 'utf8'));
  const behind = statsDaysBehind(meta);
  console.log(`stats last_period ${meta.last_period}, fetched ${behind} day(s) ago (limit ${STATS_STALE_DAYS})`);
  process.exitCode = isStatsStale(meta) ? 1 : 0;
}
