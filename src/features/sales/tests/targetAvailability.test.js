import test from 'node:test';
import assert from 'node:assert/strict';
import { targetResult, attachRankingTargets, rankingTargetMonths } from '../models/targetAvailability.js';
import { calculateSummary } from '../models/salesDashboardModel.js';
import { rankingRowsForEmployees } from '../models/employeeCoverage.js';

const key = 'marketing:2026-12-01:2026-12-20';
const months = ['2026-12'];
const report = { rows:[{employeeId:'a',name:'A',orders:2,revenueThb:1250}], updatedAt:'2026-12-20T00:00:00Z' };
const empty = {key:'', targets:null,error:''};
const success = {targets:[{'a:2026-12':700000,'b:2026-12':300000}],canEdit:true};
test('Pancake revenue available immediately while Neon target call is pending', () => {
  const merged = attachRankingTargets(report,empty,months,key);
  assert.equal(merged.targetPending,true);
  assert.equal(merged.rows[0].revenueThb,1250);
  assert.equal(merged.rows[0].orders,2);
  assert.equal(merged.rows[0].targetVnd,null);
});
test('no cache: real sales persist with missing goal, never 0 completion or artificial target', () => {
  const failed = targetResult(empty,key,null,'quota');
  assert.equal(failed.canEdit,false);
  assert.equal(failed.targets,null);
  const merged = attachRankingTargets(report,failed,months,key);
  assert.equal(merged.targetError,true);
  assert.equal(merged.targetCached,false);
  assert.equal(merged.rows[0].targetVnd,null);
  const summary = calculateSummary([{date:'2026-12-01',recorded:true,revenueThb:1250,orders:2}],null,750,'2026-12-20');
  assert.equal(summary.revenueVnd,937500);
  assert.equal(summary.ratio,null);
  assert.equal(summary.remainingVnd,null);
});
test('offline uses only same-scope previously saved values; recovery updates targets and restores edit permission', () => {
  const good = targetResult(empty,key,success);
  const failed = targetResult(good,key,null,'quota');
  const merged = attachRankingTargets(report,failed,months,key);
  assert.equal(merged.targetCached,true);
  assert.equal(merged.rows[0].targetVnd,700000);
  assert.equal(merged.rows[0].revenueThb,1250);
  assert.deepEqual(merged.targetEmployeeIds,['a','b']);
  assert.equal(rankingRowsForEmployees(merged,[{id:'b',name:'B'}])[0].targetVnd,300000);
  const changed = targetResult(good,'sale:'+key,null,'quota');
  assert.equal(changed.targets,null);
  const restored = targetResult(failed,key,{targets:[{'a:2026-12':800000}],canEdit:true});
  assert.equal(restored.canEdit,true);
  assert.equal(restored.error,'');
  assert.equal(attachRankingTargets(report,restored,months,key).rows[0].targetVnd,800000);
});
test('explicit backend stale response cannot enable editing', () => {
  const state = targetResult(empty,key,{...success,targetOffline:true});
  assert.equal(state.canEdit,false);
  assert.equal(attachRankingTargets(report,state,months,key).targetCached,true);
});
test('Marketing range and Sale single-month goal semantics stay intact', () => {
  assert.deepEqual(rankingTargetMonths('marketing','2026-11-30','2026-12-03'),['2026-11','2026-12']);
  assert.deepEqual(rankingTargetMonths('sale','2026-11-30','2026-12-03'),[]);
  assert.deepEqual(rankingTargetMonths('sale','2026-12-01','2026-12-20'),months);
  const state=targetResult(empty,key,{targets:[{'a:2026-11':10},{'a:2026-12':20}],canEdit:false});
  assert.equal(attachRankingTargets(report,state,['2026-11','2026-12'],key).rows[0].targetVnd,30);
  assert.equal(attachRankingTargets(report,state,['2026-11','2026-12','2027-01'],key).rows[0].targetVnd,null);
});
