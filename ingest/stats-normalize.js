// Normalizers for PPAC monthly petroleum statistics resources (consumption, production, trade).
// Strips trailing PPAC footnote markers, filters TOTAL/header/footnote rows, maps product aliases
// to canonical slugs, and merges trade metric blocks deterministically.

const MONTHS = new Map([
  ['january', 1], ['jan', 1], ['1', 1], ['01', 1],
  ['february', 2], ['feb', 2], ['2', 2], ['02', 2],
  ['march', 3], ['mar', 3], ['3', 3], ['03', 3],
  ['april', 4], ['apr', 4], ['4', 4], ['04', 4],
  ['may', 5], ['5', 5], ['05', 5],
  ['june', 6], ['jun', 6], ['6', 6], ['06', 6],
  ['july', 7], ['jul', 7], ['7', 7], ['07', 7],
  ['august', 8], ['aug', 8], ['8', 8], ['08', 8],
  ['september', 9], ['sep', 9], ['sept', 9], ['9', 9], ['09', 9],
  ['october', 10], ['oct', 10], ['10', 10],
  ['november', 11], ['nov', 11], ['11', 11],
  ['december', 12], ['dec', 12], ['12', 12],
]);

const PRODUCT_CATALOG_MAP = [
  { slug: 'crude-oil', name: 'Crude Oil', aliases: ['crude oil', 'crude'] },
  { slug: 'hsd', name: 'High Speed Diesel', aliases: ['hsd', 'high speed diesel', 'diesel'] },
  { slug: 'ms', name: 'Motor Spirit', aliases: ['ms', 'motor spirit', 'motor spirit (petrol)', 'petrol', 'mogas'] },
  { slug: 'lpg', name: 'Liquefied Petroleum Gas', aliases: ['lpg', 'liquefied petroleum gas'] },
  { slug: 'atf', name: 'Aviation Turbine Fuel', aliases: ['atf', 'aviation turbine fuel'] },
  { slug: 'sko', name: 'Superior Kerosene Oil', aliases: ['sko', 'superior kerosene oil', 'kerosene'] },
  { slug: 'naphtha', name: 'Naphtha', aliases: ['naphtha'] },
  { slug: 'fuel-oil', name: 'Fuel Oil / LSHS', aliases: ['fo', 'lshs', 'fo & lshs', 'fo/lshs', 'furnace oil', 'fuel oil', 'fuel oil / lshs', 'fo &amp; lshs'] },
  { slug: 'bitumen', name: 'Bitumen', aliases: ['bitumen'] },
  { slug: 'petcoke', name: 'Petroleum Coke', aliases: ['petcoke', 'pet coke', 'petroleum coke'] },
  { slug: 'ldo', name: 'Light Diesel Oil', aliases: ['ldo', 'light diesel oil'] },
  { slug: 'lubricants', name: 'Lubricants & Greases', aliases: ['lubricants', 'lubes', 'lubes & greases', 'lubes/greases', 'lubricants & greases', 'lubricants/greases'] },
  { slug: 'lng', name: 'Liquefied Natural Gas', aliases: ['lng', 'liquefied natural gas'] },
  { slug: 'others', name: 'Others', aliases: ['others', 'other', 'other products'] },
];

const ALIAS_TO_CANONICAL = new Map();
const SLUG_TO_NAME = new Map();
for (const entry of PRODUCT_CATALOG_MAP) {
  SLUG_TO_NAME.set(entry.slug, entry.name);
  ALIAS_TO_CANONICAL.set(entry.slug, entry);
  for (const alias of entry.aliases) {
    ALIAS_TO_CANONICAL.set(alias.toLowerCase(), entry);
  }
}

export function stripFootnoteSymbols(text) {
  const raw = String(text ?? '').trim();
  const match = /([*!#$%&^@]+)$/.exec(raw);
  if (!match) return { clean: raw, notes: '' };
  return {
    clean: raw.slice(0, match.index).trim(),
    notes: match[1],
  };
}

function getRawProduct(row) {
  return String(row?.products ?? row?.PRODUCTS ?? row?.product ?? row?.Product ?? '').trim();
}

export function isNonDataRow(row) {
  const raw = getRawProduct(row);
  if (!raw) return true;
  if (/^[*#!@$%^&]/.test(raw)) return true;
  if (/^(note|notes|source)\b\s*:?/i.test(raw)) return true;

  const { clean } = stripFootnoteSymbols(raw);
  const upper = clean.replace(/\s+/g, ' ').trim().toUpperCase();
  if (!upper) return true;
  if (
    upper.startsWith('TOTAL') ||
    upper === 'NET IMPORT' ||
    upper === 'NET EXPORT' ||
    upper === 'CRUDE OIL IMPORTS' ||
    upper === 'PRODUCT IMPORT' ||
    upper === 'PRODUCT IMPORTS' ||
    upper === 'PRODUCT EXPORT' ||
    upper === 'PRODUCT EXPORTS' ||
    upper === 'IMPORT' ||
    upper === 'EXPORT' ||
    upper === 'IMPORTS' ||
    upper === 'EXPORTS' ||
    upper === 'PRODUCTS' ||
    upper === 'IMPORT/EXPORT' ||
    upper === 'IMPORT/EXPORT OF CRUDE OIL AND PETROLEUM PRODUCTS'
  ) {
    return true;
  }
  return false;
}

export function normalizeProductSlug(name) {
  const { clean } = stripFootnoteSymbols(name);
  const key = clean
    .replace(/\(P\)\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  const hit = ALIAS_TO_CANONICAL.get(key);
  if (hit) return hit.slug;
  return key
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'unknown';
}

export function canonicalProductName(slug, fallbackClean = '') {
  return SLUG_TO_NAME.get(slug) || fallbackClean || slug;
}

function parseMonth(raw) {
  const { clean } = stripFootnoteSymbols(String(raw ?? ''));
  const key = clean.replace(/\(P\)/gi, '').trim().toLowerCase();
  const m = MONTHS.get(key);
  if (!m) throw new Error(`Invalid PPAC month value: "${clean}"`);
  return m;
}

function parseYear(raw) {
  const { clean } = stripFootnoteSymbols(String(raw ?? ''));
  const digits = clean.replace(/\(P\)/gi, '').trim();
  const year = Number(digits);
  if (!Number.isInteger(year) || year < 1990 || year > 2100) {
    throw new Error(`Invalid PPAC year value: "${digits}"`);
  }
  return year;
}

function parseNumberOrNull(raw) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  const text = String(raw).replace(/,/g, '').trim();
  if (!text || /^(na|n\/a|-|--|\*+|nil)$/i.test(text)) return null;
  const num = Number(text);
  return Number.isFinite(num) ? num : null;
}

function parseProvisional(row, notes, rawMonth, rawYear, rawName) {
  const prov = String(row?.provisional ?? row?.PROVISIONAL ?? '').trim().toLowerCase();
  if (['y', 'yes', 'true', '1', 'p', '(p)', 'provisional'].includes(prov)) return true;
  if (/\*/.test(notes) || /\*/.test(String(rawMonth ?? '')) || /\*/.test(String(rawYear ?? ''))) return true;
  if (/\(P\)\s*$/i.test(String(rawName ?? '').trim())) return true;
  return false;
}

function normalizeIsoUpdatedDate(rawUpdated, fallbackUpdated) {
  const val = String(rawUpdated || fallbackUpdated || '').trim();
  if (!val) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(val)) return val.slice(0, 10);
  const ts = Date.parse(val);
  if (!Number.isNaN(ts)) return new Date(ts).toISOString().slice(0, 10);
  return val;
}

function normalizeMonthlySeries(rawRows, updatedDate) {
  const byKey = new Map();
  for (const row of rawRows) {
    if (isNonDataRow(row)) continue;
    const rawProduct = getRawProduct(row);
    const { clean, notes } = stripFootnoteSymbols(rawProduct);
    const rawQty =
      row.quantity_000_metric_tonnes_ ??
      row.quantity_000_mt_ ??
      row.quantity ??
      row['Quantity (000 Metric Tonnes)'];
    const qty = parseNumberOrNull(rawQty);
    if (qty === null) continue;

    const rawMonth = row._month_ ?? row.month ?? row.Month;
    const rawYear = row.year ?? row.Year;
    const month = parseMonth(rawMonth);
    const year = parseYear(rawYear);
    const period = `${year}-${String(month).padStart(2, '0')}`;
    const slug = normalizeProductSlug(clean);
    const cleanWithoutP = clean.replace(/\(P\)\s*$/i, '').trim();

    byKey.set(`${period}|${slug}`, {
      period,
      year,
      month,
      product_slug: slug,
      product: canonicalProductName(slug, cleanWithoutP),
      source_product: rawProduct,
      unit: "'000 MT",
      quantity_kt: qty,
      provisional: parseProvisional(row, notes, rawMonth, rawYear, rawProduct),
      updated_date: normalizeIsoUpdatedDate(row.updated_date ?? row.date_updated, updatedDate),
    });
  }

  return [...byKey.values()].sort((a, b) =>
    a.period.localeCompare(b.period) || a.product_slug.localeCompare(b.product_slug),
  );
}

export function normalizeConsumption(rawRows, updatedDate = '') {
  return normalizeMonthlySeries(rawRows, updatedDate);
}

export function normalizeProduction(rawRows, updatedDate = '') {
  return normalizeMonthlySeries(rawRows, updatedDate);
}

function parseExplicitDirection(row) {
  const val = String(row?.import_export ?? row?.TRADE ?? row?.trade ?? '').trim().toLowerCase();
  if (val.startsWith('imp')) return 'import';
  if (val.startsWith('exp')) return 'export';
  return null;
}

function classifyTotalMetric(cleanUpper, unitText) {
  const unitLower = String(unitText || '').toLowerCase();
  const suffix = unitLower.includes('crore')
    ? 'inr_crore'
    : unitLower.includes('dollar') || unitLower.includes('us$') || unitLower.includes('usd')
      ? 'usd_million'
      : 'kt';
  const base = cleanUpper
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `${base}_${suffix}`;
}

export function normalizeTrade(rawRows, updatedDate = '') {
  const byKey = new Map();
  const totalsByKey = new Map();

  let currentPeriod = '';
  let currentMetric = '';
  let inferredTrade = 'import';

  for (const row of rawRows) {
    const rawProduct = getRawProduct(row);
    if (!rawProduct) continue;

    const { clean, notes } = stripFootnoteSymbols(rawProduct);
    const cleanUpper = clean.replace(/\s+/g, ' ').trim().toUpperCase();

    // Footnote-only rows
    if (/^[*#!@$%^&]/.test(rawProduct) || /^(NOTE|NOTES|SOURCE)\b\s*:?/i.test(cleanUpper)) {
      continue;
    }

    const rawMonth = row._month_ ?? row.month ?? row.Month;
    const rawYear = row.year ?? row.Year;
    if (rawMonth === undefined || rawYear === undefined) continue;

    const month = parseMonth(rawMonth);
    const year = parseYear(rawYear);
    const period = `${year}-${String(month).padStart(2, '0')}`;

    // Identify active metric on long/wide format
    const unitField = String(row.unit ?? '').trim();
    const wideQty = parseNumberOrNull(row['Quantity (000 Metric Tonnes)']);
    const wideInr = parseNumberOrNull(row['Value in Rupees (Crore)']);
    const wideUsd = parseNumberOrNull(row['Value in Dollars (Million US dollar)']);
    const rowMetric = unitField || (wideQty !== null ? 'kt' : wideInr !== null ? 'inr' : wideUsd !== null ? 'usd' : '');

    if (period !== currentPeriod || (rowMetric && rowMetric !== currentMetric)) {
      currentPeriod = period;
      currentMetric = rowMetric;
      inferredTrade = 'import';
    }

    const explicit = parseExplicitDirection(row);
    const isTotal = cleanUpper.startsWith('TOTAL') || cleanUpper === 'NET IMPORT' || cleanUpper === 'NET EXPORT';

    if (isTotal) {
      if (unitField) {
        const val = parseNumberOrNull(row.value);
        if (val !== null) {
          const metric = classifyTotalMetric(cleanUpper, unitField);
          totalsByKey.set(`${period}|${metric}`, { period, year, month, metric, value: val });
        }
      } else {
        for (const [val, uLabel] of [
          [wideQty, 'kt'],
          [wideInr, 'crore'],
          [wideUsd, 'usd'],
        ]) {
          if (val !== null) {
            const metric = classifyTotalMetric(cleanUpper, uLabel);
            totalsByKey.set(`${period}|${metric}`, { period, year, month, metric, value: val });
          }
        }
      }

      if (cleanUpper.includes('TOTAL IMPORT') || cleanUpper === 'TOTAL PRODUCT IMPORT') {
        inferredTrade = 'export';
      } else if (cleanUpper.includes('NET IMPORT') || cleanUpper.includes('TOTAL EXPORT')) {
        inferredTrade = 'import';
      }
      continue;
    }

    if (isNonDataRow(row)) {
      // Section header like CRUDE OIL IMPORTS or subtotal PRODUCT IMPORT* / PRODUCT EXPORT*
      if (cleanUpper.includes('EXPORT')) inferredTrade = 'export';
      else if (cleanUpper.includes('IMPORT')) inferredTrade = 'import';
      continue;
    }

    const trade = explicit ?? inferredTrade;
    const slug = normalizeProductSlug(clean);
    const cleanWithoutP = clean.replace(/\(P\)\s*$/i, '').trim();
    const key = `${period}|${trade}|${slug}`;

    const entry = byKey.get(key) ?? {
      period,
      year,
      month,
      trade,
      product_slug: slug,
      product: canonicalProductName(slug, cleanWithoutP),
      source_product: rawProduct,
      quantity_kt: null,
      value_inr_crore: null,
      value_usd_million: null,
      provisional: false,
      updated_date: normalizeIsoUpdatedDate(row.updated_date ?? row.date_updated, updatedDate),
      notes: '',
    };

    if (parseProvisional(row, notes, rawMonth, rawYear, rawProduct)) {
      entry.provisional = true;
    }
    if (notes) {
      for (const ch of notes) {
        if (!entry.notes.includes(ch)) entry.notes += ch;
      }
    }

    if (unitField) {
      const val = parseNumberOrNull(row.value);
      if (val !== null) {
        const u = unitField.toLowerCase();
        if (u.includes('crore') || u === 'rs' || u === 'inr') entry.value_inr_crore = val;
        else if (u.includes('dollar') || u.includes('us$') || u.includes('usd')) entry.value_usd_million = val;
        else entry.quantity_kt = val;
      }
    } else {
      if (wideQty !== null) entry.quantity_kt = wideQty;
      if (wideInr !== null) entry.value_inr_crore = wideInr;
      if (wideUsd !== null) entry.value_usd_million = wideUsd;
    }

    if (entry.quantity_kt !== null || entry.value_inr_crore !== null || entry.value_usd_million !== null) {
      byKey.set(key, entry);
    }
  }

  const records = [...byKey.values()].sort(
    (a, b) =>
      a.period.localeCompare(b.period) ||
      a.trade.localeCompare(b.trade) ||
      a.product_slug.localeCompare(b.product_slug),
  );
  const totals = [...totalsByKey.values()].sort(
    (a, b) => a.period.localeCompare(b.period) || a.metric.localeCompare(b.metric),
  );

  return { records, totals };
}

export function buildProductsCatalog({ consumption = [], production = [], trade = [] }) {
  const map = new Map();
  const add = (seriesName, rec) => {
    const slug = rec.product_slug;
    const item = map.get(slug) ?? {
      slug,
      name: rec.product || canonicalProductName(slug),
      series: new Set(),
      aliases: new Set(),
    };
    item.series.add(seriesName);
    if (rec.source_product) {
      const { clean } = stripFootnoteSymbols(rec.source_product);
      if (clean) item.aliases.add(clean);
      item.aliases.add(rec.source_product);
    }
    map.set(slug, item);
  };

  for (const r of consumption) add('consumption', r);
  for (const r of production) add('production', r);
  for (const r of trade) add('trade', r);

  return [...map.values()]
    .map((item) => ({
      slug: item.slug,
      name: item.name,
      series: [...item.series].sort(),
      aliases: [...item.aliases].sort(),
    }))
    .sort((a, b) => a.slug.localeCompare(b.slug));
}
