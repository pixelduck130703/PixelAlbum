import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {valleyClosingRate,valleyDailyCsvRow} from '../models/valleyAdCostModel.js';
import {CAMPAIGN_COLUMNS,campaignExcelTotal,campaignExcelRow,campaignMetrics,campaignTotals} from '../models/valleyCampaignModel.js';

test('TLC is order count divided by DATA; monthly is weighted, zero/unknown denominator is not fabricated',()=>{
  const a=valleyClosingRate(14,274),b=valleyClosingRate(14,150),month=valleyClosingRate(28,424);
  assert.equal((a*100).toFixed(2),'5.11');assert.equal((b*100).toFixed(2),'9.33');
  assert.equal((month*100).toFixed(2),'6.60');assert.notEqual(month,(a+b)/2);
  assert.equal(valleyClosingRate(0,150),0);
  assert.equal(valleyClosingRate(4,2),2); // never cap the actual ratio
  for(const [orders,data] of [[14,0],[0,0],[null,150],[undefined,12],[14,null],[14,undefined],[-1,1],[1,-1],[NaN,1],[1,NaN],[Infinity,1],[14,'274'],[1,Number.MIN_VALUE]])assert.equal(valleyClosingRate(orders,data),null);
  assert.equal(valleyDailyCsvRow({date:'2027-01-02',orders:0,recorded:true,revenueThb:0},{data:150},750)[8],'0.00');
  assert.equal(valleyDailyCsvRow({date:'2027-01-03',orders:null},{data:150},750)[8],'');
});

test('TLC immediately precedes CP/DS in the daily header, row and footer; Campaign metric columns share available width',()=>{
  const read=rel=>readFileSync(new URL(rel,import.meta.url),'utf8');
  const dashboard=read('../SalesDashboard.jsx'),dailyCss=read('../components/ValleyAdCost.css');
  const campaign=read('../components/ValleyCampaignDialog.jsx'),campCss=read('../components/ValleyCampaignDialog.css');
  assert.match(dashboard,/sd-daily-col-tlc"\/><col className="sd-daily-col-ratio"/);
  assert.match(dashboard,/>TLC<\/th><th[^>]*>CP\/DS<\/th>/);
  assert.match(dashboard,/<ValleyClosingRateCell orders=\{r.orders\} data=\{adsCosts\?\.days.get\(r.date\)\?\.data\}\/><ValleyAdRatioCell/);
  assert.match(dashboard,/summary.orders:null\} data=\{adsCosts\?\.totals.data\} total\/><ValleyAdRatioCell/);
  assert.match(dailyCss,/\.sd-daily-col-tlc \{width:7.4%;\}/);
  assert.match(campaign,/<colgroup>\{canControl&&/);
  assert.match(campaign,/col key=\{key\} className=\{key==='name'\?'vcd-col-name':'vcd-col-metric'\}/);
  assert.match(campCss,/\.vcd-table col\.vcd-col-metric\{width:auto\}/);
  assert.match(campCss,/\.vcd-table :is\(th,td\)\{text-align:center;vertical-align:middle/);
  assert.equal(CAMPAIGN_COLUMNS[7][0],'purchases');assert.equal(CAMPAIGN_COLUMNS[8][0],'cpds');
});
