import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {campaignMetrics,campaignTotals,campaignPage,filterCampaigns,sortCampaigns,campaignExcelTotal} from '../models/valleyCampaignModel.js';
const row={accountId:'11',currency:'VND',impressions:1000,clicks:50,messages:2,comments:3,purchases:1,results:[],kind:'scale',pancakeRevenueThb:1000};
const data=Array.from({length:120},(_,i)=>({...row,id:String(i+1),name:'HUNG '+(i<60?'VCL':'BMS')+' NHAN '+i,accountId:i<90?'11':'22',spend:1000*(120-i),budget:{type:'daily',amount:i%2?62000:152000},status:i%2?'PAUSED':'ACTIVE'}));
const metrics=campaignMetrics(data,750,3);
const sorted=sortCampaigns(metrics,'cost','desc');
function check(view,expected){
  assert.deepEqual(view.rows.map(r=>r.id),expected.map(r=>r.id));
  assert.deepEqual(view.totals,campaignTotals(expected));
  assert.equal(view.totals.budget.daily,expected.reduce((v,r)=>v+r.budgetVnd,0));
}
test('footer calculates only 50 visible rows, next page and last page recalculate',()=>{
  check(campaignPage(sorted,0,50),sorted.slice(0,50));
  check(campaignPage(sorted,1,50),sorted.slice(50,100));
  const last=campaignPage(sorted,2,50);
  check(last,sorted.slice(100));
  assert.equal(last.pages,3);assert.equal(last.currentPage,2);
  assert.equal(campaignPage(sorted,0,50).totals.budget.daily,5350000);
  assert.equal(last.totals.budget.daily,2140000);
  assert.notEqual(campaignPage(sorted,0,50).totals.base,campaignTotals(sorted).base);
});
test('page code and campaign name chips intersect; account, status, sort and empty results recalculate',()=>{
  const filtered=filterCampaigns(metrics,{keywords:['hung','vcl']});
  assert.equal(filtered.length,60);
  check(campaignPage(sortCampaigns(filtered,'cost','desc'),0,50),filtered.slice(0,50));
  check(campaignPage(sortCampaigns(filtered,'cost','desc'),1,50),filtered.slice(50));
  const bms=filterCampaigns(metrics,{keywords:['BMS'],accountIds:['22'],status:'off'});
  assert.equal(bms.length,15);
  const asc=sortCampaigns(bms,'cost','asc');
  const page=campaignPage(asc,5,50);
  check(page,asc);assert.equal(page.currentPage,0);
  assert.equal(page.totals.budget.daily,15*62000);
  assert.equal(page.totals.statuses.off,15);
  const empty=campaignPage(filterCampaigns(metrics,{keywords:['NOT_FOUND']}),3,50);
  assert.equal(empty.currentPage,0);assert.equal(empty.rows.length,0);assert.equal(empty.totals.cost,0);assert.equal(empty.totals.base,0);
  assert.equal(empty.totals.budget.daily,null);
});
test('footer and tbody share one page, export separately totals every exported filtered row',()=>{
  const component=fs.readFileSync(new URL('../components/ValleyCampaignDialog.jsx',import.meta.url),'utf8');
  assert.ok(component.includes('rows:visibleRows}=useMemo(()=>campaignPage(sorted,page,PAGE_SIZE)'));
  assert.ok(component.includes('<tbody>{visibleRows.map('));
  assert.ok(component.includes('totalCell(dayTotals,key,filtered.length)'));
  assert.ok(!component.includes('vcd-total-page'));
  assert.ok(component.includes('const dayTotals=useMemo(()=>campaignTotals(filtered),[filtered])'));
  assert.ok(component.includes('exportExcel(sorted,dayTotals,'));
  assert.equal(campaignExcelTotal(campaignTotals(sorted)).budget,12840000);
});
