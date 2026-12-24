import test from 'node:test';
import assert from 'node:assert/strict';
import { dailyRanksFromReport } from '../models/dailyRankFromReport.js';

test('same sales sort order as ranking page, names break equal-sales ties', () => {
  const report = {
    rows: [
      { employeeId: 'a', name: 'An' },
      { employeeId: 'b', name: 'Bình' },
      { employeeId: 'c', name: 'Chi' },
      { employeeId: 'gone', name: 'Nhân viên ngoài danh sách (gone)' },
      { employeeId: '__unassigned__', name: 'Chưa phân công' },
    ],
    employeeDaily: [
      { date: '2026-12-15', employeeId: 'b', revenueThb: 100 },
      { date: '2026-12-15', employeeId: 'a', revenueThb: 100 },
      { date: '2026-12-15', employeeId: 'c', revenueThb: 80 },
      { date: '2026-12-15', employeeId: 'gone', revenueThb: 10000 },
      { date: '2026-12-15', employeeId: '__unassigned__', revenueThb: 20000 },
      { date: '2026-12-14', employeeId: 'c', revenueThb: 120 },
    ],
  };
  assert.deepEqual(dailyRanksFromReport(report, 'a', 'marketing'), { '2026-12-15': 2 });
  assert.deepEqual(dailyRanksFromReport(report, 'b', 'marketing'), { '2026-12-15': 3 });
  assert.deepEqual(dailyRanksFromReport(report, 'c', 'marketing'), { '2026-12-15': 4, '2026-12-14': 1 });
  assert.deepEqual(dailyRanksFromReport(report, 'gone', 'marketing'), { '2026-12-15': 1 });
  assert.deepEqual(dailyRanksFromReport(report, 'b', 'sale'), { '2026-12-15': 4 });
});

test('rank is based on original sales, no rank for zero/unknown days, no price fallback', () => {
  const report = {
    rows: [{ employeeId: 'a', name: 'A' }, { employeeId: 'b', name: 'B' }],
    employeeDaily: [
      { date: '2026-12-15', employeeId: 'a', revenueThb: 0 },
      { date: '2026-12-15', employeeId: 'b', revenueThb: 100 },
      { date: '2026-12-16', employeeId: 'a', revenueThb: null },
    ],
  };
  assert.deepEqual(dailyRanksFromReport(report, 'a'), {});
  assert.deepEqual(dailyRanksFromReport(report, 'b'), { '2026-12-15': 1 });
});

test('handles extra groups of same employee and stable same-name tie by ID', () => {
  const report = {
    rows: [{ employeeId: '2', name: 'ABC' }, { employeeId: '1', name: 'ABC' }],
    employeeDaily: [
      { date: '2026-12-15', employeeId: '1', revenueThb: 50 },
      { date: '2026-12-15', employeeId: '1', revenueThb: 50 },
      { date: '2026-12-15', employeeId: '2', revenueThb: 100 },
    ],
  };
  assert.deepEqual(dailyRanksFromReport(report, '1'), { '2026-12-15': 1 });
  assert.deepEqual(dailyRanksFromReport(report, '2'), { '2026-12-15': 2 });
});
