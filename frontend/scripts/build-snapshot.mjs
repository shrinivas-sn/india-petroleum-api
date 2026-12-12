// Writes src/generated/snapshot.json from the stored data and from the real API's own answers.
// Run by every build, so prerendered pages carry the numbers the API will return.
//   node scripts/build-snapshot.mjs
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../../backend/src/app.js';
import { DEFAULT_DATA_DIR } from '../../backend/src/fuel-service.js';
import { StatsService } from '../../backend/src/stats-service.js';
import { examplePaths } from './example-paths.mjs';
import { buildSnapshot } from './snapshot.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const outFile = path.join(here, '..', 'src', 'generated', 'snapshot.json');

const readJson = (name) => JSON.parse(fs.readFileSync(path.join(DEFAULT_DATA_DIR, name), 'utf8'));

async function collectExamples(meta) {
  const { app } = createApp({ rateLimit: false, quiet: true });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const examples = {};
    for (const [key, route] of Object.entries(examplePaths(meta))) {
      const res = await fetch(base + route);
      examples[key] = { path: route, status: res.status, body: await res.json() };
    }
    return examples;
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

export async function writeSnapshot() {
  const days = readJson('daily.json').days;
  const moves = readJson('changes.json').changes;
  const meta = readJson('meta.json');
  const statsService = new StatsService();
  const statistics = {
    meta: statsService.meta,
    latest: statsService.latest(),
    products: statsService.products,
  };
  const snapshot = buildSnapshot({ days, moves, meta, examples: await collectExamples(meta), statistics });
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, `${JSON.stringify(snapshot)}\n`);

  const cities = ['delhi', 'mumbai', 'chennai', 'kolkata'];
  const fuels = ['petrol', 'diesel'];
  const round2 = (n) => Math.round(n * 100) / 100;
  const series = {};
  for (const city of cities) {
    series[city] = {};
    for (const fuel of fuels) {
      const byYear = new Map();
      for (const d of days) {
        const y = d.date.slice(0, 4);
        if (!byYear.has(y)) byYear.set(y, d);
      }
      const rows = [];
      let prev = null;
      for (const [year, day] of byYear) {
        const price = day[fuel][city];
        const change = prev !== null ? round2(price - prev) : null;
        rows.push({ year, date: day.date, price, change });
        prev = price;
      }
      const lastDay = days[days.length - 1];
      series[city][fuel] = {
        rows,
        latest: { date: lastDay.date, price: lastDay[fuel][city] },
      };
    }
  }
  const historyOutFile = path.join(here, '..', 'src', 'generated', 'petrol-price-history.json');
  fs.writeFileSync(
    historyOutFile,
    `${JSON.stringify({
      meta: {
        first_date: meta.first_date,
        last_date: meta.last_date,
        day_count: meta.day_count,
        attribution: meta.attribution,
        source_posted_date: meta.source_posted_date,
      },
      series,
    })}\n`,
  );
  return snapshot;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const snapshot = await writeSnapshot();
  console.log(
    `[snapshot] ${snapshot.meta.day_count} days, ${snapshot.meta.first_date} to ${snapshot.meta.last_date}, ` +
      `${Object.keys(snapshot.examples).length} API examples -> ${path.relative(process.cwd(), outFile)}`,
  );
}
