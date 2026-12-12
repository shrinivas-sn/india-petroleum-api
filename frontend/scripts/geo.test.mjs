import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GUIDES } from '../src/content/guidesData.js';
import {
  buildBreadcrumbListJsonLd,
  buildLlmsFullTxt,
  buildLlmsTxt,
  buildOpenApiSpec,
  buildTechArticleJsonLd,
  buildWebApiGraph,
  stripHtml,
} from './geo.mjs';

const projectDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(fs.readFileSync(path.join(projectDir, '..', 'api.json'), 'utf8'));

test('buildLlmsTxt includes title, guides, openapi link, and every api route', () => {
  const txt = buildLlmsTxt({ manifest, guides: GUIDES, portalUrl: manifest.deploy.portal_url });
  assert.ok(txt.startsWith(`# ${manifest.name}\n`));
  assert.ok(txt.includes(`${manifest.deploy.portal_url}/openapi.json`));
  for (const r of manifest.routes.filter((x) => x.kind === 'api')) {
    assert.ok(txt.includes(r.path), `missing route ${r.path}`);
  }
  for (const g of GUIDES) {
    assert.ok(txt.includes(`/guides/${g.id}`), `missing guide ${g.id}`);
  }
});

test('buildLlmsFullTxt includes stripped docs and guide sections', () => {
  const txt = buildLlmsFullTxt({
    manifest,
    guides: GUIDES,
    portalUrl: manifest.deploy.portal_url,
    docsBody: stripHtml('<h1>Docs</h1><p>PPAC fuel prices</p>'),
    guideBodies: GUIDES.map((g) => ({ id: g.id, title: g.title, text: g.summary })),
  });
  assert.ok(txt.includes('## Documentation Page (/docs)'));
  assert.ok(txt.includes('PPAC fuel prices'));
});

test('buildOpenApiSpec emits OpenAPI 3.1.0 JSON covering every base route path', () => {
  const spec = buildOpenApiSpec({ manifest });
  assert.equal(spec.openapi, '3.1.0');
  for (const r of manifest.routes.filter((x) => x.kind === 'api')) {
    const clean = r.path.split('?')[0];
    assert.ok(spec.paths[clean], `missing OpenAPI path ${clean}`);
  }
});

test('JSON-LD builders include TechArticle dateModified and BreadcrumbList items', () => {
  const article = buildTechArticleJsonLd({
    guide: GUIDES[0],
    siteName: manifest.name,
    siteUrl: manifest.deploy.portal_url,
    buildDate: '2026-12-01',
  });
  assert.equal(article['@type'], 'TechArticle');
  assert.equal(article.dateModified, '2026-12-01');
  const crumbs = buildBreadcrumbListJsonLd({ route: '/docs', label: 'API Docs', siteUrl: manifest.deploy.portal_url });
  assert.equal(crumbs['@type'], 'BreadcrumbList');
  assert.equal(crumbs.itemListElement.length, 2);
});

test('buildWebApiGraph includes a WebSite whose publisher is the person id', () => {
  const identity = JSON.parse(fs.readFileSync(path.join(projectDir, 'src', 'content', 'identity.json'), 'utf8'));
  const graph = buildWebApiGraph({ identity, manifest });
  const site = graph['@graph'].find((n) => n['@type'] === 'WebSite');
  assert.ok(site, 'missing WebSite node');
  assert.equal(site['@id'], `${identity.project.portal}/#website`);
  assert.equal(site.url, identity.project.portal);
  assert.equal(site.name, identity.project.name);
  assert.equal(site.publisher?.['@id'], identity.person.id);
});
