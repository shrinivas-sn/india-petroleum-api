import { withMoreApis } from './more-apis.mjs';

export function stripHtml(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<\/(p|div|li|tr|h[1-6]|pre|blockquote|section|article)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function personNode(identity) {
  const p = identity.person;
  return { '@type': 'Person', '@id': p.id, name: p.name, url: p.url, sameAs: p.sameAs };
}

export function personRef(identity) {
  const p = identity.person;
  return { '@type': 'Person', '@id': p.id, name: p.name, url: p.url };
}

export function jsonLdScript(obj) {
  return `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`;
}

export function buildWebApiGraph({ identity, manifest }) {
  const p = identity.person;
  const project = identity.project;
  const portal = (project.portal || manifest?.deploy?.portal_url || '').replace(/\/+$/, '');
  const repo = (project.repo || manifest?.repo || '').replace(/\/+$/, '');
  return {
    '@context': 'https://schema.org',
    '@graph': [
      personNode(identity),
      {
        '@type': 'WebAPI',
        '@id': `${portal}/#webapi`,
        name: project.name,
        description: manifest?.one_liner || '',
        url: portal,
        documentation: `${portal}/docs`,
        termsOfService: `${repo}/blob/main/LICENSE`,
        provider: { '@id': p.id },
      },
      {
        '@type': 'WebSite',
        '@id': `${portal}/#website`,
        url: portal,
        name: project.name,
        publisher: { '@id': p.id },
      },
    ],
  };
}

export function buildAboutPageGraph({ identity, about, title }) {
  const p = identity.person;
  const portal = (identity.project.portal || '').replace(/\/+$/, '');
  return {
    '@context': 'https://schema.org',
    '@graph': [
      personNode(identity),
      {
        '@type': 'AboutPage',
        '@id': `${portal}/about#page`,
        url: `${portal}/about`,
        name: title,
        description: about.summary,
        about: { '@id': `${portal}/#webapi` },
        author: { '@id': p.id },
        dateModified: about.updated,
      },
    ],
  };
}

export function buildLlmsTxt(...args) {
  return withMoreApis(baseLlmsTxt(...args));
}

function baseLlmsTxt({ manifest, guides = [], portalUrl, identity }) {
  const portal = (portalUrl || identity?.project?.portal || manifest?.deploy?.portal_url || '').replace(/\/+$/, '');
  const apiBase = (manifest?.deploy?.api_base_url || portal).replace(/\/+$/, '');
  const apiRoutes = (manifest?.routes || []).filter((r) => r.kind === 'api');

  const lines = [
    `# ${manifest.name}`,
    '',
    `> ${manifest.one_liner}`,
    '',
    '## Docs',
    '',
    `- [Monthly Petroleum Statistics](${portal}/statistics): Interactive monthly consumption, production, and trade explorer`,
    `- [API Documentation](${portal}/docs): Endpoints, query parameters, response schemas, and examples`,
    ...guides.map((g) => `- [${g.title}](${portal}/guides/${g.id}): ${g.summary}`),
    `- [OpenAPI 3.1 Specification](${portal}/openapi.json): Machine-readable API specification`,
    '',
    '## Endpoints',
    '',
    ...apiRoutes.map((r) => `- \`GET ${apiBase}${r.path}\``),
    '',
    '## Data',
    '',
    `- Source: ${manifest.source?.name || ''} (${manifest.source?.url || ''})`,
    `- Licence: ${manifest.source?.license || ''}`,
  ];

  if (Array.isArray(manifest.not_provided) && manifest.not_provided.length > 0) {
    lines.push('- Not provided:');
    for (const item of manifest.not_provided) {
      lines.push(`  - ${item}`);
    }
  }

  if (identity?.person && identity?.project) {
    lines.push(
      '',
      '## About',
      '',
      `- [About this API and how to contact the maintainer](${portal}/about): Why it exists, how the data is made, and how to report bugs, data errors or feature requests`,
      `- Maintainer: ${identity.person.name} (${identity.person.url})`,
      `- Source code: ${identity.project.repo}`,
    );
  }

  return `${lines.join('\n')}\n`;
}

export function buildLlmsFullTxt({ manifest, guides = [], portalUrl, docsBody = '', guideBodies = [], identity, aboutBody = '' }) {
  const header = buildLlmsTxt({ manifest, guides, portalUrl, identity }).trimEnd();
  const sections = [header, '', '---', '', '## Documentation Page (/docs)', '', docsBody.trim()];
  for (const g of guideBodies) {
    sections.push('', '---', '', `## Guide: ${g.title} (/guides/${g.id})`, '', g.text.trim());
  }
  if (aboutBody && aboutBody.trim()) {
    sections.push('', '---', '', '## About', '', aboutBody.trim());
  }
  return `${sections.join('\n')}\n`;
}

export function buildOpenApiSpec({ manifest, identity }) {
  const apiBase = (manifest?.deploy?.api_base_url || manifest?.deploy?.portal_url || '').replace(/\/+$/, '');
  const portal = (identity?.project?.portal || manifest?.deploy?.portal_url || '').replace(/\/+$/, '');
  const apiRoutes = (manifest?.routes || []).filter((r) => r.kind === 'api');

  const queryParamsByPath = new Map();
  for (const r of apiRoutes) {
    const [cleanPath, queryStr = ''] = r.path.split('?');
    if (!queryParamsByPath.has(cleanPath)) queryParamsByPath.set(cleanPath, new Set());
    if (queryStr) {
      for (const pair of queryStr.split('&')) {
        const key = pair.split('=')[0];
        if (key) queryParamsByPath.get(cleanPath).add(key);
      }
    }
  }

  const paths = {};
  for (const [cleanPath, paramSet] of queryParamsByPath.entries()) {
    const parameters = [...paramSet].map((name) => ({
      name,
      in: 'query',
      required: false,
      schema: { type: 'string' },
    }));
    paths[cleanPath] = {
      get: {
        summary: `GET ${cleanPath}`,
        ...(parameters.length ? { parameters } : {}),
        responses: {
          '200': {
            description: 'Successful JSON response',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/SuccessEnvelope' },
              },
            },
          },
          '400': {
            description: 'Invalid request parameter',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ErrorEnvelope' },
              },
            },
          },
          '404': {
            description: 'Resource not found',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ErrorEnvelope' },
              },
            },
          },
        },
      },
    };
  }

  return {
    openapi: '3.1.0',
    info: {
      title: manifest.name,
      version: '1.0.0',
      description: manifest.one_liner,
      license: { name: manifest.source?.license || 'MIT' },
      ...(identity
        ? {
            contact: {
              name: identity.person.name,
              url: `${portal}/about#contact`,
              email: identity.contact.primaryEmail,
            },
          }
        : {}),
    },
    servers: [{ url: apiBase }],
    paths,
    components: {
      schemas: {
        SuccessEnvelope: {
          type: 'object',
          required: ['success', 'data', 'meta'],
          properties: {
            success: { type: 'boolean' },
            data: {},
            meta: { type: 'object' },
          },
        },
        ErrorEnvelope: {
          type: 'object',
          required: ['success', 'error'],
          properties: {
            success: { type: 'boolean', const: false },
            error: {
              type: 'object',
              required: ['code', 'message'],
              properties: {
                code: { type: 'string' },
                message: { type: 'string' },
              },
            },
          },
        },
      },
    },
  };
}

export function buildTechArticleJsonLd({ guide, siteName, siteUrl, buildDate, identity }) {
  const actor = identity ? personRef(identity) : { '@type': 'Organization', name: siteName };
  return {
    '@context': 'https://schema.org',
    '@type': 'TechArticle',
    headline: guide.title,
    description: guide.summary,
    datePublished: guide.date,
    dateModified: buildDate,
    inLanguage: 'en-IN',
    author: actor,
    publisher: actor,
    ...(siteUrl ? { mainEntityOfPage: `${siteUrl}/guides/${guide.id}`, image: `${siteUrl}/og-image.png` } : {}),
  };
}

export function buildBreadcrumbListJsonLd({ route, label, siteUrl }) {
  const base = (siteUrl || '').replace(/\/+$/, '');
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', ...(base ? { item: `${base}/` } : {}) },
      { '@type': 'ListItem', position: 2, name: label, ...(base ? { item: `${base}${route}` } : {}) },
    ],
  };
}
