'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createValleyAdReportService}=require('../services/valleyAdReport');
const {registerValleyAdReportRoute}=require('../routes/valleyAdReport');
test('warm without employee: live progress, same snapshot reused for report, no settings query until employee selected',async()=>{
 let count=0,settingsReads=0,release;
 const waiting=new Promise(r=>release=r);
 const service=createValleyAdReportService({now:()=>new Date('2026-12-31T08:00:00Z'),getSelection:()=>['11','22','33'],getSettings:async()=>{settingsReads++;return [{employeeId:'a',campaignAliases:'HUNG',testKey:'XZ',feePercent:3}];},pages:async path=>{
   if(path==='me/adaccounts')return ['11','22','33'].map(id=>({account_id:id,name:id,currency:'VND',timezone_name:'Asia/Bangkok'}));
   count++;if(path==='act_33/insights')await waiting;return [];
 }});
 const warm=service.prefetch('2026-12');await new Promise(r=>setImmediate(r));
 assert.deepEqual(service.progress('2026-12'),{completed:2,total:3,mode:'full'});assert.equal(settingsReads,0);
 release();const result=await warm;assert.equal(result.warmed,true);assert.equal(result.accountCount,3);
 assert.equal((await service.report('a','2026-12')).accountCount,3);assert.equal(count,3);assert.equal(settingsReads,1);
});
test('warm route allows no employee only with explicit flag, keeps normal scope, progress and result',async()=>{
 let fn,warms=0,reports=0;
 registerValleyAdReportRoute({get:(_p,_access,h)=>fn=h},()=>{},{
   prefetch:async()=>{warms++;return {configured:false,warmed:true,accountCount:18};},
   progress:()=>({completed:3,total:18}),
   report:async id=>{reports++;return {configured:false};}
 },()=>{});
 async function call(query){let data,status=200;const res={status:n=>{status=n;return res;},json:d=>{data=d;return res;}};await fn({query},res);return {data,status};}
 assert.equal((await call({month:'2026-12'})).status,400);
 assert.deepEqual((await call({month:'2026-12',warm:'1',progress:'1'})).data.progress,{completed:3,total:18});
 assert.equal((await call({month:'2026-12',warm:'1'})).data.accountCount,18);assert.equal(reports,0);
 assert.equal((await call({month:'2026-12',warm:'1',employeeId:'a'})).data.warmed,true);assert.equal(warms,2);assert.equal(reports,1);
});
