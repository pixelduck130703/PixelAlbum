import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculateSalesChartGuides } from '../models/salesChartGuides.js';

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
