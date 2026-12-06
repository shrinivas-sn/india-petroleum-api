// What the Docs page documents. docs-parity.test.mjs checks this list against the routes the
// backend registers, so the page cannot describe an endpoint that does not exist.
// `example` names an entry in snapshot.examples: a real answer captured at build time.

const CITY_PARAM = {
  name: 'city',
  type: 'delhi | mumbai | chennai | kolkata',
  required: false,
  description: 'Limit the answer to one city. Left out, all four cities are returned. Any other value is a 404 UNKNOWN_CITY that lists the valid ones.',
};
const FUEL_PARAM = {
  name: 'fuel',
  type: 'petrol | diesel',
  required: false,
  description: 'Limit the answer to one fuel. Left out, both fuels are returned. Any other value is a 404 UNKNOWN_FUEL that lists the valid ones.',
};
const PRODUCT_PARAM = {
  name: 'product',
  type: 'product slug (see /v1/products)',
  required: false,
  description: 'Filter by canonical product slug such as hsd, ms, lpg, atf, or crude-oil. Unknown slugs return 404 UNKNOWN_PRODUCT.',
};
const YEAR_PARAM = {
  name: 'year',
  type: 'YYYY',
  required: false,
  description: 'Filter to a single calendar year (e.g. 2025). Invalid values return 400 INVALID_YEAR.',
};
const MONTH_PARAM = {
  name: 'month',
  type: '1..12',
  required: false,
  description: 'Filter to a single calendar month (1 to 12). Invalid values return 400 INVALID_MONTH.',
};
const PERIOD_FROM_PARAM = {
  name: 'from',
  type: 'YYYY-MM',
  required: false,
  description: 'Start month inclusive in YYYY-MM form (e.g. 2024-01). Invalid values return 400 INVALID_PERIOD.',
};
const PERIOD_TO_PARAM = {
  name: 'to',
  type: 'YYYY-MM',
  required: false,
  description: 'End month inclusive in YYYY-MM form (e.g. 2025-12). Invalid values or from > to return 400 INVALID_PERIOD.',
};

export const ENDPOINTS = [
  {
    id: 'latest',
    path: '/v1/prices/latest',
    title: 'Newest prices',
    summary: 'The newest day in the stored data: all four cities, petrol and diesel.',
    params: [],
    exampleKey: 'latest',
  },
  {
    id: 'prices',
    path: '/v1/prices',
    title: 'Prices over a date range',
    summary: 'One row per calendar day between from and to, both included. Every day has a row, including days on which no price moved.',
    params: [
      { name: 'from', type: 'YYYY-MM-DD', required: true, description: 'First day. Dates before 2017-06-16 have no rows.' },
      { name: 'to', type: 'YYYY-MM-DD', required: true, description: 'Last day. The range may span at most 3,660 days.' },
      CITY_PARAM,
      FUEL_PARAM,
    ],
    example: '/v1/prices?from=2017-06-16&to=2017-06-22',
    exampleKey: 'range',
  },
  {
    id: 'changes',
    path: '/v1/prices/changes',
    title: 'Price changes',
    summary: 'Only the moves: one row for each date on which a price changed, with the price before and after.',
    params: [
      { name: 'from', type: 'YYYY-MM-DD', required: false, description: 'First day. Defaults to 365 days before to.' },
      { name: 'to', type: 'YYYY-MM-DD', required: false, description: 'Last day. Defaults to the newest date in the data.' },
      CITY_PARAM,
      FUEL_PARAM,
    ],
    exampleKey: 'changes',
  },
  {
    id: 'cities',
    path: '/v1/cities',
    title: 'Cities',
    summary: 'The four cities the table covers, with the slug to use in the city parameter.',
    params: [],
    exampleKey: 'cities',
  },
  {
    id: 'consumption',
    path: '/v1/consumption',
    title: 'Monthly consumption',
    summary: "Monthly petroleum product consumption in India in '000 MT, normalized from PPAC records since April 2022.",
    params: [PRODUCT_PARAM, YEAR_PARAM, MONTH_PARAM, PERIOD_FROM_PARAM, PERIOD_TO_PARAM],
    exampleKey: 'consumption',
  },
  {
    id: 'production',
    path: '/v1/production',
    title: 'Monthly production',
    summary: "Monthly refinery and crude oil production in '000 MT, normalized from PPAC records since April 2022.",
    params: [PRODUCT_PARAM, YEAR_PARAM, MONTH_PARAM, PERIOD_FROM_PARAM, PERIOD_TO_PARAM],
    exampleKey: 'production',
  },
  {
    id: 'trade',
    path: '/v1/trade',
    title: 'Monthly imports and exports',
    summary: "Monthly crude oil and petroleum product imports and exports in '000 MT, Rs crore, and US$ million.",
    params: [
      {
        name: 'trade',
        type: 'import | export',
        required: false,
        description: 'Filter to import or export flows. Any other value returns 404 UNKNOWN_TRADE.',
      },
      PRODUCT_PARAM,
      YEAR_PARAM,
      MONTH_PARAM,
      PERIOD_FROM_PARAM,
      PERIOD_TO_PARAM,
    ],
    exampleKey: 'trade',
  },
  {
    id: 'products',
    path: '/v1/products',
    title: 'Product catalogue',
    summary: 'Canonical product slugs, display names, covered series, and PPAC source aliases.',
    params: [
      {
        name: 'series',
        type: 'consumption | production | trade',
        required: false,
        description: 'Limit to products present in a specific statistics series. Unknown values return 404 UNKNOWN_SERIES.',
      },
    ],
    exampleKey: 'products',
  },
  {
    id: 'stats-latest',
    path: '/v1/stats/latest',
    title: 'Latest monthly statistics',
    summary: 'The most recent available month for consumption, production, and trade in one response.',
    params: [],
    exampleKey: 'statsLatest',
  },
  {
    id: 'meta',
    path: '/v1/meta',
    title: 'Data provenance and freshness',
    summary: 'Where the stored fuel and statistics datasets came from and how current each feed is.',
    params: [],
    exampleKey: 'meta',
  },
  {
    id: 'health',
    path: '/health',
    title: 'Health',
    summary: 'Returns 200 with the API name, fuel coverage, statistics summary and endpoint list while the service is up. Never cached.',
    params: [],
    exampleKey: 'health',
  },
];

export const ERRORS = [
  ['400', 'MISSING_PARAM', 'A required parameter is missing. The message names it.'],
  ['400', 'INVALID_DATE', 'from or to is not a real calendar date in YYYY-MM-DD form.'],
  ['400', 'INVALID_RANGE', 'from is after to.'],
  ['400', 'RANGE_TOO_LARGE', 'The range spans more than 3,660 days. Ask for several ranges.'],
  ['400', 'INVALID_YEAR', 'year is not a four-digit year between 1990 and 2100.'],
  ['400', 'INVALID_MONTH', 'month is not a whole number between 1 and 12.'],
  ['400', 'INVALID_PERIOD', 'from or to is not a valid YYYY-MM period, or from is after to.'],
  ['404', 'UNKNOWN_CITY', 'city is not one of the four slugs. valid_values lists them.'],
  ['404', 'UNKNOWN_FUEL', 'fuel is not petrol or diesel. valid_values lists them.'],
  ['404', 'UNKNOWN_PRODUCT', 'product is not a known canonical product slug. valid_values lists them.'],
  ['404', 'UNKNOWN_TRADE', 'trade is not import or export. valid_values lists them.'],
  ['404', 'UNKNOWN_SERIES', 'series is not consumption, production, or trade. valid_values lists them.'],
  ['404', 'NOT_FOUND', 'No such route.'],
  ['429', 'RATE_LIMITED', 'More than 100 requests from one IP address in 15 minutes on one server instance.'],
  ['500', 'INTERNAL_ERROR', 'An unexpected failure on the server.'],
  ['503', 'STATS_UNAVAILABLE', 'Monthly statistics dataset is unavailable on disk.'],
];
