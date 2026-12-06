import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterStatsRows,
  statsEmptyState,
  statsLoadingState,
  statsOfflineState,
  statsSnapshotState,
} from './stats.js';

const sampleSnapshot = {
  meta: {
    first_period: '2022-04',
    last_period: '2025-02',
    vintage: '2025-03-01',
    fetched_at: '2025-03-05T06:00:00Z',
    counts: { consumption: 1, production: 1, trade: 1, products: 2 },
  },
  latest: {
    period: '2025-02',
    consumption: [
      { period: '2025-02', year: 2025, month: 2, product_slug: 'hsd', product: 'High Speed Diesel', unit: "'000 MT", quantity_kt: 7600, provisional: true },
    ],
    production: [
      { period: '2025-02', year: 2025, month: 2, product_slug: 'hsd', product: 'High Speed Diesel', unit: "'000 MT", quantity_kt: 9900, provisional: true },
    ],
    trade: [
      { period: '2025-02', year: 2025, month: 2, trade: 'import', product_slug: 'crude-oil', product: 'Crude Oil', quantity_kt: 20200, value_inr_crore: 96000, value_usd_million: 11300, provisional: true },
    ],
  },
  products: [
    { slug: 'hsd', name: 'High Speed Diesel', series: ['consumption', 'production'] },
    { slug: 'crude-oil', name: 'Crude Oil', series: ['trade'] },
  ],
};

test('populated, loading, empty-filter, and offline API-error states preserve snapshot figures and tell the visitor what is happening', () => {
  const populated = statsSnapshotState(sampleSnapshot);
  assert.equal(populated.status, 'snapshot');
  assert.equal(populated.latest.consumption[0].provisional, true);
  assert.equal(populated.latest.consumption[0].quantity_kt, 7600);

  const loading = statsLoadingState(populated);
  assert.equal(loading.status, 'loading');
  assert.ok(loading.message && loading.message.length > 5);
  assert.equal(loading.latest.consumption[0].quantity_kt, 7600);

  const filteredEmpty = filterStatsRows(sampleSnapshot.latest.consumption, { year: '2018', product: 'hsd' });
  assert.deepEqual(filteredEmpty, []);
  const emptyInfo = statsEmptyState({ series: 'consumption', year: '2018', product: 'hsd' });
  assert.match(emptyInfo.message, /no.*record|no.*match|empty/i);

  const offline = statsOfflineState(populated, 'Could not reach the API.');
  assert.equal(offline.status, 'offline');
  assert.equal(offline.latest.consumption[0].quantity_kt, 7600, 'snapshot figures must be preserved on offline error');
  assert.match(offline.notice, /snapshot|build|unavailable|offline/i);
  assert.match(offline.error, /Could not reach/);
});
