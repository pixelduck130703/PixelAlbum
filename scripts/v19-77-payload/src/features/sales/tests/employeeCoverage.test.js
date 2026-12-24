import test from 'node:test';
import assert from 'node:assert/strict';
import { hasSalesActivity, mergeEmployeeRoster, summarizeEmployeeTargets, eligibleEmployees, rankingRowsForEmployees } from '../models/employeeCoverage.js';
import { PROGRESS_COLORS, progressColor } from '../models/salesDashboardModel.js';
import { readFileSync } from 'node:fs';

const roster = [
  { id:'thao', name:'THAO MKT BBG' }, // synthetic fixture, not actual Pancake data
  { id:'an', name:'An' }, { id:'zero',name:'Nhân viên chưa có đơn' },
  { id:'goal',name:'Nhân viên có mục tiêu' },
];
const rows = [
  { employeeId:'an',name:'An',revenueThb:2500,orders:10 },
  { employeeId:'thao',name:'THAO MKT BBG',revenueThb:0,orders:2 },
  { employeeId:'refund',name:'Hoàn đơn',revenueThb:-10,orders:0 },
  { employeeId:'unknown',name:'Nhân viên ngoài danh sách (unknown)',revenueThb:300,orders:1 },
  { employeeId:'__unassigned__',name:'Chưa phân công',revenueThb:100,orders:1 },
];

test('employee with orders and zero sales remains searchable and eligible',()=>{
  const people=mergeEmployeeRoster(roster,rows);
  const eligible=eligibleEmployees(people,rows,['goal']);
  assert.ok(eligible.some(p=>p.id==='thao'));
  assert.ok(eligible.some(p=>p.id==='goal'));
  assert.ok(eligible.some(p=>p.id==='refund'));
  assert.ok(people.some(p=>p.id==='zero'));
  assert.ok(!eligible.some(p=>p.id==='zero'));
  assert.ok(people.some(p=>p.id==='unknown'));
  assert.ok(eligible.some(p=>p.id==='unknown'));
  assert.ok(!people.some(p=>p.id==='__unassigned__'));
  assert.equal(hasSalesActivity({orders:0,revenueThb:0}), false);
});
test('a selected verified employee or assigned target may have zero sales only after a complete report',()=>{
  const people=mergeEmployeeRoster(roster,rows);
  const active=eligibleEmployees(people,rows,['goal'],['zero']);
  const report={rows,targetVndByEmployee:{goal:4000000}};
  const ranked=rankingRowsForEmployees(report,active);
  assert.equal(ranked[0].employeeId,'an');
  assert.equal(ranked.find(p=>p.employeeId==='thao').orders,2);
  assert.equal(ranked.find(p=>p.employeeId==='thao').revenueThb,0);
  assert.equal(ranked.find(p=>p.employeeId==='zero').orders,0);
  assert.equal(ranked.find(p=>p.employeeId==='goal').targetVnd,4000000);
  assert.deepEqual(rankingRowsForEmployees(null,active),[]);
  assert.deepEqual(rankingRowsForEmployees(report,active,[]),[]);
  assert.deepEqual(rankingRowsForEmployees(report,active,['thao']).map(p=>p.employeeId),['thao']);
});
test('warehouse scope never adds people solely from unfiltered report or target',()=>{
  const people=mergeEmployeeRoster([roster[1]],rows,false);
  assert.deepEqual(eligibleEmployees(people,rows,['goal'],['thao']).map(p=>p.id),['an']);
});
test('merge verified named roster and report without duplicates or fake identities',()=>{
  const people=mergeEmployeeRoster(roster,[...rows,{employeeId:'an',name:'An alternate',avatarUrl:'avatar'}]);
  assert.equal(people.filter(p=>p.id==='an').length,1);
  assert.equal(people.find(p=>p.id==='an').name,'An');
  assert.equal(people.find(p=>p.id==='an').avatarUrl,'avatar');
  assert.ok(mergeEmployeeRoster(roster,rows,true,true).some(p=>p.id==='__unassigned__'));
});
test('target coverage independent across months, no invented amount for incomplete periods',()=>{
  const result=summarizeEmployeeTargets([{'goal:2026-11':100,'thao:2026-11':500},{'goal:2026-12':200,'zero:2026-12':0}],['2026-11','2026-12']);
  assert.deepEqual(result.targetEmployeeIds,['goal','thao']);
  assert.deepEqual({...result.targetVndByEmployee},{goal:300});
});
test('legend has exactly ten marks, but zero progress color is retained',()=>{
  const jsx=readFileSync(new URL('../SalesDashboard.jsx',import.meta.url),'utf8');
  const css=readFileSync(new URL('../SalesDashboard.css',import.meta.url),'utf8');
  assert.equal(PROGRESS_COLORS.slice(1).length,10);
  assert.equal(progressColor(0),PROGRESS_COLORS[0]);
  assert.match(jsx,/PROGRESS_COLORS\.slice\(1\).*\(i \+ 1\) \* 10/);
  assert.match(css,/\.sd-legend \{[^}]*repeat\(10,minmax\(0,1fr\)\)/);
});
