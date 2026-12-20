import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const source = (name) => fs.readFileSync(path.join(root, name), 'utf8');
test('system scope is owned by each report, not the site or header', () => {
  const sales = source('src/features/sales/SalesDashboard.jsx');
  assert.match(sales, /\[personalSystem, setPersonalSystem\] = useState\('all'\)/);
  assert.match(sales, /\[rankingSystem, setRankingSystem\] = useState\('all'\)/);
  assert.match(sales, /key=\{team \+ ':personal:' \+ personalSystem\}\s+team=\{team\} system=\{personalSystem\} onSystemChange=\{setPersonalSystem\}/);
  assert.match(sales, /key=\{team \+ ':ranking:' \+ rankingSystem\}[\s\S]*?system=\{rankingSystem\} systemIds=\{rankIds\}/);
  assert.match(sales, /resolveSystemWarehouseIds\(warehouseState.items, rankingSystem\)/);
  assert.match(sales, /resolveSystemWarehouseIds\(warehouseState.items,system\)/);
  assert.match(source('src/features/goals/GoalsDashboard.jsx'), /useState\(\{marketing:'all',sale:'all'\}\)/);
  assert.match(source('src/features/warehouse/WarehouseDashboard.jsx'), /\[system,setSystem\]=useState\('all'\)/);
  assert.doesNotMatch(source('src/App.jsx'), /DashboardSystemProvider/);
  assert.doesNotMatch(source('src/features/dashboard-shared/DashboardHeader.jsx'), /DashboardSystemFilter/);
});

test('actual JSX renders local dropdowns on Marketing, Sale, Warehouse and both Goals teams', async () => {
  const server = await createServer({ root, server: { middlewareMode: true, watch: null, ws: false }, appType: 'custom' });
  try {
    const { default: Sales } = await server.ssrLoadModule('/src/features/sales/SalesDashboard.jsx');
    const { default: Warehouse } = await server.ssrLoadModule('/src/features/warehouse/WarehouseDashboard.jsx');
    const { default: Goals } = await server.ssrLoadModule('/src/features/goals/GoalsDashboard.jsx');
    const { default: Selector } = await server.ssrLoadModule('/src/features/dashboard-shared/DashboardSystem.jsx');
    const cases = [
      ['/sales-dashboard', Sales, {team:'marketing'}, ['Hệ thống báo cáo cá nhân','Hệ thống bảng xếp hạng']],
      ['/sale-dashboard', Sales, {team:'sale'}, ['Hệ thống báo cáo cá nhân','Hệ thống bảng xếp hạng']],
      ['/warehouse-dashboard', Warehouse, {}, ['Hệ thống báo cáo cơ sở']],
      ['/targets-dashboard?team=marketing', Goals, {}, ['Hệ thống mục tiêu nhân viên']],
      ['/targets-dashboard?team=sale', Goals, {}, ['Hệ thống mục tiêu nhân viên']],
    ];
    for (const [url, Component, props, labels] of cases) {
      const html = renderToStaticMarkup(React.createElement(MemoryRouter, { initialEntries: [url] }, React.createElement(Component, props)));
      const header = html.match(/<header class="sd-topbar[\s\S]*?<\/header>/)?.[0];
      assert.ok(header, url);
      assert.doesNotMatch(header, /HỆ THỐNG|Tất cả hệ thống/);
      if (url === '/sales-dashboard' || url === '/sale-dashboard') {
        const actionsIndex = html.indexOf('class="sd-personal-heading-actions"');
        const statusIndex = html.indexOf('class="sd-status ');
        const syncIndex = html.indexOf('class="sd-primary"', actionsIndex);
        const filtersIndex = html.indexOf('class="sd-filterbar sd-local-system-filters"');
        assert.ok(actionsIndex > html.indexOf('class="sd-heading sd-personal-heading"'), url);
        assert.ok(actionsIndex < statusIndex && statusIndex < syncIndex && syncIndex < filtersIndex, url + ' sync status and button must precede filters');
        assert.equal((html.match(/class="sd-status /g) || []).length, 1, url);
        assert.match(html.slice(actionsIndex, filtersIndex), /Tự tải mỗi 1 phút/);
      }
      assert.equal((html.match(/Tất cả hệ thống<\/option>/g) || []).length, labels.length, url);
      for (const label of labels) {
        const select = html.match(new RegExp('<select[^>]*aria-label="'+label+'"[^>]*>[\\s\\S]*?<\\/select>'))?.[0];
        assert.ok(select, url + ' ' + label);
        assert.match(select, /<option value="all" selected="">Tất cả hệ thống<\/option>/);
        assert.match(select, /<option value="NTN">NTN<\/option>/);
        assert.match(select, /<option value="VINNY">VINNY<\/option>/);
        const previousMarkup = html.slice(0, html.indexOf(select));
        assert.ok(previousMarkup.lastIndexOf('sd-local-system-filters') > previousMarkup.lastIndexOf('</header>'), url + ' local filter');
      }
    }
    // Selector calls the supplied report's handler only (no context/global state).
    let personal = 'all', ranking = 'all';
    const personalSelect = Selector({system:personal, onChange:value=>{personal=value;}}).props.children[1];
    const rankingSelect = Selector({system:ranking, onChange:value=>{ranking=value;}}).props.children[1];
    rankingSelect.props.onChange({target:{value:'VINNY'}});
    assert.equal(ranking, 'VINNY');
    assert.equal(personal, 'all');
    personalSelect.props.onChange({target:{value:'NTN'}});
    assert.equal(personal, 'NTN');
    assert.equal(ranking, 'VINNY');
    assert.match(renderToStaticMarkup(React.createElement(Selector,{system:personal,onChange:()=>{}})), /value="NTN" selected=""/);
    assert.match(renderToStaticMarkup(React.createElement(Selector,{system:ranking,onChange:()=>{}})), /value="VINNY" selected=""/);
  } finally {
    await server.close();
  }
});
