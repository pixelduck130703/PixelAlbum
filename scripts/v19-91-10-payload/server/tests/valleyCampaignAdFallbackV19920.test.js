'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createCampaignRevenueService,reconcileCampaignRevenue,resolveCampaignRevenue}=require('../services/valleyCampaignRevenue');
const {createValleyAdReportService,createGraphReader}=require('../services/valleyAdReport');
const scope={employeeId:'h',warehouseId:'valley',start:'2027-01-01',end:'2027-01-01'};
const CAMP='238123456789012345',AD='238765432109876543',OTHER='238765432109876544';
const base=(price,orders)=>({'Time.day':'2027-01-01','User.id':{id:'h'},'Order.warehouse_id':'valley',success:{price,order_count:orders}});
const control=[base(500000,5)];
const selected=[{id:CAMP,accountId:'11',name:'HUNG'}];
const direct=[{...base(500000,5),'Ads.ad_campaign_id':null}];
const joint=[{...base(400000,4),'Ads.ad_campaign_id':null,'Order.ad_id':AD},{...base(100000,1),'Ads.ad_campaign_id':null,'Order.ad_id':null}];
function fixture({noJoint=false,nullJoint=false,group=joint,groupDirect=direct}={}){
 const calls=[];
 const load=createCampaignRevenueService({warehouses:async()=>[{id:'valley',name:'VALLEY'}],now:()=>new Date('2027-01-01T06:00:00Z'),request:async(path,params)=>{
   const q=new URLSearchParams(params);calls.push(q);
   assert.equal(path,'analytics/sale');assert.equal(q.get('filter[User.id][]'),'h');assert.equal(q.get('filter[Order.warehouse_id][]'),'valley');
   assert.equal(q.get('success_status'),'1');assert.equal(q.get('success_record'),'inserted_at');
   const dims=q.getAll('split_by[]'),c=dims.includes('Ads.ad_campaign_id'),a=dims.includes('Order.ad_id');
   if(a&&c){if(noJoint)throw Error('unsupported join');if(nullJoint)return [{...base(500000,5),'Ads.ad_campaign_id':null,'Order.ad_id':null}];return group;}
   if(a)return group.map(r=>{const {'Ads.ad_campaign_id':_,...rest}=r;return rest;});
   return c?groupDirect:control;
 }});
 return {load,calls};
}
const goodLookup=async ids=>{assert.deepEqual(ids,[AD]);return new Map([[AD,{campaignId:CAMP,accountId:'11'}]]);};
test('five direct-unmatched orders; exact order-ad to campaign recovers four; fallback cached',async()=>{
 const {load,calls}=fixture();
 const data=await load('h',scope.start,scope.end);assert.equal(calls.length,2);
 const r=await resolveCampaignRevenue(selected,data,goodLookup);
 assert.equal(r.rows[0].pancakeRevenueThb,4000);
 assert.equal(r.pancakeRevenue.matchedOrders,4);assert.equal(r.pancakeRevenue.unmatchedOrders,1);
 assert.equal(r.pancakeRevenue.mappedAdOrders,4);assert.equal(r.pancakeRevenue.noAdIdOrders,1);
 await resolveCampaignRevenue(selected,data,goodLookup);assert.equal(calls.length,3);
});
test('joint grouping unavailable or hides ad ID: independent native Order.ad_id grouping used without double count',async()=>{
 for(const options of [{noJoint:true},{nullJoint:true}]){
  const {load,calls}=fixture(options);
  const r=await resolveCampaignRevenue(selected,await load('h',scope.start,scope.end),goodLookup);
  assert.equal(r.rows[0].pancakeRevenueThb,4000);assert.equal(calls.length,4);
 }
});
test('joint direct + fallback buckets aggregate once, wrong account and unresolved ads not attributed',async()=>{
 const groups=[{...base(100000,1),'Ads.ad_campaign_id':CAMP,'Order.ad_id':AD},{...base(400000,4),'Ads.ad_campaign_id':null,'Order.ad_id':OTHER}];
 const {load}=fixture({group:groups,groupDirect:[{...base(100000,1),'Ads.ad_campaign_id':CAMP},{...base(400000,4),'Ads.ad_campaign_id':null}]});
 const data=await load('h',scope.start,scope.end);
 const r=await resolveCampaignRevenue(selected,data,async ids=>{assert.deepEqual(ids,[OTHER]);return new Map([[OTHER,{campaignId:CAMP,accountId:'11'}]]);});
 assert.equal(r.rows[0].pancakeRevenueThb,5000);assert.equal(r.pancakeRevenue.matchedOrders,5);
 const wrong=await resolveCampaignRevenue(selected,data,async()=>new Map([[OTHER,{campaignId:CAMP,accountId:'99'}]]));
 assert.equal(wrong.rows[0].pancakeRevenueThb,1000);assert.equal(wrong.pancakeRevenue.matchedOrders,1);assert.equal(wrong.pancakeRevenue.outsideCampaignOrders,4);
 const failed=await resolveCampaignRevenue(selected,data,async()=>{throw Error('no permission');});
 assert.equal(failed.rows[0].pancakeRevenueThb,1000);assert.equal(failed.pancakeRevenue.unresolvedAdOrders,4);
});
test('Graph reader supports safe read-only ad node, checks ID and campaign/account fields',async()=>{
 const calls=[];
 const graph=createGraphReader({config:()=>({token:'test-token',version:'v25.0'}),fetchImpl:async(url,opt)=>{
   calls.push(url);assert.equal(opt.headers.Authorization,'Bearer test-token');assert.equal(url.searchParams.has('access_token'),false);
   return {ok:true,json:async()=>({id:AD,campaign_id:CAMP,account_id:'11'})};
 }});
 assert.deepEqual(await graph(AD,{fields:'id,campaign_id,account_id'},{singleAd:true}),[{id:AD,campaign_id:CAMP,account_id:'11'}]);
 assert.equal(calls[0].pathname,'/v25.0/'+AD);
 await assert.rejects(graph('me',{fields:'id,campaign_id,account_id'},{singleAd:true}));
 await assert.rejects(graph(OTHER,{fields:'id,campaign_id,account_id'},{singleAd:true}));
});
test('actual report path uses credential-scoped ad lookup and caches node; original spend kept',async()=>{
 const {load}=fixture();let adCalls=0;
 const service=createValleyAdReportService({now:()=>new Date('2027-01-01T06:00:00Z'),getSelection:()=>['11'],getSettings:async()=>[{employeeId:'h',campaignAliases:'HUNG',testKey:'XZ',feePercent:3}],loadRevenue:load,
   pages:async(path,p,opt)=>{
     if(path==='me/adaccounts')return [{account_id:'11',currency:'VND',name:'VALLEY',timezone_name:'Asia/Bangkok'}];
     if(path.endsWith('/campaigns'))return [{id:CAMP,effective_status:'ACTIVE',daily_budget:'62000'}];
     if(opt.singleAd){adCalls++;assert.equal(path,AD);return [{id:AD,campaign_id:CAMP,account_id:'11'}];}
     const {since,until}=JSON.parse(p.time_range);return [{campaign_id:CAMP,campaign_name:'HUNG',account_id:'11',account_currency:'VND',date_start:since,date_stop:until,spend:'150000',clicks:'10',impressions:'1000'}];
   }
 });
 for(let i=0;i<2;i++){
   const r=await service.campaignDetails('h','2027-01',scope.start,scope.end,{includePancake:true});
   assert.equal(r.rows[0].pancakeRevenueThb,4000);assert.equal(r.rows[0].spend,150000);assert.equal(r.pancakeRevenue.mappedAdOrders,4);
 }
 assert.equal(adCalls,1);
});
