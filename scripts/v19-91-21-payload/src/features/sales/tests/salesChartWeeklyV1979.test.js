import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { buildRows, groupWeeklyRows, weeklyRankForGroup, weeklyRevenueThb } from '../models/salesDashboardModel.js';
import { calculateSalesChartLayout } from '../models/salesChartGuides.js';

// Actual production chart component: no reconstruction of the JSX.
test('tổng tuần, chú giải mục tiêu, đường tham chiếu và các cột hiển thị đúng', async () => {
  const server = await createServer({ server: { middlewareMode: true, watch: null, ws: false }, appType: 'custom' });
  try {
    const { default: Chart } = await server.ssrLoadModule('/src/features/sales/components/SalesRevenueChart.jsx');
    const rows = buildRows('2026-11', [
      { date: '2026-11-01', revenueThb: 30_000, orders: 31 },
      { date: '2026-11-02', revenueThb: 5100, orders: 7 },
      { date: '2026-11-30', revenueThb: 7000, orders: 3 },
    ]);
    assert.equal(rows[0].recorded, true);
    const weekGroups = groupWeeklyRows(rows, 750, [], { previous: false, next: false });
    const ranks = { '2026-10-26': 12, '2026-11-02': 18, '2026-11-09': 22, '2026-11-30': 9 };
    const props = { weekGroups, chartVisible: true, futureForecastDays: 0, canOpenOrders: true,
      openDayOrders: () => {}, rankLabel: () => '#13', weeklyRankLabel: week => weeklyRankForGroup(week, ranks), weeklyThb: week => weeklyRevenueThb(week, 750), today: '2026-11-30' };
    const render = neededThb => renderToStaticMarkup(React.createElement(Chart, {
      ...props, chartGuides: calculateSalesChartLayout(rows, { averageThb: 16_290, neededThb }),
    }));
    const high = render(123_373);
    assert.match(high, /Mỗi ngày cần<\/span><strong>฿123\.373<\/strong>/);
    assert.doesNotMatch(high, /sd-chart-reference-needed/);
    assert.doesNotMatch(high, /sd-chart-guide-swatch sd-chart-guide-needed/);
    assert.match(high, /sd-chart-reference-average/);
    assert.match(high, /Tuần 1<\/span><strong>—<\/strong>/);
    assert.match(high, /Tuần 2<\/span><strong>฿5\.100<\/strong>/);
    assert.match(high, /Tuần 3<\/span><strong>—<\/strong>/);
    assert.match(high, /Tuần 6<\/span><strong>—<\/strong>/);
    // Rank follows the amount, on the right. No fabricated rank from daily data.
    assert.match(high, /Tuần 2<\/span><strong>฿5\.100<\/strong><\/div><span class="sd-chart-week-rank" aria-label="Hạng tuần: #18"[^>]*>#18<\/span>/);
    assert.match(high, /Tuần 1<\/span><strong>—<\/strong><\/div><span class="sd-chart-week-rank" aria-label="Hạng tuần: —"/);
    assert.match(high, /Tuần 3<\/span><strong>—<\/strong><\/div><span class="sd-chart-week-rank" aria-label="Hạng tuần: —"/);
    assert.match(high, /Tuần 6<\/span><strong>—<\/strong><\/div><span class="sd-chart-week-rank" aria-label="Hạng tuần: —"/);
    assert.equal([...high.matchAll(/class="sd-chart-week-rank"/g)].length, weekGroups.length);
    const completed = renderToStaticMarkup(React.createElement(Chart, {
      ...props, weekGroups: groupWeeklyRows(rows, 750, [
        { date: '2026-10-31', recorded: true, revenueThb: 10000 },
        { date: '2026-12-01', recorded: true, revenueThb: 3000, temporaryForecast: true },
      ], { previous: true, next: true }),
      chartGuides: calculateSalesChartLayout(rows, { averageThb: 16_290, neededThb: 123_373 }),
    }));
    assert.match(completed, /Tuần 1<\/span><strong>฿40\.000<\/strong><\/div><span class="sd-chart-week-rank" aria-label="Hạng tuần: #12"/);
    assert.match(completed, /Tuần 6<span class="sd-chart-week-forecast"> · Dự kiến<\/span><\/span><strong>฿10\.000<\/strong><\/div><span class="sd-chart-week-rank" aria-label="Hạng tuần: #9"/);
    assert.match(completed, /2026-10-26 – 2026-11-01 · Tổng cả tuần: ฿40\.000/);
    assert.match(completed, /2026-11-30 – 2026-12-06 · Tổng cả tuần: ฿10\.000 \(gồm dự kiến\)/);
    assert.match(high, /Tổng cả tuần: — \(chưa đủ dữ liệu giáp tháng\)/);
    assert.equal([...completed.matchAll(/data-week-number=/g)].length, 30);
    assert.match(high, /grid-column:1 \/ span 1/);
    assert.match(high, /grid-column:30 \/ span 1/);
    assert.equal([...high.matchAll(/data-week-number=/g)].length, 30);
    const boundary = render(50_000);
    assert.match(boundary, /฿50\.000/);
    assert.match(boundary, /sd-chart-reference-needed/);
    assert.match(boundary, /sd-chart-guide-swatch sd-chart-guide-needed/);
    const missing = render(null);
    assert.doesNotMatch(missing, /Mỗi ngày cần/);
    assert.doesNotMatch(missing, /sd-chart-reference-needed/);
  } finally { await server.close(); }
});

test('V19.81 dùng chung hàm tổng và hạng tuần với bảng, không gọi API mới', () => {
  const src = readFileSync(new URL('../SalesDashboard.jsx', import.meta.url), 'utf8');
  const chart = readFileSync(new URL('../components/SalesRevenueChart.jsx', import.meta.url), 'utf8');
  assert.match(src, /const weeklyRankLabel = \(week\) => weeklyRankForGroup\(week, weeklyRanks\)/);
  assert.equal([...src.matchAll(/<b>\{weeklyRankLabel\(week\)\}<\/b>/g)].length, 2);
  assert.match(src, /weeklyRankLabel=\{weeklyRankLabel\}/);
  assert.match(src, /const weeklyThb = \(week\) => weeklyRevenueThb\(week, rate\)/);
  assert.equal([...src.matchAll(/\{thb\(weeklyThb\(week\)\)\}/g)].length, 2);
  assert.match(src, /weeklyThb=\{weeklyThb\}/);
  assert.match(chart, /const totalThb = weeklyThb\(week\)/);
  assert.doesNotMatch(chart, /chartWeekTotalThb/);
  assert.match(src, /weeklyRanksState\.key === requestKey \? weeklyRanksState\.ranks : \{\}/);
  assert.equal([...src.matchAll(/fetchWeeklyRanks\(/g)].length, 1);
  assert.match(chart, /const weeklyRank = valleyOnly \? null : weeklyRankLabel\(week\)/);
  assert.doesNotMatch(chart, /fetchWeeklyRanks|fetch\(/);
});

test('hạng tuần theo thứ Hai, giữ quy tắc pending/thiếu dữ liệu của bảng', () => {
  const ranks = { '2026-11-30': 12, '2026-12-07': 18 };
  const week = { startDate: '2026-11-30', totalVnd: 1000, pending: false };
  assert.equal(weeklyRankForGroup(week, ranks), '#12');
  assert.equal(weeklyRankForGroup({ ...week, pending: true }, ranks), '—');
  assert.equal(weeklyRankForGroup({ ...week, totalVnd: null }, ranks), '—');
  assert.equal(weeklyRankForGroup({ ...week, startDate: '2026-12-07' }, ranks), '#18');
  assert.equal(weeklyRankForGroup(week, {}), '—');
  assert.equal(weeklyRankForGroup(week, { '2026-11-30': 0 }), '—');
  assert.equal(weeklyRankForGroup(week, { '2026-11-30': '12' }), '—');
});

test('V19.83: desktop không ép min-width; tất cả tuần có cùng bố cục; mobile vẫn cuộn', () => {
  const chart = readFileSync(new URL('../components/SalesRevenueChart.jsx', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../SalesDashboard.css', import.meta.url), 'utf8');
  assert.match(chart, /max\(var\(--sd-chart-day-min\), calc\(var\(--sd-chart-week-min\) \/ \$\{count\}\)\)/);
  assert.doesNotMatch(chart, /sd-chart-short-week-min/);
  assert.match(css, /--sd-chart-day-min: 0px;/);
  assert.match(css, /--sd-chart-week-min: clamp\(96px, 6\.5vw, 108px\);/);
  assert.match(css, /@media \(min-width: 768px\)\s*\{\s*\.sd-root \.sd-chart-panel \.sd-chart-scroller\s*\{[^}]*overflow-x: clip;/);
  assert.match(css, /@media \(max-width: 767px\)\s*\{\s*\.sd-root \.sd-chart\.sd-chart-with-weeks\s*\{[^}]*--sd-chart-day-min: 36px;[^}]*--sd-chart-week-min: 104px;[^}]*min-width: max\(100%, var\(--sd-chart-min-width\)\);/);
  assert.match(css, /@container sd-sales-week \(max-width: 185px\)/);
  const compact = css.slice(css.indexOf('@container sd-sales-week (max-width: 185px)'), css.indexOf('@media (min-width: 768px)', css.indexOf('@container sd-sales-week (max-width: 185px)')));
  assert.doesNotMatch(compact, /display:\s*contents|grid-row:|grid-column:|border:\s*0/);
  assert.match(css, /\.sd-root \.sd-chart-week-inner\s*\{[^}]*grid-template-columns: minmax\(0, 1fr\) auto;/);
  assert.match(css, /\.sd-root \.sd-chart-week-values\s*\{[^}]*flex-direction: column;[^}]*align-items: center;/);
  assert.match(css, /\.sd-root \.sd-chart-week-rank\s*\{[^}]*border-inline-start:/);
});
