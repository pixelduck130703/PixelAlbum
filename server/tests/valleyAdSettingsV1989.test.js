'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {normalizeSettings,defaultSettings,createValleyAdSettingsStore,verifyValleyEmployee}=require('../services/valleyAdSettings');
const {registerValleyAdSettingsRoutes,publicWrite}=require('../routes/valleyAdSettings');
const raw={campaignAliases:' hung , HUNG, hùngblack ',testKey:'xz',feePercent:3.25};
test('default 3%, canonical keys and validation',()=>{
  assert.deepEqual(defaultSettings(),{campaignAliases:'',testKey:'XZ',feePercent:3});
  assert.deepEqual(normalizeSettings(raw),{campaignAliases:'HUNG, HUNGBLACK',testKey:'XZ',feePercent:3.25});
  for(const value of [-1,101,NaN,Infinity,3.123,'3',null])assert.throws(()=>normalizeSettings({...raw,feePercent:value}));
  assert.equal(normalizeSettings({...raw,feePercent:0}).feePercent,0);
  for(const value of ['', 'X Z','XZ','<script>'])assert.throws(()=>normalizeSettings({...raw,campaignAliases:value}));
});
test('parameterized storage: separate employee/shop, fee precision, read cache and write invalidation',async()=>{
  const records=new Map();let reads=0,writes=0,shop='11';
  const db={query:async(sql,args)=>{
    assert.match(sql,/pixelalbum_private\.valley_ad_settings/);
    const key=JSON.stringify(args.slice(0,2));
    if(sql.includes('SELECT')){reads++;return {rows:records.has(key)?[records.get(key)]:[]};}
    writes++;assert.match(sql,/ON CONFLICT\(shop_id,employee_id\)/);
    records.set(key,{campaign_aliases:args[2],test_key:args[3],fee_basis_points:args[4]});return {rows:[]};
  }};
  const store=createValleyAdSettingsStore(db,()=>shop);
  assert.deepEqual(await store.load('a'),{configured:false,settings:defaultSettings()});
  await store.load('a');assert.equal(reads,1);
  const a=await store.save('a',raw);
  assert.equal(records.get('["11","a"]').fee_basis_points,325);
  assert.deepEqual(await store.load('a'),a);assert.equal(reads,2);
  assert.deepEqual(await store.load('b'),{configured:false,settings:defaultSettings()});
  shop='12';assert.equal((await store.load('a')).configured,false);
  await assert.rejects(store.save('unknown',{...raw,feePercent:-3}));
  assert.equal(writes,1);
});
test('verify exact VALLEY membership, not names; missing/duplicate warehouse fails closed',async()=>{
  const args=[];
  const d={getWarehouses:async()=>[{name:'VALLEY',id:'v'},{name:'BIG BOOM',id:'b'}],monthRange:()=>({first:'2026-12-01',end:'2026-12-31',today:'2026-12-31'}),getSaleReport:async(...a)=>{args.push(a);return {rows:[{employeeId:'a',orders:1,salesThb:1234}]};}};
  await verifyValleyEmployee('a','2026-12',d);
  assert.deepEqual(args[0],['2026-12-01','2026-12-31','marketer','v','1','inserted_at']);
  await assert.rejects(verifyValleyEmployee('b','2026-12',d),{status:403});
  for(const rows of [[],[{name:'VALLEY',id:'v'},{name:'VALLEY',id:'v2'}]])await assert.rejects(verifyValleyEmployee('a','2026-12',{...d,getWarehouses:async()=>rows}),{status:503});
});
test('registered HTTP handlers reject unauthorized/invalid inputs and preserve DB error distinctly',async()=>{
  const routes={};const r={get:(p,...h)=>routes.GET=h,put:(p,...h)=>routes.PUT=h};
  let saves=0,loads=0,checks=0,allowed=false,down=false;
  registerValleyAdSettingsRoutes(r,(_q,_s,next)=>next(),{authorizeWrite:(_q,res,next)=>allowed?next():res.status(401).json({success:false}),editable:()=>allowed,verifyEmployee:async()=>checks++,settings:{load:async()=>{loads++;if(down)throw new Error('db down');return {configured:false,settings:defaultSettings()};},save:async(_id,settings)=>{saves++;return {configured:true,settings};}}});
  async function call(method,params){
    const req=method==='GET'?{query:params,headers:{}}:{body:params,headers:{}};
    let status=200,data;const res={status:s=>{status=s;return res;},json:d=>{data=d;return res;}};
    await routes[method][0](req,res,()=>routes[method][1](req,res));return {status,data};
  }
  assert.equal((await call('GET',{employeeId:'a'})).data.canEdit,false);
  const body={employeeId:'a',month:'2026-12',...raw};
  assert.equal((await call('PUT',body)).status,401);assert.equal(saves,0);
  allowed=true;
  assert.equal((await call('PUT',{...body,feePercent:-1})).status,400);assert.equal(checks,0);
  const result=await call('PUT',body);assert.equal(result.status,200);assert.equal(result.data.settings.feePercent,3.25);assert.equal(checks,1);assert.equal(saves,1);
  down=true;assert.equal((await call('GET',{employeeId:'a'})).status,503);assert.equal(loads,2);
});
test('separate explicit public-write opt-in and private schema',()=>{
  const before={...process.env};
  try{
    process.env.SALES_PUBLIC_READ='true';process.env.SALES_PUBLIC_TARGETS_WRITE='true';delete process.env.SALES_PUBLIC_ADS_SETTINGS_WRITE;
    assert.equal(publicWrite(),false);
    process.env.SALES_PUBLIC_ADS_SETTINGS_WRITE='true';assert.equal(publicWrite(),true);
    process.env.SALES_PUBLIC_READ='false';assert.equal(publicWrite(),false);
  }finally{for(const k of ['SALES_PUBLIC_READ','SALES_PUBLIC_TARGETS_WRITE','SALES_PUBLIC_ADS_SETTINGS_WRITE']){if(before[k]===undefined)delete process.env[k];else process.env[k]=before[k];}}
  const ddl=fs.readFileSync(require.resolve('../database/featureDb'),'utf8');
  assert.match(ddl,/CREATE TABLE IF NOT EXISTS \$\{SCHEMA\}\.valley_ad_settings/);
  assert.match(ddl,/fee_basis_points INTEGER NOT NULL DEFAULT 300 CHECK/);
  assert.match(ddl,/Object\.values\(names\), 'valley_ad_settings'/);
  assert.match(ddl,/ENABLE ROW LEVEL SECURITY/);
});
