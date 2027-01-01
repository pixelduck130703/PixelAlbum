'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {periodFor,graphConfig,accountSelection,createGraphReader,normalizeInsights,aggregateReport,sameBangkokDay,createValleyAdReportService}=require('../services/valleyAdReport');
const {createValleyAdSettingsStore}=require('../services/valleyAdSettings');
const {registerValleyAdReportRoute}=require('../routes/valleyAdReport');
const now=()=>new Date('2026-12-31T08:00:00Z'),period=periodFor('2026-12',now());
const accounts=[{account_id:'11',name:'Mock 1',currency:'VND',timezone_name:'Asia/Bangkok'},{account_id:'22',name:'Mock 2',currency:'THB',timezone_name:'Asia/Ho_Chi_Minh'}];
const settings=[{employeeId:'a',campaignAliases:'HUNG, HBLACK',testKey:'XZ',feePercent:3},{employeeId:'b',campaignAliases:'QANH',testKey:'XZ',feePercent:4}];
const insight=(a,id,name,day,spend)=>({account_id:a.account_id,account_currency:a.currency,campaign_id:id,campaign_name:name,date_start:day,date_stop:day,spend});
test('explicit accounts and version; Bangkok calendar including midnight',()=>{
  assert.deepEqual(periodFor('2026-12',new Date('2026-12-30T18:00:00Z')),{start:'2026-12-01',end:'2026-12-31',today:'2026-12-31'});
  assert.throws(()=>periodFor('2026-13',now()));
  assert.throws(()=>graphConfig({}));
  assert.throws(()=>accountSelection({}));
  assert.deepEqual(accountSelection({FACEBOOK_AD_ACCOUNT_IDS:'act_11,22,11'}),['11','22']);
  assert.equal(accountSelection({FACEBOOK_AD_ACCOUNT_IDS:'all'}),'all');
  assert.equal(sameBangkokDay({timezoneName:'Asia/Ho_Chi_Minh'},period),true);
  assert.equal(sameBangkokDay({timezoneName:'America/Los_Angeles'},period),false);
  assert.equal(sameBangkokDay({timezoneName:''},period),false);
});
test('Graph pagination uses fixed origin and token header; no token in URL, no remote paging URL',async()=>{
  const calls=[];
  const pages=createGraphReader({config:()=>({token:'dummy-only',version:'v25.0'}),fetchImpl:async(url,opts)=>{
    calls.push([url.toString(),opts.headers.Authorization]);
    assert.equal(url.origin,'https://graph.facebook.com');assert.equal(url.searchParams.has('access_token'),false);assert.equal(opts.redirect,'error');
    if(!url.searchParams.has('after'))return {ok:true,json:async()=>({data:[1],paging:{next:'https://wrong.invalid/?access_token=not-followed',cursors:{after:'cursor1'}}})};
    assert.equal(url.searchParams.get('after'),'cursor1');return {ok:true,json:async()=>({data:[2]})};
  }});
  assert.deepEqual(await pages('me/adaccounts',{limit:100}),[1,2]);assert.equal(calls.length,2);assert.equal(calls[0][1],'Bearer dummy-only');
  const forbidden=createGraphReader({config:()=>({token:'fake',version:'v25.0'}),fetchImpl:async()=>({ok:false,json:async()=>({error:{code:190,message:'fake private'}})})});
  await assert.rejects(forbidden('me/adaccounts',{}),{code:'ADS_TOKEN'});
});
test('full-day report, actual date independent of camp name, whole token aliases, currencies, duplicates and ambiguity',()=>{
  const rows=normalizeInsights([
    insight(accounts[0],'1','XZ HUNG 01/01 VCL','2026-12-31','100000.25'),
    insight(accounts[0],'2','HBLACK 31/12 VCL','2026-12-30','200000'),
    insight(accounts[0],'3','HUNGNAM 31/12 VCL','2026-12-31','900000'),
    insight(accounts[0],'4','QANH 31/12','2026-12-31','90000'),
  ],{id:'11',currency:'VND'},period).concat(normalizeInsights([insight(accounts[1],'5','XZ_HÙNG VCL','2026-12-31','50.25')],{id:'22',currency:'THB'},period));
  const a=aggregateReport(rows,settings,'a',period);
  assert.equal(a.days.length,31);assert.equal(a.matchedCampaigns,3);assert.equal(a.days[0].testVnd,0);
  assert.equal(a.days[30].testVnd,100000.25);assert.equal(a.days[30].testThb,50.25);assert.equal(a.days[30].scaleVnd,0);assert.equal(a.days[29].scaleVnd,200000);
  assert.equal(aggregateReport(rows,settings,'b',period).days[30].scaleVnd,90000);
  assert.throws(()=>aggregateReport(rows,[...settings,{employeeId:'c',campaignAliases:'HUNG',testKey:'XZ',feePercent:3}],'a',period),{code:'ADS_AMBIGUOUS'});
  const i=insight(accounts[0],'1','HUNG','2026-12-31','123');
  assert.throws(()=>normalizeInsights([i,i],{id:'11',currency:'VND'},period));
  for(const diff of [{date_stop:'2026-12-30'},{spend:'NaN'},{account_currency:'USD'},{account_id:'99'}])assert.throws(()=>normalizeInsights([{...i,...diff}],{id:'11',currency:'VND'},period));
});
test('cache shares raw account report across staff, not whole tokens; no data when missing or account partial',async()=>{
  let reads=0,graph=0,fail=false,clock=0;
  const service=createValleyAdReportService({getSettings:async()=>settings,getSelection:()=>['11','22'],now,cacheNow:()=>clock,pages:async(path,params)=>{
    if(path==='me/adaccounts'){reads++;return accounts;}
    graph++;assert.equal(params.time_increment,1);assert.equal(params.level,'campaign');assert.deepEqual(JSON.parse(params.time_range),{since:clock? '2026-12-31':'2026-12-01',until:'2026-12-31'});
    if(fail&&path.includes('22'))throw Error('failure');
    const account=accounts[path.includes('11')?0:1];
    return [insight(account,'1','HUNG','2026-12-31','20')];
  }});
  assert.equal((await service.report('unconfigured','2026-12')).configured,false);assert.equal(graph,0);assert.equal(reads,0);
  const [a,b]=await Promise.all([service.report('a','2026-12'),service.report('b','2026-12')]);
  assert.equal(reads,1);assert.equal(graph,2);assert.equal(a.days[30].scaleVnd,20);assert.equal(a.days[30].scaleThb,20);assert.equal(b.days[30].scaleVnd,0);
  clock+=121000;fail=true;await assert.rejects(service.report('a','2026-12'));
  assert.equal(graph,4);assert.equal(reads,1);
  const wrong=createValleyAdReportService({getSettings:async()=>settings,getSelection:()=>['11'],now,pages:async()=>[{...accounts[0],currency:'USD'}]});
  await assert.rejects(wrong.report('a','2026-12'),{code:'ADS_ACCOUNT_SCOPE'});
});
test('shop-wide settings cache invalidated on actual save, no additional DB writes',async()=>{
  const values=new Map();let reads=0;
  const store=createValleyAdSettingsStore({query:async(sql,args)=>{
    if(sql.includes('SELECT')){reads++;return {rows:[...values.values()]};}
    values.set(args[1],{employee_id:args[1],campaign_aliases:args[2],test_key:args[3],fee_basis_points:args[4]});return {rows:[]};
  }},()=> '100');
  assert.deepEqual(await store.listConfigured(),[]);assert.deepEqual(await store.listConfigured(),[]);assert.equal(reads,1);
  await store.save('a',{campaignAliases:'HUNG',testKey:'XZ',feePercent:3});
  assert.equal((await store.listConfigured())[0].feePercent,3);assert.equal(reads,2);
});
test('route uses read gate and scoped service, no leakage of provider errors',async()=>{
  let handlers,authorized=false;
  registerValleyAdReportRoute({get:(p,...h)=>{assert.equal(p,'/api/sales/valley-ad-report');handlers=h;}},()=>{}, {report:async(id,month)=>{if(id==='a')return {configured:false};throw new Error('private token error');}},(_q,res,next)=>authorized?next():res.status(401).json({success:false}));
  const call=async(employeeId)=>{let status=200,data;const res={status:s=>{status=s;return res;},json:d=>{data=d;return res;}};await handlers[0]({query:{employeeId,month:'2026-12'}},res,()=>handlers[1]({query:{employeeId,month:'2026-12'}},res));return {status,data};};
  assert.equal((await call('a')).status,401);authorized=true;
  assert.equal((await call('a')).data.configured,false);const failed=await call('b');assert.equal(failed.status,503);assert.doesNotMatch(JSON.stringify(failed),/private token/);
});

test('monthly snapshot warm report only replaces today, recent replay corrects yesterday, old months cached; no extra Graph on progress',async()=>{
  let clock=0, calls=[], todayValue=20, yesterdayValue=10, failed=false, waiting=null;
  const service=createValleyAdReportService({getSettings:async()=>settings,getSelection:()=>['11','22'],now,cacheNow:()=>clock,pages:async(path,params)=>{
    if(path==='me/adaccounts')return accounts;
    const {since,until}=JSON.parse(params.time_range);
    const account=accounts[path.includes('11')?0:1];calls.push({since,until});
    if(waiting)await waiting;
    if(failed&&account.account_id==='22')throw Error('failed account');
    return [insight(account,'1','HUNG','2026-12-01','5'),insight(account,'1','HUNG','2026-12-30',String(yesterdayValue)),insight(account,'1','HUNG','2026-12-31',String(todayValue))].filter(x=>x.date_start>=since&&x.date_start<=until&&Number(x.spend)>0);
  }});
  let release;waiting=new Promise(r=>{release=r;});
  const first=service.report('a','2026-12');await new Promise(r=>setImmediate(r));
  assert.deepEqual(service.progress('2026-12'),{completed:0,total:2,mode:'full'});
  assert.equal(calls.length,2);release();waiting=null;
  const initial=await first;const cached=await service.cachedReport('a','2026-12');assert.equal(cached.cached,true);assert.deepEqual(cached.days,initial.days);assert.equal(calls.length,2);assert.equal((await service.cachedReport('a','2026-11')).cached,false);assert.equal(initial.days[0].scaleVnd,5);assert.equal(initial.days[29].scaleVnd,10);assert.equal(initial.days[30].scaleVnd,20);
  assert.equal(service.progress('2026-12'),null);
  await service.report('b','2026-12');assert.equal(calls.length,2);
  clock=121000;todayValue=0;
  const warm=await service.report('a','2026-12');assert.equal(calls.length,4);assert.deepEqual(calls[2],{since:'2026-12-31',until:'2026-12-31'});
  assert.equal(warm.days[29].scaleVnd,10);assert.equal(warm.days[30].scaleVnd,0);
  clock=16*60000;yesterdayValue=12;todayValue=3;
  const recent=await service.report('a','2026-12');assert.deepEqual(calls[4],{since:'2026-12-30',until:'2026-12-31'});assert.equal(recent.days[29].scaleVnd,12);assert.equal(recent.days[30].scaleVnd,3);
  clock+=121000;failed=true;todayValue=99;await assert.rejects(service.report('a','2026-12'));
  const failedCalls=calls.length;await assert.rejects(service.report('b','2026-12'));assert.equal(calls.length,failedCalls);
  clock+=61000;failed=false;todayValue=7;
  const recovered=await service.report('a','2026-12');assert.equal(recovered.days[30].scaleVnd,7);assert.equal(recovered.days[29].scaleVnd,12);
  clock=61*60000;const full=await service.report('a','2026-12');assert.deepEqual(calls.at(-1),{since:'2026-12-01',until:'2026-12-31'});assert.equal(full.days[0].scaleVnd,5);
  await service.report('a','2026-11');const oldCalls=calls.length;clock+=5*60000;await service.report('b','2026-11');assert.equal(calls.length,oldCalls);
});

test('all account scope changes force complete replacement; day rollover refreshes prior day and new day',async()=>{
  let clock=0,date=new Date('2026-12-30T08:00:00Z'),inventoryRows=accounts.slice(0,1),ranges=[];
  const service=createValleyAdReportService({getSettings:async()=>settings,getSelection:()=>'all',now:()=>date,cacheNow:()=>clock,pages:async(path,params)=>{
    if(path==='me/adaccounts')return inventoryRows;
    ranges.push(JSON.parse(params.time_range));return [];
  }});
  await service.report('a','2026-12');
  clock=16*60000;inventoryRows=accounts;date=new Date('2026-12-31T08:00:00Z');
  await service.report('a','2026-12');assert.equal(ranges.at(-1).since,'2026-12-01');
  assert.equal((await service.report('a','2026-12')).accountCount,2);
  const another=createValleyAdReportService({getSettings:async()=>settings,getSelection:()=>['11'],now:()=>date,cacheNow:()=>clock,pages:async(path,params)=>{if(path==='me/adaccounts')return accounts;ranges.push(JSON.parse(params.time_range));return []}});
  date=new Date('2026-12-29T08:00:00Z');await another.report('a','2026-12');
  clock+=121000;date=new Date('2026-12-30T08:00:00Z');const r=await another.report('a','2026-12');assert.deepEqual(ranges.at(-1),{since:'2026-12-28',until:'2026-12-30'});assert.equal(r.end,'2026-12-30');
});
