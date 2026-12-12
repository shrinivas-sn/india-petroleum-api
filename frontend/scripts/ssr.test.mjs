import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { createServer } from 'vite';

const projectDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const identity = JSON.parse(await fs.readFile(path.join(projectDir, 'src', 'content', 'identity.json'), 'utf8'));
const about = JSON.parse(await fs.readFile(path.join(projectDir, 'src', 'content', 'about.json'), 'utf8'));

test('renders /about page with creator identity, scope bounds, contact selector and footer nav', async () => {
  const vite = await createServer({ root: projectDir, server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { AppContent } = await vite.ssrLoadModule('/src/App.jsx');
    const { OriginProvider } = await vite.ssrLoadModule('/src/lib/site.jsx');
    const renderRoute = (route) =>
      renderToString(
        React.createElement(
          OriginProvider,
          { value: identity.project.portal },
          React.createElement(MemoryRouter, { initialEntries: [route] }, React.createElement(AppContent)),
        ),
      );

    const aboutHtml = renderRoute('/about');
    assert.ok(aboutHtml.includes(identity.person.name));
    assert.ok(aboutHtml.includes(about.problem));
    assert.ok(aboutHtml.includes(about.whyBuilt));
    assert.ok(aboutHtml.includes(identity.project.notProvided[0]));
    assert.equal((aboutHtml.match(/mailto:/g) || []).length, 2);
    assert.ok(aboutHtml.includes('aria-label="Footer navigation"'));

    const homeHtml = renderRoute('/');
    assert.ok(homeHtml.includes('href="/about"'));
    assert.ok(homeHtml.includes(identity.person.name));

    const toolHtml = renderRoute('/petrol-price-history');
    assert.ok(toolHtml.includes('Petrol and diesel price history in India (four metros)'));
  } finally {
    await vite.close();
  }
});
