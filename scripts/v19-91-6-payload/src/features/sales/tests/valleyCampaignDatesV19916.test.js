import test from 'node:test';
import assert from 'node:assert/strict';
import {addDays,monthShift,monthEnd,rangeValid,initialCampaignRange,campaignPresets,calendarDays} from '../models/valleyCampaignDates.js';
import {campaignResultLabel,validateCampaignReport,campaignMetrics,campaignTotals} from '../models/valleyCampaignModel.js';
import fs from 'node:fs';
test('calendar and Bangkok-date presets support year boundary without changing sales dashboard month',()=>{
  const today='2027-01-01',p=Object.fromEntries(campaignPresets(today,'2026-12'));
  assert.deepEqual(p['Hôm qua'],{start:'2026-12-31',end:'2026-12-31'});
  assert.deepEqual(p['14 ngày qua'],{start:'2026-12-19',end:today});
  assert.deepEqual(p['Tuần này'],{start:'2026-12-28',end:today});
  assert.deepEqual(p['Tuần trước'],{start:'2026-12-21',end:'2026-12-27'});
  assert.deepEqual(p['Tháng trước'],{start:'2026-12-01',end:'2026-12-31'});
  assert.deepEqual(initialCampaignRange('2026-12',today),p['Tháng trước']);
  assert.deepEqual(initialCampaignRange('2027-02',today),p['Hôm nay']);
  assert.equal(monthShift('2026-12',1),'2027-01');assert.equal(monthEnd('2028-02'),'2028-02-29');
  assert.equal(calendarDays('2027-01').filter(Boolean).length,31);
  assert.equal(calendarDays('2027-01').slice(0,4).every(v=>v===null),true);
  assert.equal(addDays('2026-12-31',1),today);
  assert.equal(rangeValid({start:'2026-12-31',end:today},today),true);
  assert.equal(rangeValid({start:'2026-09-30',end:today},today),false);
  assert.equal(rangeValid({start:'2026-12-31',end:'2027-01-02'},today),false);
});
test('verified result labels preserved even for missing numbers; null is not zero',()=>{
  assert.equal(campaignResultLabel('actions:onsite_conversion.purchase'),'Lượt mua trên Meta');
  assert.equal(campaignResultLabel('actions:onsite_conversion.lead_grouped'),'Khách hàng tiềm năng trên Meta');
  assert.equal(campaignResultLabel('actions:purchase'),'Lượt mua');
  assert.equal(campaignResultLabel('some_unknown'),'some_unknown');
  const row={id:'1',accountId:'11',name:'HUNG',currency:'VND',spend:100,impressions:100,clicks:10,messages:1,comments:1,purchases:0,results:[{indicator:'actions:onsite_conversion.purchase',value:null}],budget:null,kind:'scale',status:null};
  const report={success:true,employeeId:'a',month:'2026-12',start:'2026-12-31',end:'2027-01-01',feePercent:3,updatedAt:'2027-01-01T00:00:00Z',rows:[row],accounts:[{id:'11',name:'A',currency:'VND'}]};
  assert.equal(validateCampaignReport(report,'a',report.month,report.start,report.end),report);
  const metrics=campaignMetrics(report.rows,750,3);assert.equal(metrics[0].result,null);assert.equal(campaignTotals(metrics).result,null);
});
test('only inline Campaign section after chart; old modal triggers removed',()=>{
  const dashboard=fs.readFileSync(new URL('../SalesDashboard.jsx',import.meta.url),'utf8'),component=fs.readFileSync(new URL('../components/ValleyCampaignDialog.jsx',import.meta.url),'utf8'),cost=fs.readFileSync(new URL('../components/ValleyAdCost.jsx',import.meta.url),'utf8');
  assert.ok(dashboard.lastIndexOf('<ValleyCampaignTable')>dashboard.lastIndexOf('<SalesRevenueChart'));
  assert.ok(dashboard.includes('{valleyOnly&&<ValleyCampaignTable'));
  assert.ok(!dashboard.includes('openCampaigns'));assert.ok(!cost.includes('Chi tiết Camp'));
  assert.ok(component.includes('className="sd-panel vcd-section"'));assert.ok(!component.includes('<dialog'));assert.ok(!component.includes('Xem báo cáo'));
});
