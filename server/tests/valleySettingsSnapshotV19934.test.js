'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createValleyAdSettingsStore}=require('../services/valleyAdSettings');
const {sealSnapshot,openSnapshot,MAX_AGE,createReportSettingsReader,SNAPSHOT_HEADER}=require('../services/valleySettingsSnapshot');
const {createValleyAdReportService}=require('../services/valleyAdReport');
const {createCampaignControl}=require('../services/valleyCampaignControl');
const options={secret:'unit-only-secret',shop:'123',now:1000};
const value={shop:'123',verifiedAt:1000,settings:[{employeeId:'employee-a',campaignAliases:'HUNG',testKey:'XZ',feePercent:3}]};
const dbError=()=>Object.assign(Error('fake unavailable'),{code:'DATABASE_UNAVAILABLE'});
test('encrypted snapshot is shop-scoped, bounded, authenticated and expires independently of receipt',()=>{
 const token=sealSnapshot(value,options);assert.ok(token&&token.length<=6000);assert.doesNotMatch(token,/HUNG|employee-a|unit-only/);
 assert.deepEqual(openSnapshot(token,options),value);
 assert.equal(openSnapshot(token,{...options,shop:'124'}),null);
 assert.equal(openSnapshot(token,{...options,secret:'other'}),null);
 assert.equal(openSnapshot(token,{...options,now:1000+MAX_AGE+1}),null);
 const parts=token.split('.');parts[2]=(parts[2][0]==='A'?'B':'A')+parts[2].slice(1);assert.equal(openSnapshot(parts.join('.'),options),null);
 assert.equal(openSnapshot('v1.a.b.c',options),null);
 assert.equal(sealSnapshot({...value,settings:[...value.settings,...value.settings]},options),null);
});
test('DB outage uses latest verified cache then browser backup after restart; no extension or write; DB recovery wins',async()=>{
 let clock=1000,down=false,fee=300,readCount=0;
 const pool={query:async()=>{readCount++;if(down)throw dbError();return {rows:[{employee_id:'employee-a',campaign_aliases:'HUNG',test_key:'XZ',fee_basis_points:fee}]};}};
 const makeStore=()=>createValleyAdSettingsStore(pool,()=>options.shop,{now:()=>clock});
 let cache=makeStore();
 const reader=()=>createReportSettingsReader({load:()=>cache.reportSnapshot(),peek:()=>cache.cachedReportSnapshot(),offline:()=>down,secret:()=>options.secret,shop:()=>options.shop,now:()=>clock});
 const read=reader(),fresh=await read({});
 assert.equal(fresh.settingsOffline,false);assert.equal(fresh.settingsVerifiedAt,1000);assert.ok(fresh.settingsSnapshot);
 assert.equal((await cache.listConfigured())[0].feePercent,3);assert.equal(readCount,1);
 clock+=300001;down=true;
 const stale=await read({});assert.equal(stale.settingsOffline,true);assert.equal(stale.settingsVerifiedAt,1000);assert.equal(stale.settingsSnapshot,undefined);
 cache=makeStore();
 const cold=reader();const req={headers:{[SNAPSHOT_HEADER]:fresh.settingsSnapshot}};
 assert.equal((await cold(req)).settings[0].feePercent,3);
 await assert.rejects(cold({}),{code:'ADS_SETTINGS_UNAVAILABLE'});
 clock+=MAX_AGE;await assert.rejects(cold(req),{code:'ADS_SETTINGS_UNAVAILABLE'});
 down=false;fee=420;clock+=61000;
 const recovered=await cold(req);assert.equal(recovered.settingsOffline,false);assert.equal(recovered.settings[0].feePercent,4.2);assert.equal(recovered.settingsVerifiedAt,clock);
});
test('fallback is restricted to database connectivity errors, not schema errors',async()=>{
 const token=sealSnapshot(value,options);
 const reader=createReportSettingsReader({load:async()=>{throw Object.assign(Error('bad query'),{code:'42P01'});},peek:()=>value,secret:()=>options.secret,shop:()=>options.shop,now:()=>1000});
 await assert.rejects(reader({headers:{[SNAPSHOT_HEADER]:token}}),{code:'42P01'});
});
test('authoritative backup continues fresh Facebook spend and campaign details with DB down; control works independently',async()=>{
 let spend=100,clock=1000,writes=0;
 const token=sealSnapshot(value,options);
 const read=createReportSettingsReader({load:async()=>{throw dbError();},peek:()=>null,secret:()=>options.secret,shop:()=>options.shop,now:()=>clock});
 const provider=()=>read({headers:{[SNAPSHOT_HEADER]:token}});
 const pages=async(path,params)=>{
  if(path==='me/adaccounts')return [{account_id:'11',name:'Mock',currency:'VND',timezone_name:'Asia/Bangkok'}];
  if(path==='act_11/insights'){const {since,until}=JSON.parse(params.time_range);return [{account_id:'11',account_currency:'VND',campaign_id:'111',campaign_name:'HUNG',date_start:params.time_increment===1?until:since,date_stop:until,spend:String(spend),impressions:'100',clicks:'2',actions:[{action_type:'comment',value:'1'}]}];}
  if(path==='act_11/campaigns')return [{id:'111',status:'ACTIVE',effective_status:'ACTIVE',daily_budget:'62000'}];
  throw Error(path);
 };
 const service=createValleyAdReportService({getSettings:async()=>{throw dbError();},getSelection:()=>['11'],now:()=>new Date('2027-01-02T01:00:00Z'),cacheNow:()=>clock,pages});
 const a=await service.report('employee-a','2027-01',{settingsProvider:provider});assert.equal(a.days.at(-1).scaleVnd,100);assert.equal(a.settingsOffline,true);
 spend=200;clock+=121000;
 const b=await service.report('employee-a','2027-01',{settingsProvider:provider});assert.equal(b.days.at(-1).scaleVnd,200);assert.equal(b.settingsVerifiedAt,1000);
 const detail=await service.campaignDetails('employee-a','2027-01','2027-01-02','2027-01-02',{settingsProvider:provider});
 assert.equal(detail.rows[0].spend,200);assert.equal(detail.settingsOffline,true);
 const camp={id:'111',account_id:'11',name:'HUNG',status:'ACTIVE',effective_status:'ACTIVE',daily_budget:'62000'};
 const control=createCampaignControl({readCredentials:()=>({config:{token:'mock-token',version:'v25.0'},selection:['11']}),fetchImpl:async(u,opts)=>{
  if(opts.method==='POST'){writes++;Object.assign(camp,Object.fromEntries(opts.body));return {ok:true,json:async()=>({success:true})};}
  return {ok:true,json:async()=>u.pathname.endsWith('act_11')?{account_id:'11',currency:'VND'}:{...camp}};
 }});
 const body={employeeId:'employee-a',accountId:'11',campaignId:'111',currency:'VND'};
 // No signed snapshot is passed to mutation; even an expired snapshot cannot be required.
 const pause=await control({body:{...body,action:'status',expectedStatus:'ACTIVE',nextStatus:'PAUSED'}});
 assert.equal(pause.configuredStatus,'PAUSED');
 const enable=await control({body:{...body,action:'status',expectedStatus:'PAUSED',nextStatus:'ACTIVE'}});
 assert.equal(enable.configuredStatus,'ACTIVE');
 const budget=await control({body:{...body,action:'budget',budgetType:'daily',expectedAmount:'62000',amount:'72000'}});
 assert.equal(budget.budget.amount,72000);assert.equal(writes,3);
});
