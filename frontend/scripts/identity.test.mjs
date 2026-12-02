import test from 'node:test';
import assert from 'node:assert/strict';
import {
  personNode,
  personRef,
  buildWebApiGraph,
  buildAboutPageGraph,
  buildTechArticleJsonLd,
  buildOpenApiSpec,
  buildLlmsTxt,
  buildLlmsFullTxt,
  jsonLdScript,
} from './geo.mjs';

const FIXTURE_IDENTITY = {
  person: {
    id: 'https://example.com/#person',
    name: 'Example Builder',
    url: 'https://example.com/',
    sameAs: ['https://github.com/example-builder'],
  },
  contact: {
    primaryEmail: 'contact@example.com',
    secondaryEmail: 'alt@example.com',
    categories: [],
  },
  project: {
    slug: 'demo-api',
    name: 'Demo API',
    repo: 'https://github.com/example-builder/demo-api',
    portal: 'https://demo.example.com',
    sourceName: 'Official Source',
    sourceUrl: 'https://source.example.com',
    sourceLicense: 'CC0',
    notProvided: [],
  },
};

const FIXTURE_MANIFEST = {
  name: 'Demo API',
  one_liner: 'Free JSON demo API',
  repo: 'https://github.com/example-builder/demo-api',
  deploy: { portal_url: 'https://demo.example.com', api_base_url: 'https://demo.example.com' },
  source: { name: 'Official Source', url: 'https://source.example.com', license: 'CC0' },
  routes: [{ path: '/v1/items', kind: 'api' }],
};

const FIXTURE_ABOUT = {
  summary: 'Why the Demo API exists: official data as JSON, who built it, and how to report issues.',
  updated: '2026-12-02',
};

test('personNode and personRef expose expected schema.org Person fields', () => {
  const node = personNode(FIXTURE_IDENTITY);
  assert.equal(node['@type'], 'Person');
  assert.equal(node['@id'], FIXTURE_IDENTITY.person.id);
  assert.deepEqual(node.sameAs, FIXTURE_IDENTITY.person.sameAs);

  const ref = personRef(FIXTURE_IDENTITY);
  assert.equal(ref['@type'], 'Person');
  assert.equal(ref['@id'], FIXTURE_IDENTITY.person.id);
  assert.equal(ref.url, FIXTURE_IDENTITY.person.url);
  assert.equal('sameAs' in ref, false);
});

test('buildWebApiGraph links WebAPI provider to Person @id and buildAboutPageGraph builds AboutPage', () => {
  const graph = buildWebApiGraph({ identity: FIXTURE_IDENTITY, manifest: FIXTURE_MANIFEST });
  assert.equal(graph['@context'], 'https://schema.org');
  const person = graph['@graph'].find((n) => n['@type'] === 'Person');
  const webapi = graph['@graph'].find((n) => n['@type'] === 'WebAPI');
  assert.ok(person && Array.isArray(person.sameAs));
  assert.equal(webapi.provider['@id'], FIXTURE_IDENTITY.person.id);
  assert.equal(webapi.description, FIXTURE_MANIFEST.one_liner);
  assert.equal(webapi.termsOfService, 'https://github.com/example-builder/demo-api/blob/main/LICENSE');

  const aboutGraph = buildAboutPageGraph({
    identity: FIXTURE_IDENTITY,
    about: FIXTURE_ABOUT,
    title: 'About Demo API — why it exists and who built it',
  });
  const aboutPage = aboutGraph['@graph'].find((n) => n['@type'] === 'AboutPage');
  assert.equal(aboutPage.url, 'https://demo.example.com/about');
  assert.equal(aboutPage.author['@id'], FIXTURE_IDENTITY.person.id);
  assert.equal(aboutPage.about['@id'], 'https://demo.example.com/#webapi');
  assert.equal(aboutPage.dateModified, '2026-12-02');
});

test('buildTechArticleJsonLd uses Person author and publisher when identity is passed', () => {
  const ld = buildTechArticleJsonLd({
    guide: { id: 'g1', title: 'Guide 1', summary: 'Summary', date: '2026-12-01' },
    siteName: 'Demo API',
    siteUrl: 'https://demo.example.com',
    buildDate: '2026-12-02',
    identity: FIXTURE_IDENTITY,
  });
  assert.equal(ld.author['@type'], 'Person');
  assert.equal(ld.author.url, FIXTURE_IDENTITY.person.url);
  assert.equal(ld.publisher['@type'], 'Person');
  assert.equal(ld.publisher['@id'], FIXTURE_IDENTITY.person.id);
});

test('buildOpenApiSpec sets info.contact and llms.txt includes /about and person url', () => {
  const spec = buildOpenApiSpec({ manifest: FIXTURE_MANIFEST, identity: FIXTURE_IDENTITY });
  assert.equal(spec.info.contact.email, FIXTURE_IDENTITY.contact.primaryEmail);
  assert.equal(spec.info.contact.url, 'https://demo.example.com/about#contact');

  const llms = buildLlmsTxt({ manifest: FIXTURE_MANIFEST, guides: [], portalUrl: 'https://demo.example.com', identity: FIXTURE_IDENTITY });
  assert.ok(llms.includes('/about'));
  assert.ok(llms.includes(FIXTURE_IDENTITY.person.url));
  assert.ok(llms.includes(FIXTURE_IDENTITY.project.repo));

  const full = buildLlmsFullTxt({
    manifest: FIXTURE_MANIFEST,
    guides: [],
    portalUrl: 'https://demo.example.com',
    docsBody: 'Docs text',
    identity: FIXTURE_IDENTITY,
    aboutBody: 'About text',
  });
  assert.ok(full.includes('## About\n\nAbout text'));
});

test('jsonLdScript escapes < characters inside serialized JSON-LD', () => {
  const tag = jsonLdScript({ text: '</script><script>alert(1)</script>' });
  assert.ok(tag.startsWith('<script type="application/ld+json">'));
  assert.ok(tag.endsWith('</script>'));
  assert.equal((tag.match(/<\/script>/g) || []).length, 1);
  assert.ok(tag.includes('\\u003c/script>'));
});
