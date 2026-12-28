import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import postcss from 'postcss';
import { calculateSalesChartGuides, calculateSalesChartLayout, salesChartHeightPercent, chartWeekTotalThb } from '../models/salesChartGuides.js';

test('trung bình chỉ lấy ngày trước hôm nay, kể cả ngày 0; bỏ hôm nay và dự kiến tương lai', () => {
  const rows = [
    { date: '2026-11-01', recorded: true, revenueThb: 600 },
    { date: '2026-11-02', recorded: false, revenueThb: null },
    { date: '2026-11-03', recorded: true, revenueThb: 300, temporaryAdjusted: true },
    { date: '2026-11-04', recorded: true, revenueThb: 900, temporaryForecast: true },
  ];
  const result = calculateSalesChartGuides(rows, '2026-11-03', 1_500_000, 750);
  assert.equal(result.averageThb, 300); // Chỉ ngày 01–02, 600 / 2
  assert.equal(result.neededThb, 700); // (2000 - 600) / 2 (03–04)
  assert.equal(result.elapsedDays, 2);
  assert.equal(result.remainingDays, 2);
});

test('hôm nay chưa kết thúc luôn tính là ngày còn lại', () => {
  const rows = [
    { date: '2026-11-29', recorded: true, revenueThb: 200 },
    { date: '2026-11-30', recorded: true, revenueThb: 300 },
  ];
  const result = calculateSalesChartGuides(rows, '2026-11-30', 750_000, 750);
  assert.equal(result.remainingDays, 1);
  assert.equal(result.elapsedDays, 1);
  assert.equal(result.averageThb, 200);
  assert.equal(result.neededThb, 800);
  assert.equal(calculateSalesChartGuides(rows, '2026-12-01', 750_000, 750).remainingDays, 0);
});

test('không có mục tiêu thì không vẽ đường cần/ngày, tháng cũ không còn ngày', () => {
  const rows = [{ date: '2026-10-31', recorded: true, revenueThb: 120 }];
  assert.equal(calculateSalesChartGuides(rows, '2026-11-27', null, 750).neededThb, null);
  assert.equal(calculateSalesChartGuides(rows, '2026-11-27', 1_000_000, 750).neededThb, null);
  assert.equal(calculateSalesChartGuides(rows, '2026-11-27', 1_000_000, 750).averageThb, 120);
});

test('không có ngày đã qua thì không có đường trung bình', () => {
  const rows = [{ date: '2026-12-01', recorded: true, revenueThb: 1000, temporaryForecast: true }];
  const result = calculateSalesChartGuides(rows, '2026-11-27', 0, 750);
  assert.equal(result.averageThb, null);
  assert.equal(result.neededThb, null);
  assert.equal(result.remainingDays, 1);
});

const recorded = revenueThb => ({ recorded: true, revenueThb });

test('ngưỡng 50.000 THB: giữ số tiền trong chú giải, chỉ ẩn đường khi vượt ngưỡng', () => {
  const rows = [recorded(30_000), recorded(5_100)];
  const guides = { averageThb: 16_290, neededThb: 123_373 };
  const layout = calculateSalesChartLayout(rows, guides);
  assert.equal(layout.neededThb, 123_373);
  assert.equal(layout.neededLineThb, null);
  assert.equal(layout.averageThb, 16_290);
  assert.equal(layout.scale, 30_000 * 1.12);
  assert.equal(guides.neededThb, 123_373); // Không thay dữ liệu mục tiêu.
  for (const amount of [49_999.99, 50_000]) {
    const visible = calculateSalesChartLayout(rows, { ...guides, neededThb: amount });
    assert.equal(visible.neededThb, amount);
    assert.equal(visible.neededLineThb, amount);
    assert.equal(visible.scale, amount * 1.12);
  }
  assert.equal(calculateSalesChartLayout(rows, { ...guides, neededThb: 50_000.01 }).neededThb, 50_000.01);
  assert.equal(calculateSalesChartLayout(rows, { ...guides, neededThb: 50_000.01 }).neededLineThb, null);
});

test('cột giữ tỷ lệ doanh số thật; không áp sàn 2% hay 54px', () => {
  const rows = [recorded(30_000), recorded(5_100), recorded(3), recorded(0)];
  const { scale } = calculateSalesChartLayout(rows, { averageThb: 16_290, neededThb: 123_373 });
  const height = value => salesChartHeightPercent(value, scale);
  assert.ok(Math.abs(height(30_000) / height(5_100) - 30_000 / 5_100) < 1e-10);
  assert.ok(height(30_000) > height(5_100));
  assert.ok(height(3) > 0 && height(3) < 2);
  for (const value of [0, null, undefined, -100, NaN, Infinity]) assert.equal(height(value), 0);
});

test('scale vẫn tính doanh thu dự kiến, đường trung bình và trường hợp không có dữ liệu', () => {
  const result = calculateSalesChartLayout([
    recorded(5_000), { ...recorded(45_000), temporaryForecast: true }, { recorded: false, revenueThb: 900_000 },
  ], { averageThb: 3000, neededThb: null });
  assert.equal(result.scale, 45_000 * 1.12);
  assert.equal(result.neededThb, null);
  assert.equal(result.neededLineThb, null);
  assert.equal(calculateSalesChartLayout([recorded(100)], { averageThb: 200, neededThb: null }).scale, 200 * 1.12);
  assert.equal(calculateSalesChartLayout([], { averageThb: null, neededThb: null }).scale, 1.12);
  assert.equal(calculateSalesChartLayout([], { averageThb: null, neededThb: 0 }).neededThb, 0);
});

test('JSX dùng cùng scale cho cột và đường; giữ chú giải riêng khi ẩn đường cần/ngày', () => {
  const dashboard = readFileSync(new URL('../SalesDashboard.jsx', import.meta.url), 'utf8');
  const source = readFileSync(new URL('../components/SalesRevenueChart.jsx', import.meta.url), 'utf8');
  assert.match(dashboard, /calculateSalesChartLayout\(rows, calculateSalesChartGuides\(rows, today, targetVnd, rate\)\)/);
  assert.match(source, /salesChartHeightPercent\(value, chartGuides\.scale\)/);
  assert.match(source, /height: `\$\{r\.recorded && r\.revenueThb > 0 \? chartHeight\(r\.revenueThb\) : 0\}%`/);
  assert.equal([...source.matchAll(/chartGuides\.neededThb !== null &&/g)].length, 1);
  assert.equal([...source.matchAll(/chartGuides\.neededLineThb !== null &&/g)].length, 2);
  assert.match(source, /chartHeight\(chartGuides\.neededLineThb\)/);
  assert.match(source, /chartHeight\(chartGuides\.averageThb\)/);
  assert.match(dashboard, /openDayOrders=\{openDayOrders\}/);
  assert.match(source, /onClick=\{\(\) => openDayOrders\(r\.date\)\}/);
  assert.match(source, /Số đơn: \$\{number\(r\.orders\)\} · Hạng: \$\{rankLabel\(r\.date\)\}/);
});

test('CSS đo chiều cao thực: mặc định ẩn cả hai, ngưỡng đầu chỉ số đơn, ngưỡng sau thêm hạng', () => {
  const css = postcss.parse(readFileSync(new URL('../V19_58_Chart_Weekly_Fix.css', import.meta.url), 'utf8'));
  const bar = '.sd-root .sd-chart .sd-bar';
  const orders = bar + ' > .sd-bar-stats-v1958 > .sd-bar-orders-v1958';
  const rank = bar + ' > .sd-bar-stats-v1958 > .sd-bar-rank-v1958';
  const value = (root, selector, name) => root.nodes.find(n => n.selector === selector)?.nodes.find(n => n.prop === name)?.value;
  const container = (root, height) => root.nodes.find(n => n.type === 'atrule' && n.name === 'container' && n.params === `sd-sales-bar (min-height: ${height}px)`);
  assert.equal(value(css, bar, 'min-height'), '0');
  assert.equal(value(css, bar, 'container-type'), 'size');
  assert.equal(value(css, orders, 'display'), 'none');
  assert.equal(value(css, rank, 'display'), 'none');
  const mobile = css.nodes.find(n => n.name === 'media' && n.params === '(max-width: 767px)');
  for (const [root, first, full] of [[css, 24, 42], [mobile, 20, 36]]) {
    assert.equal(value(container(root, first), orders, 'display'), 'block');
    assert.equal(value(container(root, first), rank, 'display'), undefined);
    assert.equal(value(container(root, full), rank, 'display'), 'block');
    assert.equal(value(container(root, full), orders, 'top'), 'var(--sd-stats-padding)');
  }
  css.walkDecls('min-height', declaration => assert.equal(declaration.value, '0'));
});

test('tổng tuần của biểu đồ chỉ cộng dữ liệu các cột đang thấy, độc lập tỷ giá và tuần giao tháng', () => {
  const week = { startDate: '2026-11-30', endDate: '2026-12-06', pending: true,
    totalVnd: 999_000_000,
    rows: [
      { ...recorded(30_000), date: '2026-12-01' },
      { ...recorded(5100.25), date: '2026-12-02', temporaryAdjusted: true },
      { ...recorded(1000.75), date: '2026-12-03', temporaryForecast: true },
      { recorded: false, revenueThb: 50_000 },
      { recorded: true, revenueThb: null },
    ] };
  assert.equal(chartWeekTotalThb(week), 36_101);
  assert.equal(chartWeekTotalThb({ rows: [{ recorded: false, revenueThb: null }] }), null);
  assert.equal(chartWeekTotalThb({ rows: [recorded(0)] }), 0);
  assert.equal(chartWeekTotalThb({ rows: [] }), null);
});
