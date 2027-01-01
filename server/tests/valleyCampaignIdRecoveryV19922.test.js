'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {parseCampaignJson,requestPancakeAnalytics}=require('../services/pancakeSales');
const {createCampaignRevenueService,reconcileCampaignRevenue,resolveCampaignRevenue}=require('../services/valleyCampaignRevenue');
const scope={employeeId:'h',warehouseId:'valley',start:'2027-01-01',end:'2027-01-01'};
const CAMP='123456789012345678',AD='238765432109876543';
const base=(price,orders)=>({'Time.day':'2027-01-01','User.id':{id:'h'},'Order.warehouse_id':'valley',success:{price,order_count:orders}});
const control=[base(500000,5)];
test('lossless parsing preserves raw numeric ad IDs, nested fields, money types and embedded string content',()=>{
 const raw='{"data":[{"Ads.ad_campaign_id":123456789012345678,"Ads.ad_id":{"id":238765432109876543},"success":{"price":500000,"order_count":5},"name":"literal \\"id\\":123456789012345678","someOtherNumber":1234567890123456}]}';
 const r=parseCampaignJson(raw).data[0];
 assert.equal(r['Ads.ad_campaign_id'],CAMP);assert.equal(r['Ads.ad_id'].id,AD);
 assert.equal(r.success.price,500000);assert.equal(typeof r.someOtherNumber,'number');
 assert.equal(r.name,'literal "id":123456789012345678');
 assert.equal(parseCampaignJson('{"Order.ad_id":238765432109876543}')['Order.ad_id'],AD);
 assert.throws(()=>parseCampaignJson('{"Ads.ad_id":238765432109876543 garbage}'));
});
test('Pancake actual request preserves numeric IDs without changing default JSON parsing',async()=>{
 const before=global.fetch,shop=process.env.PANCAKE_SHOP_ID,key=process.env.PANCAKE_API_KEY;
 process.env.PANCAKE_SHOP_ID='1';process.env.PANCAKE_API_KEY='test-key';
 try{
  global.fetch=async()=>({ok:true,text:async()=>'{"success":true,"data":[{"Ads.ad_campaign_id":123456789012345678}]}',json:async()=>({success:true,data:[{value:1}]})});
  const r=await requestPancakeAnalytics('analytics/sale',[],false,1000,true);
  assert.equal(r[0]['Ads.ad_campaign_id'],CAMP);
  assert.deepEqual(await requestPancakeAnalytics('analytics/sale'),[{value:1}]);
 }finally{global.fetch=before;if(shop===undefined)delete process.env.PANCAKE_SHOP_ID;else process.env.PANCAKE_SHOP_ID=shop;if(key===undefined)delete process.env.PANCAKE_API_KEY;else process.env.PANCAKE_API_KEY=key;}
});
test('returned-only success:null bucket is skipped, matching main report without attributing return revenue',()=>{
 const ignored={...base(1,1),success:null,returned:{price:500000,order_count:5}};
 const r=reconcileCampaignRevenue([{...base(500000,5),'Ads.ad_campaign_id':CAMP},ignored],[...control,ignored],scope);
 assert.equal(r.campaigns.get(CAMP).orders,5);assert.equal(r.partial,false);
});
test('when both previous grouping routes fail, Ads.ad_id can recover actual Pancake revenue; errors distinguish group and reason',async()=>{
 const calls=[];
 const load=createCampaignRevenueService({warehouses:async()=>[{id:'valley',name:'VALLEY'}],now:()=>new Date('2027-01-01T06:00:00Z'),request:async(path,p,allow,timeout,preserve)=>{
   const d=new URLSearchParams(p).getAll('split_by[]').slice(3);calls.push(d.join('+'));
   if(!d.length)return control;
   assert.equal(preserve,true);
   if(d.join('+')==='Ads.ad_campaign_id')return [{...base(500000,5),'Ads.ad_campaign_id':null}];
   if(d.includes('Order.ad_id'))throw Error('Pancake trả lỗi HTTP 422.');
   if(d[0]==='Ads.ad_id')return [{...base(400000,4),'Ads.ad_id':AD},{...base(100000,1),'Ads.ad_id':null}];
   throw Error('unexpected');
 }});
 const r=await resolveCampaignRevenue([{id:CAMP,accountId:'11'}],await load('h',scope.start,scope.end),async ids=>{assert.deepEqual(ids,[AD]);return new Map([[AD,{campaignId:CAMP,accountId:'11'}]]);});
 assert.equal(r.rows[0].pancakeRevenueThb,4000);
 assert.equal(r.pancakeRevenue.matchedOrders,4);assert.equal(r.pancakeRevenue.unmatchedOrders,1);
 assert.equal(r.pancakeRevenue.diagnostics.find(d=>d.group==='Order.ad_id').result,'HTTP_422');
 assert.equal(r.pancakeRevenue.diagnostics.find(d=>d.group==='Ads.ad_id').result,'OK');
 assert.equal(calls.length,5);
});
test('all group failures do not manufacture revenue; safe diagnostics exclude raw errors',async()=>{
 const load=createCampaignRevenueService({warehouses:async()=>[{id:'valley',name:'VALLEY'}],now:()=>new Date('2027-01-01T06:00:00Z'),request:async(path,p)=>{
   const d=new URLSearchParams(p).getAll('split_by[]').slice(3);
   if(!d.length)return control;
   throw Error('secret token');
 }});
 const r=await resolveCampaignRevenue([{id:CAMP,accountId:'11'}],await load('h',scope.start,scope.end),async()=>{throw Error('not called');});
 assert.equal(r.rows[0].pancakeRevenueThb,null);assert.equal(r.pancakeRevenue.matchedOrders,0);
 assert.equal(r.pancakeRevenue.adFallback,'unavailable');assert.equal(r.pancakeRevenue.diagnostics.length,4);assert.ok(r.pancakeRevenue.diagnostics.every(d=>d.result==='UNAVAILABLE'));assert.ok(!JSON.stringify(r).includes('secret token'));
});
