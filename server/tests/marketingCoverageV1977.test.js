'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {createMarketingIdentityResolver} = require('../services/marketingIdentity');
const {getSaleReport,normalizeEmployees} = require('../services/pancakeSales');
const {normalizeSaleReport} = require('../services/saleReport');
const success={price:15000,shipping_fee:2000,order_count:1};
const raw=(id,date='2025-01-01',amount=success)=>({'User.id':id,'Time.day':date,success:amount});
test('exact-ID recovery from named group, bounded order scan, no fabricated labels or cross-shop cache',async()=>{
 let calls=0,clock=1000;
 const request=async (path,params,noSuccess,timeout)=>{
  assert.equal(path,'orders');assert.equal(timeout,4000);calls++;
  const p=Object.fromEntries(params);assert.equal(p.updateStatus,'inserted_at');assert.equal(Number(p.endDateTime)-Number(p.startDateTime),86399);
  return [{marketer:{id:'thao',name:'THAO MKT BBG',email:'private'},pke_mkter:'thao'},{marketer:{id:'unresolved',name:'WRONG'},pke_mkter:'another'}];
 };
 const resolver=createMarketingIdentityResolver({request,now:()=>clock,maxRequests:2});
 const rows=[raw('thao'),raw('unresolved'),raw({id:'named',name:'New MKT'}),raw('staff')];
 const known=[{id:'staff',name:'Current name',avatarUrl:null}];
 const employees=await resolver.resolve(rows,known,'shop1');
 assert.equal(employees.find(x=>x.id==='thao').name,'THAO MKT BBG');
 assert.equal(employees.find(x=>x.id==='named').name,'New MKT');
 assert.equal(employees.find(x=>x.id==='staff').name,'Current name');
 assert.ok(!employees.some(x=>x.id==='unresolved'));
 assert.ok(!JSON.stringify(employees).includes('private'));
 const normalized=normalizeSaleReport(rows,employees,{start:'2025-01-01',end:'2025-01-01'});
 assert.equal(normalized.rows.find(x=>x.employeeId==='unresolved').salesThb,170);
 assert.equal(normalized.rows.length,4);
 await resolver.resolve(rows,known,'shop1');
 assert.equal(calls,1,'previous page exhausted, do not repeatedly scan');
 await resolver.resolve([raw('other','2025-01-02')],known,'shop1');
 await resolver.resolve([raw('other','2025-01-03')],known,'shop1');
 assert.equal(calls,2,'shared budget across dates');
 clock+=60001;
 await resolver.resolve([raw('other','2025-01-03')],known,'shop1');
 assert.equal(calls,3);
 const result=await resolver.resolve([raw('thao')],known,'shop2');
 assert.equal(calls,4,'no name cache reused across shops');
 assert.equal(result.find(x=>x.id==='thao').name,'THAO MKT BBG');
});
test('order lookup is shared for report-only identities and failure keeps analytics rows', async()=>{
 let calls=0;
 const resolver=createMarketingIdentityResolver({request:async()=>{calls++;throw Error('network');}});
 const rows=[raw('unknown')];
 const people=await resolver.resolve(rows,[],'testshop');
 assert.equal(calls,1);
 const report=normalizeSaleReport(rows,people,{start:'2025-01-01',end:'2025-01-01'});
 assert.equal(report.rows[0].employeeId,'unknown');
 assert.equal(report.rows[0].salesThb,170);
});
test('actual Pancake service retains marketer missing from /users with resolved name, including scoped report', async()=>{
 const oldFetch=global.fetch;
 const oldShop=process.env.PANCAKE_SHOP_ID,oldKey=process.env.PANCAKE_API_KEY;
 process.env.PANCAKE_SHOP_ID='9876';process.env.PANCAKE_API_KEY='test-only';
 let orderCalls=0;
 global.fetch=async url=>{
  const u=new URL(url);assert.equal(u.searchParams.get('api_key'),'test-only');
  if(u.pathname.endsWith('/users'))return Response.json({success:true,data:[{user_id:'known',user:{id:'known',name:'Known'},department:{name:'Marketing VINNY'}}]});
  if(u.pathname.endsWith('/warehouses'))return Response.json({data:[{id:'bbg',name:'BIG BOOM'}]});
  if(u.pathname.endsWith('/orders')){
   orderCalls++;return Response.json({success:true,data:[{marketer:{id:'thao',name:'THAO MKT BBG'},pke_mkter:'thao'}]});
  }
  assert.ok(u.pathname.endsWith('/analytics/sale'));
  assert.equal(u.searchParams.get('user_type'),'marketer');
  assert.equal(u.searchParams.get('success_status'),'1');
  assert.equal(u.searchParams.get('success_record'),'inserted_at');
  const scope=u.searchParams.get('filter[Order.warehouse_id][]');
  return Response.json({success:true,data:[{...raw('thao'),...(scope?{'Order.warehouse_id':scope}:{})}]});
 };
 try {
  const now=new Date('2025-01-03T10:00Z');
  const all=await getSaleReport('2025-01-01','2025-01-02','marketer','','1','inserted_at',now);
  const scoped=await getSaleReport('2025-01-01','2025-01-02','marketer','bbg','1','inserted_at',now);
  assert.equal(all.rows[0].name,'THAO MKT BBG');assert.equal(scoped.rows[0].name,'THAO MKT BBG');
  assert.equal(all.rows[0].salesThb,170);assert.equal(all.rows[0].orders,1);
  assert.equal(orderCalls,1);
 } finally {
  global.fetch=oldFetch;
  if(oldShop===undefined) delete process.env.PANCAKE_SHOP_ID; else process.env.PANCAKE_SHOP_ID=oldShop;
  if(oldKey===undefined) delete process.env.PANCAKE_API_KEY; else process.env.PANCAKE_API_KEY=oldKey;
 }
});
test('department metadata only and real shipping-only revenue',()=>{
 const roster=normalizeEmployees([{user_id:'a',user:{name:'A'},department:{name:'MKT - NTN'}},{user_id:'b',user:{name:'MKT B'},department:{name:'Sale'}}]);
 assert.equal(roster.find(p=>p.id==='a').isMarketing,true);
 assert.equal(roster.find(p=>p.id==='b').isMarketing,undefined);
 const r=normalizeSaleReport([raw('a','2025-01-01',{price:0,shipping_fee:500,order_count:0})],roster,{start:'2025-01-01',end:'2025-01-01',includeShippingOnly:true});
 assert.equal(r.rows[0].salesThb,5);
});
test('Marketing target writes accept a report-proven ID, reject invented IDs and preserve authorization',async()=>{
 const express=require('express'), jwt=require('jsonwebtoken');
 const {createSalesTargetsRouter}=require('../routes/salesTargets');
 const names=['JWT_SECRET','SALES_PUBLIC_READ','SALES_PUBLIC_TARGETS_WRITE'];
 const previous=Object.fromEntries(names.map(k=>[k,process.env[k]]));
 process.env.JWT_SECRET='test-coverage-key';process.env.SALES_PUBLIC_READ='false';process.env.SALES_PUBLIC_TARGETS_WRITE='false';
 const saved=[];let reportCalls=0;
 const app=express();app.use(express.json());
 app.use(createSalesTargetsRouter((_req,_res,next)=>next(),{save:async(month,changes)=>saved.push({month,changes})},async()=>[{id:'known'}],async month=>{
  reportCalls++;assert.equal(month,'2025-01');return [{id:'report-only'}];
 }));
 const server=app.listen(0,'127.0.0.1');
 await new Promise(r=>server.once('listening',r));
 const url='http://127.0.0.1:'+server.address().port+'/api/sales/targets';
 const token=jwt.sign({role:'admin'},process.env.JWT_SECRET);
 const put=(employeeId,authorized=true)=>fetch(url,{method:'PUT',headers:{'Content-Type':'application/json',...(authorized?{Authorization:'Bearer '+token}:{})},body:JSON.stringify({month:'2025-01',changes:[{employeeId,targetVnd:100}]})});
 try{
  assert.equal((await put('report-only',false)).status,401);assert.equal(reportCalls,0);
  assert.equal((await put('known')).status,200);assert.equal(reportCalls,0);
  assert.equal((await put('report-only')).status,200);
  assert.equal((await put('invented')).status,400);
  assert.deepEqual(saved.map(x=>x.changes[0].employeeId),['known','report-only']);
 }finally{await new Promise(r=>server.close(r));for(const k of names){if(previous[k]===undefined)delete process.env[k];else process.env[k]=previous[k];}}
});
