'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createValleyAdReportService,AdsReportError}=require('../services/valleyAdReport');
const now=()=>new Date('2027-01-01T06:00:00Z');
const accounts=[{account_id:'11',name:'VALLEY 1',currency:'VND',timezone_name:'Asia/Bangkok'},{account_id:'22',name:'VALLEY 2',currency:'THB',timezone_name:'Asia/Ho_Chi_Minh'}];
const settings=[{employeeId:'a',campaignAliases:'HUNG',testKey:'XZ',feePercent:3},{employeeId:'b',campaignAliases:'QANH',testKey:'XZ',feePercent:4}];
function fixture(opts={}){
  const calls=[];
  const pages=async(path,params)=>{
    calls.push({path,params});
    if(path==='me/adaccounts')return accounts;
    if(path.endsWith('/campaigns')){
      if(opts.noMetadata)throw Error('metadata unavailable');
      return [{id:'1',effective_status:'ACTIVE',daily_budget:path.includes('11')?'62000':'8000'}];
    }
    if(opts.fallback&&params.fields.endsWith(',results'))throw new AdsReportError('unsupported',503,'ADS_INVALID_PARAMETER');
    const a=accounts[path.includes('11')?0:1],range=JSON.parse(params.time_range);
    assert.equal(params.level,'campaign');assert.equal(params.time_increment,'all_days');assert.equal(params.use_unified_attribution_setting,'true');
    const row=(id,name)=>({account_id:a.account_id,account_currency:a.currency,campaign_id:id,campaign_name:name,date_start:range.since,date_stop:range.until,spend:'100',impressions:'1000',clicks:'10',actions:[{action_type:'onsite_conversion.messaging_conversation_started_7d',value:'2'},{action_type:'comment',value:'3'},{action_type:'purchase',value:'4'},{action_type:'omni_purchase',value:'4'}],results:params.fields.endsWith(',results')?[{indicator:'actions:purchase',values:[{value:'4',attribution_windows:['default']},{value:'3',attribution_windows:['1d_click']}]}]:undefined,...opts.row});
    return [row('1','XZ HÙNG 31/12 VCL'),row('2','HUNGNAM'),row('3','QANH NHAN')];
  };
  return {calls,service:createValleyAdReportService({pages,getSelection:()=>['11','22'],getSettings:async()=>opts.settings||settings,now})};
}
test('campaign date range, employee scope, exact actions without purchase double count, VND and THB budgets, raw caching across employees',async()=>{
  const {service,calls}=fixture();
  const r=await service.campaignDetails('a','2026-12','2026-12-30','2026-12-31');
  assert.equal(r.rows.length,2);assert.equal(r.feePercent,3);assert.deepEqual(r.rows.map(x=>x.kind),['test','test']);
  assert.equal(r.rows[0].messages,2);assert.equal(r.rows[0].comments,3);assert.equal(r.rows[0].purchases,4);
  assert.deepEqual(r.rows[0].results,[{indicator:'actions:purchase',value:4}]);
  assert.equal(r.rows[0].budget.amount,62000);assert.equal(r.rows[1].budget.amount,80);
  assert.equal(r.metadataIncomplete,false);assert.equal(r.accounts.length,2);
  assert.equal(calls.length,5);await service.campaignDetails('a','2026-12','2026-12-30','2026-12-31');
  const b=await service.campaignDetails('b','2026-12','2026-12-30','2026-12-31');
  assert.equal(calls.length,5);assert.equal(b.rows.length,2);assert.equal(b.rows[0].kind,'scale');
});
test('fallback when results unsupported; metadata errors keep spend; unavailable actions not fabricated',async()=>{
  const {service}=fixture({fallback:true,noMetadata:true,row:{actions:undefined}});
  const r=await service.campaignDetails('a','2026-12','2026-12-31','2026-12-31');
  assert.equal(r.rows.length,2);assert.equal(r.rows[0].spend,100);assert.equal(r.metadataIncomplete,true);
  assert.equal(r.rows[0].status,null);assert.equal(r.rows[0].budget,null);assert.equal(r.rows[0].messages,null);assert.deepEqual(r.rows[0].results,[]);
});
test('reject future/overlong/invalid dates and ambiguous ownership or mismatched insight scope',async()=>{
  const {service}=fixture();
  for(const [m,s,e] of [['2026-12','2026-09-01','2026-12-31'],['2027-01','2027-01-01','2027-01-02'],['2026-12','2026-12-32','2026-12-32'],['2026-12','2026-12-31','2026-12-01']])await assert.rejects(service.campaignDetails('a',m,s,e),{code:'ADS_CAMPAIGN_RANGE'});
  await assert.rejects(service.campaignDetails('none','2026-12','2026-12-01','2026-12-31'),{code:'ADS_CAMPAIGN_SETTINGS'});
  await assert.rejects(fixture({row:{account_id:'99'}}).service.campaignDetails('a','2026-12','2026-12-01','2026-12-31'));
  await assert.rejects(fixture({settings:[...settings,{employeeId:'c',campaignAliases:'HUNG',testKey:'XZ',feePercent:3}]}).service.campaignDetails('a','2026-12','2026-12-01','2026-12-31'),{code:'ADS_AMBIGUOUS'});
});
test('detail mode route is gated and returns scoped payload',async()=>{
  const {registerValleyAdReportRoute}=require('../routes/valleyAdReport');
  let handler,allowed=false,called=0;
  registerValleyAdReportRoute({get:(_p,gate,fn)=>{handler=(req,res)=>gate(req,res,()=>fn(req,res));}},()=>{},{
    campaignDetails:async(...args)=>{called++;assert.deepEqual(args,['a','2026-12','2026-12-01','2026-12-31']);return {rows:[]};}
  },(_req,res,next)=>allowed?next():res.status(401).json({success:false}));
  const run=async()=>{let status=200,body;const res={status(v){status=v;return res},json(v){body=v;return res}};await handler({query:{detail:'1',employeeId:'a',month:'2026-12',start:'2026-12-01',end:'2026-12-31'}},res);return {status,body};};
  assert.equal((await run()).status,401);assert.equal(called,0);allowed=true;assert.equal((await run()).body.success,true);assert.equal(called,1);
});

test('cross-month period uses actual dates independent of dashboard month; indicator survives unavailable values',async()=>{
  const {service,calls}=fixture({row:{results:[{indicator:'actions:onsite_conversion.purchase',values:[]}]}});
  const r=await service.campaignDetails('a','2026-12','2026-12-30','2027-01-01');
  assert.deepEqual(r.rows[0].results,[{indicator:'actions:onsite_conversion.purchase',value:null}]);
  assert.ok(calls.filter(c=>c.path.endsWith('/insights')).every(c=>JSON.parse(c.params.time_range).until==='2027-01-01'));
  const r2=await fixture({row:{results:[],result_values_performance_indicator:'actions:onsite_conversion.lead_grouped'}}).service.campaignDetails('a','2027-01','2026-12-31','2027-01-01');
  assert.deepEqual(r2.rows[0].results,[{indicator:'actions:onsite_conversion.lead_grouped',value:null}]);
});
