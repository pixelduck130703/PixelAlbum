import test from 'node:test';
import assert from 'node:assert/strict';
import {CAMPAIGN_COLUMNS,campaignMetrics,filterCampaigns,campaignTotals,sortCampaigns,validateCampaignReport} from '../models/valleyCampaignModel.js';
const rows=[
  {id:'100',accountId:'11',name:'HÙNG VCL NHAN',currency:'VND',spend:1000,impressions:100,clicks:10,messages:2,comments:3,purchases:1,results:[{indicator:'x',value:1}],budget:{type:'daily',amount:1000},kind:'scale',status:'ACTIVE'},
  {id:'101',accountId:'22',name:'XZ HUNG VCL',currency:'THB',spend:10,impressions:900,clicks:20,messages:0,comments:0,purchases:2,results:[{indicator:'y',value:2}],budget:null,kind:'test',status:'PAUSED'},
  {id:'102',accountId:'11',name:'HUNG BMS NHAN',currency:'VND',spend:100,impressions:10,clicks:null,messages:null,comments:null,purchases:null,results:[],budget:null,kind:'scale',status:null}
];
const metrics=campaignMetrics(rows,750,3);
test('12 requested columns, fees + currency, exact DATA, nulls, and weighted aggregate',()=>{
  assert.equal(CAMPAIGN_COLUMNS.length,12);
  assert.equal(metrics[0].cost,1030);assert.equal(metrics[0].data,5);assert.equal(metrics[0].priceData,206);
  assert.equal(metrics[1].cost,7725);assert.equal(metrics[1].priceData,null);assert.equal(metrics[0].cpds,null);
  const t=campaignTotals(metrics.slice(0,2));assert.equal(t.cost,8755);assert.equal(t.data,5);assert.equal(t.priceData,1751);
  assert.equal(t.cpc,8500/30);assert.equal(t.ctr,.03);assert.equal(t.cpm,8500);assert.equal(t.result,null);assert.equal(t.purchases,3);
  const partial=campaignTotals(metrics);assert.equal(partial.data,5);assert.equal(partial.cpc,8500/30);
  assert.deepEqual(partial.coverage.data,{known:2,total:3});assert.deepEqual(partial.coverage.cpc,{known:2,total:3});
});
test('AND keyword, accent insensitive, account dropdown, kind and status; unknown values last',()=>{
  assert.deepEqual(filterCampaigns(metrics,{keywords:['hung','nhan'],accountIds:['11']}).map(r=>r.id),['100','102']);
  assert.deepEqual(filterCampaigns(metrics,{keywords:['Hung','VCL'],kind:'test',status:'off'}).map(r=>r.id),['101']);
  assert.equal(filterCampaigns(metrics,{accountIds:[]}).length,0);
  assert.deepEqual(sortCampaigns(metrics,'priceData','desc').map(r=>r.id),['100','101','102']);
  assert.deepEqual(sortCampaigns(metrics,'cost','desc').map(r=>r.id),['101','100','102']);
});
test('reject report wrong date or account, duplicate row; allow missing metrics',()=>{
  const r={success:true,employeeId:'a',month:'2026-12',start:'2026-12-01',end:'2026-12-31',feePercent:3,updatedAt:'2027-01-01T00:00:00Z',accounts:[{id:'11',name:'A',currency:'VND'},{id:'22',name:'B',currency:'THB'}],rows};
  assert.equal(validateCampaignReport(r,'a','2026-12',r.start,r.end),r);
  assert.throws(()=>validateCampaignReport(r,'a','2026-12',r.start,'2026-12-30'));
  assert.throws(()=>validateCampaignReport({...r,rows:[...rows,rows[0]]},'a','2026-12',r.start,r.end));
  assert.throws(()=>validateCampaignReport({...r,rows:[{...rows[0],accountId:'99'}]},'a','2026-12',r.start,r.end));
});
