import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import postcss from 'postcss';
import { RELEASE_VERSION } from './releaseVersion.js';
import { parseVersion } from './versionWatcher.js';
import { createServer } from 'vite';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';

test('release number is embedded in local source; manifest stays compatible with V19.73 watcher', () => {
  assert.match(RELEASE_VERSION, /^\d+\.\d+(?:\.\d+)?$/);
  const manifest = { schema: 1, buildId: 'test-build-id', releaseVersion: RELEASE_VERSION };
  assert.deepEqual(parseVersion(manifest), { buildId: manifest.buildId });
  const vite = fs.readFileSync('vite.config.js', 'utf8');
  assert.match(vite, /releaseVersion: RELEASE_VERSION/);
  assert.match(vite, /randomUUID\(\)/);
});

test('badge and controls have same fixed height, default hidden; only desktop hover/fine layout adds third equal-width column', () => {
  const css = postcss.parse(fs.readFileSync('src/features/dashboard-shared/UniformDashboardControls.css', 'utf8'));
  const badgeSelector = '.sd-root .sd-personal-heading-actions > .sd-version-badge';
  const shared = css.nodes.find(n => n.type === 'rule' && n.selector.includes(':is(.sd-status, .sd-primary, .sd-version-badge)'));
  for (const prop of ['height', 'min-height', 'max-height']) {
    assert.equal(shared.nodes.find(n => n.prop === prop).value, 'var(--pxl-report-control-height)');
  }
  const defaultBadge = css.nodes.find(n => n.type === 'rule' && n.selector === badgeSelector);
  assert.equal(defaultBadge.nodes.find(n => n.prop === 'display').value, 'none');
  const desktop = css.nodes.find(n => n.type === 'atrule' && n.params === '(min-width: 1024px) and (hover: hover) and (pointer: fine)');
  assert.equal(desktop.nodes.find(n => n.selector === badgeSelector).nodes.find(n => n.prop === 'display').value, 'flex');
  assert.equal(desktop.nodes.find(n => n.selector === '.sd-root .sd-personal-heading-actions').nodes.find(n => n.prop === 'grid-template-columns').value, 'repeat(3, minmax(155px, 1fr))');
  const other = css.nodes.find(n => n.type === 'atrule' && n.params === '(min-width: 768px)');
  assert.equal(other.nodes.find(n => n.selector === '.sd-root .sd-personal-heading-actions').nodes.find(n => n.prop === 'grid-template-columns').value, 'repeat(2, minmax(155px, 1fr))');
});

test('actual Marketing and Sale headings show running release before Pancake status and sync', async () => {
  const server = await createServer({ server: { middlewareMode:true, watch:null, ws:false }, appType:'custom' });
  try {
    const { default: Sales } = await server.ssrLoadModule('/src/features/sales/SalesDashboard.jsx');
    for (const team of ['marketing','sale']) {
      const html = renderToStaticMarkup(React.createElement(MemoryRouter,{},React.createElement(Sales,{team})));
      const actions = html.indexOf('class="sd-personal-heading-actions"');
      const version = html.indexOf('class="sd-version-badge"',actions);
      const pancake = html.indexOf('class="sd-status ',version);
      const sync = html.indexOf('class="sd-primary"',pancake);
      assert.ok(actions >= 0 && version > actions && pancake > version && sync > pancake, team);
      assert.ok(html.slice(version,pancake).includes(`V${RELEASE_VERSION}`), team);
    }
  } finally { await server.close(); }
});
