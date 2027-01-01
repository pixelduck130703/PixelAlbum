import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignCommand,confirmedMetadata,nativeBudget,validBudgetInput} from '../models/valleyCampaignControlModel.js';
import {campaignMetrics,campaignTotals} from '../models/valleyCampaignModel.js';
const row={id:'123',accountId:'11',name:'HUNG',currency:'VND',configuredStatus:'ACTIVE',status:'PENDING_REVIEW',budget:{type:'daily',amount:152000},spend:100000,pancakeRevenueThb:1000,impressions:1000,clicks:10,messages:3,comments:1,purchases:1,results:[]};
test('uses configured status rather than delivery; submits exact native budget and stale expectation',()=>{
  assert.deepEqual(campaignCommand({row,action:'status',employeeId:'a'}),{employeeId:'a',accountId:'11',campaignId:'123',currency:'VND',action:'status',expectedStatus:'ACTIVE',nextStatus:'PAUSED'});
  const t={...row,currency:'THB',budget:{type:'lifetime',amount:123.45}};
  assert.equal(nativeBudget(t),'123.45');assert.equal(campaignCommand({row:t,employeeId:'a',action:'budget'},'150.03').expectedAmount,'123.45');
  assert.equal(validBudgetInput('150.03','THB'),true);assert.equal(validBudgetInput('150.03','VND'),false);
});
test('verified row patch changes metadata only; spend, CP/DS, fee and filtered totals unchanged',()=>{
  const data={success:true,campaign:{...row,configuredStatus:'PAUSED',status:'PAUSED',budget:{type:'daily',amount:162000},spend:0,pancakeRevenueThb:0}};
  const before=campaignTotals(campaignMetrics([row],750,3)),after=campaignTotals(campaignMetrics([{...row,...confirmedMetadata(data,row)}],750,3));
  assert.equal(after.cost,before.cost);assert.equal(after.cpds,before.cpds);assert.equal(after.budget.daily,162000);
  assert.throws(()=>confirmedMetadata({...data,campaign:{...data.campaign,id:'999'}},row));
  assert.throws(()=>confirmedMetadata({...data,campaign:{...data.campaign,budget:{type:'daily',amount:1.2}}},row));
});
