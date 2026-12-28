import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildRows, groupWeeklyRows, fullWeekRange, weeklyRevenueThb} from '../models/salesDashboardModel.js';

test('1-6 Dec includes 30 Nov and excludes out-of-week dates',()=>{
  const rows=buildRows('2026-12',[
    {date:'2026-12-01',orders:18,revenueThb:15665},
    {date:'2026-12-02',orders:27,revenueThb:28426},
  ]);
  const neighbors=[{date:'2026-11-30',recorded:true,revenueThb:10000}];
  const weeks=groupWeeklyRows(rows,750,neighbors,{previous:true,next:true});
  assert.deepEqual([weeks[0].startDate,weeks[0].endDate],['2026-11-30','2026-12-06']);
  assert.equal(weeks[0].totalVnd,(10000+15665+28426)*750);
  assert.equal(weeks[0].rows.length,6);
});
test('December 28-Jan 3 includes January daily and does not alter December month',()=>{
  const rows=buildRows('2026-12',[{date:'2026-12-31',orders:1,revenueThb:300}]);
  const neighbor=[{date:'2027-01-01',recorded:true,revenueThb:400}];
  const week=groupWeeklyRows(rows,780,neighbor,{previous:true,next:true}).at(-1);
  assert.deepEqual([week.startDate,week.endDate],['2026-12-28','2027-01-03']);
  assert.equal(week.totalVnd,(300+400)*780);
  assert.equal(week.rows.at(-1).date,'2026-12-31');
  assert.equal(rows.reduce((sum,row)=>sum+(row.revenueThb||0),0),300);
});
test('pending adjacent query does not silently display an incorrect partial total',()=>{
  const rows=buildRows('2026-12',[{date:'2026-12-02',orders:1,revenueThb:120}]);
  const week=groupWeeklyRows(rows,750,[],{previous:false,next:true})[0];
  assert.equal(week.pending,true);
  assert.equal(week.totalVnd,null);
});
test('fullWeekRange returns exact Monday to Sunday across year',()=>{
  assert.deepEqual(fullWeekRange('2027-01-01'),{startDate:'2026-12-28',endDate:'2027-01-03'});
});

test('V19.81: tổng THB của tuần giáp tháng trước/sau dùng chung, tháng và các cột không đổi', () => {
  const rows = buildRows('2026-12', [
    { date: '2026-12-01', orders: 17, revenueThb: 13_000 },
    { date: '2026-12-02', orders: 31, revenueThb: 30_000 },
    { date: '2026-12-28', orders: 6, revenueThb: 6800 },
  ]);
  const neighboring = [
    { date: '2026-11-30', recorded: true, revenueThb: 20_000 },
    { date: '2027-01-01', recorded: true, revenueThb: 5000, temporaryForecast: true },
    { date: '2027-01-04', recorded: true, revenueThb: 999_999 },
  ];
  for (const rate of [750, 780, 765.23]) {
    const weeks = groupWeeklyRows(rows, rate, neighboring, { previous: true, next: true });
    assert.ok(Math.abs(weeklyRevenueThb(weeks[0], rate) - 63_000) < 1e-8);
    assert.ok(Math.abs(weeklyRevenueThb(weeks.at(-1), rate) - 11_800) < 1e-8);
    assert.equal(weeks.at(-1).hasForecast, true);
    assert.equal(weeks[0].hasForecast, false);
    assert.equal(weeks.flatMap(w => w.rows).length, 31);
    assert.equal(weeks.flatMap(w => w.rows).some(r => !r.date.startsWith('2026-12')), false);
    assert.equal(rows.reduce((sum, r) => sum + (r.revenueThb ?? 0), 0), 49_800);
    const incomplete = groupWeeklyRows(rows, rate, neighboring, { previous: false, next: true });
    assert.equal(weeklyRevenueThb(incomplete[0], rate), null);
    assert.ok(Math.abs(weeklyRevenueThb(incomplete.at(-1), rate) - 11_800) < 1e-8);
  }
});
test('tổng tuần chưa có dữ liệu là null; tuần thực sự có doanh thu 0 vẫn là 0', () => {
  assert.equal(weeklyRevenueThb({ totalVnd: null }, 750), null);
  assert.equal(weeklyRevenueThb({ totalVnd: 0 }, 750), 0);
  assert.equal(weeklyRevenueThb({ totalVnd: 500, pending: true }, 750), null);
  assert.equal(weeklyRevenueThb({ totalVnd: 500 }, 0), null);
  assert.equal(weeklyRevenueThb({ totalVnd: 500 }, NaN), null);
});
