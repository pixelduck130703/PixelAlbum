import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import postcss from 'postcss';

const source = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

test('one shared non-modal status portal, no fabricated progress percent, centered with reduced-motion support', () => {
  const jsx = source('../../dashboard-shared/DashboardLoadingNotice.jsx');
  const css = source('../../dashboard-shared/DashboardLoadingNotice.css');
  assert.match(jsx, /if \(!active \|\| typeof document === 'undefined'\) return null/);
  assert.match(jsx, /role="status" aria-live="polite" aria-atomic="true"/);
  assert.match(jsx, /createPortal\([\s\S]*document\.body/);
  assert.match(jsx, /ĐANG TẢI DỮ LIỆU/);
  assert.match(jsx, /sd-loading-progress" aria-hidden="true"/);
  assert.doesNotMatch(jsx, /aria-valuenow|aria-modal/);
  const rules = postcss.parse(css);
  const backdrop = rules.nodes.find(n => n.selector === '.sd-loading-backdrop');
  const decls = Object.fromEntries(backdrop.nodes.map(n => [n.prop, n.value]));
  assert.equal(decls.position, 'fixed');
  assert.equal(decls.inset, '0');
  assert.equal(decls['place-items'], 'center');
  assert.equal(decls['pointer-events'], 'none');
  assert.ok(Number(decls['z-index']) < 10050 && Number(decls['z-index']) > 9999);
  assert.match(css, /@media \(max-width: 520px\)/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*animation: none/);
});

test('foreground scopes change for user actions, but not periodic refresh or target/FX requests', () => {
  const shared = source('../../dashboard-shared/DashboardLoadingNotice.jsx');
  const sales = source('../SalesDashboard.jsx');
  const ranking = source('../components/SalesRanking.jsx');
  const wh = source('../../warehouse/WarehouseDashboard.jsx');
  assert.match(shared, /if \(!pending\) setSettledKey\(foregroundKey\)/);
  assert.match(shared, /pending && settledKey !== foregroundKey/);
  assert.equal((sales.match(/<DashboardLoadingNotice /g) || []).length, 1);
  assert.match(sales, /personalForegroundLoading \|\| rankingForegroundLoading/);
  assert.match(sales, /JSON\.stringify\(\[team, system, warehouseChoice, month, chosenEmployee, manualRefresh\]\)/);
  assert.match(ranking, /JSON\.stringify\(\[team, system, warehouseChoice, start, end, manualRefresh, retry\]\)/);
  assert.match(wh, /report\.version!==refresh[\s\S]*JSON\.stringify\(\[key,manualRefresh\]\)/);
  for (const s of [sales, wh]) {
    assert.match(s, /startVisibleRefresh\(\(\) => setRefresh\(/);
    assert.match(s, /onClick=\{requestManualRefresh\}/);
  }
  for (const s of [sales, ranking, wh]) {
    const call = s.match(/const foregroundLoading\s*=\s*useForegroundLoading\(([^\n]+)/)?.[1];
    assert.ok(call);
    assert.doesNotMatch(call, /targetState|targetError|exchange|adjacentState|weeklyRanksState/);
  }
});

test('report routes replace rather than stack the previous backend wakeup toast', () => {
  const app = source('../../../App.jsx');
  assert.match(app, /hasRevenueLoadingNotice = \/\^/);
  assert.match(app, /hasRevenueLoadingNotice && <BackendWakeNotice \/>/);
  assert.match(app, /sales\|sale\|warehouse/);
});
