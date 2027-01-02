import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {CAMPAIGN_COLUMNS,campaignMetrics,campaignTotals,campaignExcelRow,campaignExcelTotal,sortCampaigns} from '../models/valleyCampaignModel.js';
import {defaultCampaignRange,campaignPresets} from '../models/valleyCampaignDates.js';

test('default campaign selection is always only today, report month preset remains independent',()=>{
  assert.deepEqual(defaultCampaignRange('2027-01-01'),{start:'2027-01-01',end:'2027-01-01'});
  assert.deepEqual(defaultCampaignRange('2027-02-13'),{start:'2027-02-13',end:'2027-02-13'});
  const presets=Object.fromEntries(campaignPresets('2027-01-01','2026-12'));
  assert.deepEqual(presets['Tháng báo cáo'],{start:'2026-12-01',end:'2026-12-31'});
  assert.deepEqual(presets['Hôm nay'],defaultCampaignRange('2027-01-01'));
});
test('exact 12 columns with original spend and fee-inclusive spend; no result column',()=>{
  assert.deepEqual(CAMPAIGN_COLUMNS.map(c=>c[0]),['name','status','cost','budget','base','data','priceData','purchases','cpds','cpc','ctr','cpm']);
  assert.deepEqual(CAMPAIGN_COLUMNS.map(c=>c[1]),['Chiến dịch','Phân phối','TCT + P','Ngân sách','Chi tiêu','DATA - H','GIÁ DATA - H','Lượt mua','CP/DS - H','CPC','CTR','CPM']);
});
test('original expenditure VND conversion, totals and sortable raw spend; Excel uses identical order/values',()=>{
  const row={id:'1',accountId:'11',name:'HUNG',currency:'VND',spend:100000,impressions:100,clicks:10,messages:1,comments:1,purchases:0,results:[],budget:{type:'daily',amount:62000},kind:'scale',status:'ACTIVE'};
  const rows=campaignMetrics([row,{...row,id:'2',currency:'THB',spend:100},{...row,id:'3',spend:0}],750,3);
  assert.deepEqual(rows.map(r=>r.base),[100000,75000,0]);
  assert.deepEqual(rows.map(r=>Math.round(r.cost)),[103000,77250,0]);
  const totals=campaignTotals(rows);
  assert.equal(totals.base,175000);assert.equal(Math.round(totals.cost),180250);
  assert.deepEqual(sortCampaigns(rows,'base','asc').map(r=>r.id),['3','2','1']);
  assert.deepEqual(Object.keys(campaignExcelRow(rows[0])),CAMPAIGN_COLUMNS.map(c=>c[0]));
  assert.equal(campaignExcelRow(rows[0]).base,100000);assert.equal(campaignExcelRow(rows[2]).base,0);
  assert.equal(campaignExcelTotal(totals).base,175000);
  assert.deepEqual(Object.keys(campaignExcelTotal(totals)),CAMPAIGN_COLUMNS.map(c=>c[0]));
  assert.equal(Math.round(campaignExcelTotal(totals).cost),180250);
  assert.ok(!('result' in campaignExcelTotal(totals)));
});
test('table and Excel render raw spend as VND, initialized to today',()=>{
  const component=fs.readFileSync(new URL('../components/ValleyCampaignDialog.jsx',import.meta.url),'utf8');
  assert.ok(component.includes("useState(()=>defaultCampaignRange(today))"));
  assert.ok(component.includes("['cost','base','priceData','cpc','cpm']"));
  assert.ok(component.includes("['budget','cost','base','priceData','cpc','cpm']"));
  assert.ok(component.includes('sheet.addRow(campaignExcelRow(r))'));
  assert.ok(!component.includes("col==='result'"));
});
