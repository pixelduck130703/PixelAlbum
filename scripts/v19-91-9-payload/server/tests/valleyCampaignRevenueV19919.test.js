'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createCampaignRevenueService,reconcileCampaignRevenue,attachCampaignRevenue}=require('../services/valleyCampaignRevenue');
const {createValleyAdReportService}=require('../services/valleyAdReport');
const scope={employeeId:'h',warehouseId:'valley',start:'2026-12-31',end:'2027-01-01'};
const row=(day,price,orders,id)=>({'Time.day':day,'User.id':{id:'h'},'Order.warehouse_id':'valley',...(id===undefined?{}:{'Ads.ad_campaign_id':id}),success:{price,order_count:orders}});
const control=[row('2026-12-31',200000,2),row('2027-01-01',80000,1)];
const group=[row('2026-12-31',120000,1,'123456789012345678'),row('2026-12-31',80000,1,null),row('2027-01-01',80000,1,{id:'123456789012345678'})];
test('uses official campaign ID dimension with exact day, employee, warehouse, price and Marketing basis; two requests cached',async()=>{
 const calls=[];
 const load=createCampaignRevenueService({warehouses:async()=>[{id:'valley',name:'VALLEY'},{id:'else',name:'NTN'}],now:()=>new Date('2027-01-01T06:00:00Z'),request:async(path,params)=>{
   const q=new URLSearchParams(params);calls.push(q);
   assert.equal(path,'analytics/sale');assert.equal(q.get('since'),'2026-12-30T17:00:00.000Z');assert.equal(q.get('until'),'2027-01-01T06:00:00.000Z');
   assert.equal(q.get('filter[User.id][]'),'h');assert.equal(q.get('filter[Order.warehouse_id][]'),'valley');assert.equal(q.get('user_type'),'marketer');
   assert.equal(q.get('success_status'),'1');assert.equal(q.get('success_record'),'inserted_at');
   assert.deepEqual(q.getAll('select_fields[]'),['price','order_count']);
   return q.getAll('split_by[]').includes('Ads.ad_campaign_id')?group:control;
 }});
 const data=await load('h',scope.start,scope.end);
 assert.equal((await load('h',scope.start,scope.end)),data);assert.equal(calls.length,2);
 assert.deepEqual(data.campaigns.get('123456789012345678'),{price:200000,orders:2});
 const r=attachCampaignRevenue([{id:'123456789012345678'},{id:'2'}],data);
 assert.equal(r.rows[0].pancakeRevenueThb,2000);assert.equal(r.rows[1].pancakeRevenueThb,0);
 assert.deepEqual(r.pancakeRevenue,{status:'ready',matchedCampaigns:1,matchedOrders:2,unmatchedOrders:1,unmatchedRevenueThb:800});
});
test('missing campaign groups partial; no guessed value; invalid group, duplicate or overcount rejected',()=>{
 const d=reconcileCampaignRevenue([group[0]],control,scope);
 assert.equal(d.partial,true);
 const r=attachCampaignRevenue([{id:'123456789012345678'},{id:'2'}],d);
 assert.equal(r.rows[0].pancakeRevenueThb,1200);assert.equal(r.rows[1].pancakeRevenueThb,null);
 assert.equal(r.pancakeRevenue.status,'partial');assert.equal(r.pancakeRevenue.unmatchedRevenueThb,1600);
 assert.throws(()=>reconcileCampaignRevenue([control[0]],control,scope));
 assert.throws(()=>reconcileCampaignRevenue([group[0],group[0]],control,scope));
 assert.throws(()=>reconcileCampaignRevenue([{...group[0],'User.id':'other'}],control,scope));
 assert.throws(()=>reconcileCampaignRevenue([{...group[0],success:{price:999999,order_count:4}}],control,scope));
 assert.throws(()=>reconcileCampaignRevenue([{...group[0],'Ads.ad_campaign_id':123456789012345678}],control,scope));
 assert.equal(attachCampaignRevenue([{id:'123456789012345678'},{id:'123456789012345678'}],d).pancakeRevenue.status,'unavailable');
});
test('full campaign report retains Facebook metrics if Pancake fails, otherwise attaches revenue by ID (not name)',async()=>{
 const fixture=loadRevenue=>createValleyAdReportService({
   now:()=>new Date('2027-01-01T06:00:00Z'),getSelection:()=>['11'],getSettings:async()=>[{employeeId:'h',campaignAliases:'HUNG',testKey:'XZ',feePercent:3}],loadRevenue,
   pages:async(path,p)=>{
     if(path==='me/adaccounts')return [{account_id:'11',currency:'VND',name:'VALLEY',timezone_name:'Asia/Bangkok'}];
     if(path.endsWith('/campaigns'))return [{id:'123456789012345678',effective_status:'ACTIVE',daily_budget:'62000'}];
     const {since,until}=JSON.parse(p.time_range);
     return [{campaign_id:'123456789012345678',campaign_name:'HUNG NHAN',account_id:'11',account_currency:'VND',date_start:since,date_stop:until,spend:'150000',clicks:'10',impressions:'1000'}];
   }
 });
 const data=reconcileCampaignRevenue(group,control,scope);
 const result=await fixture(async()=>data).campaignDetails('h','2026-12',scope.start,scope.end,{includePancake:true});
 assert.equal(result.rows[0].pancakeRevenueThb,2000);assert.equal(result.rows[0].spend,150000);
 const offline=await fixture(async()=>{throw Error('offline');}).campaignDetails('h','2026-12',scope.start,scope.end,{includePancake:true});
 assert.equal(offline.rows[0].spend,150000);assert.equal(offline.pancakeRevenue.status,'unavailable');
});
