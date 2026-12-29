import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dayOrderOverview,dayOrderStatusTone} from '../models/dayOrderPresentation.js';

test('same count and different report sales/order value keep the separate numbers',()=>{
  const orders=Array.from({length:13},(_,i)=>({amountThb:i<6?1198:599}));
  const o=dayOrderOverview({recorded:true,revenueThb:11733,orders:13},{expectedCount:13},orders);
  assert.deepEqual(o,{reportCount:13,detailCount:13,reportAmount:11733,detailAmount:11381,amountMissing:false,countMismatch:false,apiMismatch:false,adjustment:''});
});
test('unknown, zero, incomplete amounts, scope, API mismatch and temporary forecast stay distinct',()=>{
  const pending=dayOrderOverview({recorded:false,orders:null},null,[]);
  assert.equal(pending.reportAmount,null);assert.equal(pending.detailAmount,null);assert.equal(pending.detailCount,null);
  const missing=dayOrderOverview({recorded:true,revenueThb:0,orders:5,temporaryAdjusted:true},{expectedCount:8},[{amountThb:null}]);
  assert.equal(missing.reportAmount,0);assert.equal(missing.detailAmount,null);assert.equal(missing.amountMissing,true);assert.equal(missing.countMismatch,true);assert.equal(missing.apiMismatch,true);assert.equal(missing.adjustment,'Điều chỉnh tạm');
  const scoped=dayOrderOverview(null,{expectedCount:8},[],['w']);
  assert.equal(scoped.reportCount,null);assert.equal(scoped.detailAmount,0);assert.equal(scoped.detailCount,0);assert.equal(scoped.countMismatch,false);
  const forecast=dayOrderOverview({recorded:true,revenueThb:1200,orders:null,temporaryForecast:true},null,[]);
  assert.equal(forecast.adjustment,'Dự kiến');assert.equal(forecast.reportAmount,1200);assert.equal(forecast.detailCount,null);
  const unadjusted=dayOrderOverview({recorded:true,revenueThb:0,orders:0},{expectedCount:0},[]);
  assert.equal(unadjusted.detailAmount,0);assert.equal(unadjusted.countMismatch,false);
});
test('status presentation never replaces raw Pancake status; layout is scoped to daily drawer',()=>{
  assert.equal(dayOrderStatusTone(1),'confirmed');assert.equal(dayOrderStatusTone(17),'pending');assert.equal(dayOrderStatusTone(6),'cancelled');assert.equal(dayOrderStatusTone(null),'neutral');
  const jsx=readFileSync(new URL('../components/DayOrdersDrawer.jsx',import.meta.url),'utf8');
  const css=readFileSync(new URL('../components/DayOrdersDrawer.css',import.meta.url),'utf8');
  assert.equal((jsx.match(/className="sd-day-detail-summary"/g)||[]).length,1);
  assert.match(jsx,/Đơn chi tiết \/ báo cáo/);
  assert.match(jsx,/overview\.countMismatch\|\|overview\.apiMismatch\|\|data\.truncated/);
  assert.match(jsx,/<details className="sd-day-detail-reconciliation">/);
  assert.match(jsx,/\{o\.statusName\|\|'—'\}/);
  assert.match(jsx,/downloadCsv\(date,filtered\)/);
  assert.match(jsx,/state\.key===requestKey/);
  assert.match(css,/@media \(max-width: 767px\)/);
  assert.match(css,/\.sd-root \.sd-day-detail-v1985 \.sd-day-drawer-table tbody tr/);
});
