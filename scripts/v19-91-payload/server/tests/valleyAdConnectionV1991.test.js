'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {credentials,checkConnection,createCredentialReportPool}=require('../services/valleyAdConnection');
const {registerValleyAdConnectionRoutes}=require('../routes/valleyAdConnection');
const {registerValleyAdReportRoute}=require('../routes/valleyAdReport');
const {AdsReportError}=require('../services/valleyAdReport');
const req=(token,selection='all')=>({headers:{'x-pixelalbum-facebook-token':token,'x-pixelalbum-facebook-accounts':selection}});
test('request credentials only, reject no token and invalid selection; old env is never fallback',()=>{
 assert.throws(()=>credentials({headers:{}}),{code:'ADS_NOT_CONFIGURED'});
 assert.throws(()=>credentials(req('mock-token','oops')),{code:'ADS_ACCOUNT_SCOPE'});
 assert.throws(()=>credentials(req('mock\n-token')),{code:'ADS_TOKEN_FORMAT'});
 assert.deepEqual(credentials(req('mock-token','22,11,22')).selection,['11','22']);
 assert.equal(credentials(req('mock-token')).config.token,'mock-token');
});
test('check reads Meta inventory using supplied credential and rejects unavailable/unsupported selection',async()=>{
 const reader=({config})=>async(path)=>{assert.equal(config().token,'mock-token');assert.equal(path,'me/adaccounts');return [{account_id:'11',name:'VALLEY',currency:'VND',timezone_name:'Asia/Bangkok'}];};
 assert.equal((await checkConnection(req('mock-token'),{reader,verifySelection:true}))[0].id,'11');
 await assert.rejects(checkConnection(req('mock-token','22'),{reader,verifySelection:true}));
 const unsupported=()=>async()=>[{account_id:'11',currency:'USD',timezone_name:'Asia/Bangkok'}];
 await assert.rejects(checkConnection(req('mock-token'),{reader:unsupported,verifySelection:true}),{code:'ADS_ACCOUNT_SCOPE'});
});
test('cache is shared only by same credential and normalized accounts; bounded and no creation for cached/progress',async()=>{
 let count=0,clock=0;
 const pool=createCredentialReportPool({now:()=>clock,maxEntries:2,ttlMs:100,make:()=>{const id=++count;return {report:async()=>id,cachedReport:async()=>id,progress:()=>id};}});
 assert.equal(pool.get(req('mock-token'),{create:false}),null);
 const a=pool.get(req('mock-token','11,22'));
 assert.equal(await a.report(),1);
 assert.equal(await pool.get(req('mock-token','22,11')).report(),1);
 assert.equal(await pool.get(req('another-token','11,22')).report(),2);
 assert.equal(await pool.get(req('mock-token','all')).report(),3);
 assert.equal(pool.get(req('mock-token','11,22'),{create:false}),null);
 clock=101;assert.equal(pool.get(req('mock-token','all'),{create:false}),null);
});
test('check route uses report access gate, never echoes raw provider error/credential',async()=>{
 let handlers,allowed=false;
 registerValleyAdConnectionRoutes({post:(path,...h)=>{assert.equal(path,'/api/sales/valley-ad-connection/check');handlers=h;}},()=>{},{
  access:(_req,res,next)=>allowed?next():res.status(401).json({success:false}),
  validate:async r=>{if(r.body.fail)throw Error('secret-token private raw error');return [{id:'11',name:'VALLEY'}];}
 });
 const call=async(fail=false)=>{
  let data,status=200;
  const res={set:()=>{},status:s=>{status=s;return res;},json:d=>{data=d;return res;}};
  const r={...req('secret-token'),body:{fail}};
  await handlers[0](r,res,()=>handlers[1](r,res));
  return {status,data};
 };
 assert.equal((await call()).status,401);allowed=true;
 assert.deepEqual((await call()).data.accounts,[{id:'11',name:'VALLEY'}]);
 const bad=await call(true);assert.equal(bad.status,503);assert.doesNotMatch(JSON.stringify(bad),/secret-token|raw error/);
});
test('production report route without browser token does not read any legacy global token',async()=>{
 let fn;registerValleyAdReportRoute({get:(_p,_access,handler)=>{fn=handler;}},()=>{},undefined,()=>{});
 let result,status=200;const res={status:n=>{status=n;return res;},json:d=>{result=d;return res;}};
 await fn({headers:{},query:{employeeId:'a',month:'2026-12'}},res);
 assert.equal(status,400);assert.equal(result.code,'ADS_NOT_CONFIGURED');
});
