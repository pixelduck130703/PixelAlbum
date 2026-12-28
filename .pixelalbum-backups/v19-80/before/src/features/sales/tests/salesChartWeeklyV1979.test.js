import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { buildRows, groupWeeklyRows } from '../models/salesDashboardModel.js';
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
    const props = { weekGroups, chartVisible: true, futureForecastDays: 0, canOpenOrders: true,
      openDayOrders: () => {}, rankLabel: () => '#13', today: '2026-11-30' };
    const render = neededThb => renderToStaticMarkup(React.createElement(Chart, {
      ...props, chartGuides: calculateSalesChartLayout(rows, { averageThb: 16_290, neededThb }),
    }));
    const high = render(123_373);
    assert.match(high, /Mỗi ngày cần<\/span><strong>฿123\.373<\/strong>/);
    assert.doesNotMatch(high, /sd-chart-reference-needed/);
    assert.doesNotMatch(high, /sd-chart-guide-swatch sd-chart-guide-needed/);
    assert.match(high, /sd-chart-reference-average/);
    assert.match(high, /Tuần 1<\/span><strong>฿30\.000<\/strong>/);
    assert.match(high, /Tuần 2<\/span><strong>฿5\.100<\/strong>/);
    assert.match(high, /Tuần 3<\/span><strong>—<\/strong>/);
    assert.match(high, /Tuần 6<\/span><strong>฿7\.000<\/strong>/);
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
