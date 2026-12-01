import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRows, calculateSummary } from '../models/salesDashboardModel.js';
import { calculateSalesChartGuides } from '../models/salesChartGuides.js';

const month = '2026-11';
const targetVnd = 750_000; // Mục tiêu tương đương 1.000 THB tại tỉ giá 750.
const rows = buildRows(month, [
  { date: '2026-11-01', revenueThb: 100, orders: 1 },
  { date: '2026-11-29', revenueThb: 500, orders: 2 },
  { date: '2026-11-30', revenueThb: 2_000, orders: 2 }, // dự kiến ngày tương lai khi xem 29/11
]);

function verify(today, expectedDays, expectedAverage, expectedNeedThb) {
  const summary = calculateSummary(rows, targetVnd, 750, today);
  const chart = calculateSalesChartGuides(rows, today, targetVnd, 750);
  assert.equal(summary.daysLeft, expectedDays, `số ngày còn lại tại ${today}`);
  assert.equal(chart.remainingDays, expectedDays, `số ngày biểu đồ tại ${today}`);
  if (expectedAverage == null) assert.equal(chart.averageThb, null);
  else assert.ok(Math.abs(chart.averageThb - expectedAverage) < 1e-9);
  if (expectedNeedThb == null) {
    assert.equal(summary.needThbPerDay, null);
    assert.equal(chart.neededThb, null);
  } else {
    assert.ok(Math.abs(summary.needThbPerDay - expectedNeedThb) < 1e-9);
    assert.ok(Math.abs(summary.needPerDay - expectedNeedThb * 750) < 1e-7);
    assert.ok(Math.abs(chart.neededThb - expectedNeedThb) < 1e-9);
  }
}

test('29/11 còn hai ngày; không tính doanh thu 29/11, 30/11 khi tính mỗi ngày cần', () => {
  verify('2026-11-29', 2, 100 / 28, 450);
});

test('30/11 vẫn còn một ngày; không tính doanh thu hôm 30 vào trung bình/cần mỗi ngày', () => {
  verify('2026-11-30', 1, 600 / 29, 400);
});

test('01/12 mới hết tháng 11', () => {
  verify('2026-12-01', 0, 2_600 / 30, null);
});

test('ngày đầu tháng cần theo 30 ngày, chưa có ngày trước đó', () => {
  verify('2026-11-01', 30, null, 1_000 / 30);
});

test('tháng chưa đến không tính hôm nay; vẫn chia đều toàn bộ tháng tương lai', () => {
  const nextMonth = buildRows('2026-12', [{ date: '2026-12-20', orders: 1, revenueThb: 50_000 }]);
  const summary = calculateSummary(nextMonth, targetVnd, 750, '2026-11-30');
  const chart = calculateSalesChartGuides(nextMonth, '2026-11-30', targetVnd, 750);
  assert.equal(summary.daysLeft, 31);
  assert.equal(chart.remainingDays, 31);
  assert.equal(chart.averageThb, null);
  assert.ok(Math.abs(summary.needThbPerDay - 1_000 / 31) < 1e-9);
  assert.ok(Math.abs(chart.neededThb - 1_000 / 31) < 1e-9);
});

test('chưa phát sinh đơn vẫn hiện mức mỗi ngày cần trong tháng hiện tại', () => {
  const empty = buildRows(month, []);
  const summary = calculateSummary(empty, targetVnd, 750, '2026-11-30');
  assert.equal(summary.daysLeft, 1);
  assert.equal(summary.needThbPerDay, 1_000);
  assert.equal(summary.revenueThb, null);
  assert.equal(calculateSalesChartGuides(empty, '2026-11-30', targetVnd, 750).averageThb, 0);
});

test('tháng nhuận tính đúng ngày cuối và chỉ báo hết tháng khi sang tháng kế', () => {
  const february = buildRows('2028-02', [{ date: '2028-02-27', orders: 2, revenueThb: 90 }]);
  assert.equal(february.length, 29);
  assert.equal(calculateSummary(february, targetVnd, 750, '2028-02-28').daysLeft, 2);
  assert.equal(calculateSummary(february, targetVnd, 750, '2028-02-29').daysLeft, 1);
  assert.equal(calculateSummary(february, targetVnd, 750, '2028-03-01').daysLeft, 0);
});
