'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {normalizeInsights,aggregateReport,createValleyAdReportService,AdsReportError}=require('../services/valleyAdReport');
const period={start:'2027-01-01',end:'2027-01-02',today:'2027-01-02'};
const now=()=>new Date('2027-01-02T08:00:00Z');
const va={id:'11',currency:'VND'},ta={id:'22',currency:'THB'};
const settings=[{employeeId:'a',campaignAliases:'HUNG',testKey:'XZ',feePercent:3},{employeeId:'b',campaignAliases:'QANH',testKey:'XZ',feePercent:3}];
const actions=(m,c)=>[{action_type:'onsite_conversion.messaging_conversation_started_7d',value:String(m)},{action_type:'messaging_conversation_started_7d',value:String(m)},{action_type:'comment',value:String(c)},{action_type:'post_engagement',value:'987'}];
function row(a,id,day,name,spend,events){return {account_id:a.id,account_currency:a.currency,campaign_id:id,campaign_name:name,date_start:day,date_stop:day,spend:String(spend),...(events===undefined?{}:{actions:events})};}
test('DATA sums actual date and employee across currencies, test/scale, no duplicate alias, includes zero spend events',()=>{
 const v=normalizeInsights([row(va,'1',period.start,'HUNG NHAN',100,actions(10,2)),row(va,'2',period.start,'XZ HUNG',0,actions(3,4)),row(va,'3',period.start,'HUNGNAM',10,actions(99,99)),row(va,'4',period.start,'QANH',10,actions(3,4)),row(va,'5',period.end,'HUNG',200)],va,period);
 const t=normalizeInsights([row(ta,'1',period.start,'HUNG',20,[{action_type:'messaging_conversation_started_7d',value:'5'},{action_type:'comment',value:'1'}])],ta,period);
 const r=aggregateReport([...v,...t],settings,'a',period);
 assert.equal(r.days[0].data,25);assert.equal(r.days[1].data,0);assert.equal(r.days[0].scaleVnd,100);assert.equal(r.days[0].scaleThb,20);assert.equal(r.days[0].testVnd,0);
 assert.equal(aggregateReport([...v,...t],settings,'b',period).days[0].data,7);
});
test('invalid/null actions do not silently count as zero; spend unaffected',()=>{
 const rows=normalizeInsights([row(va,'1',period.start,'HUNG',100,null),row(va,'2',period.start,'HUNG',200,actions(3,4)),row(va,'3',period.end,'HUNG',0,[{action_type:'comment',value:'bad'}])],va,period);
 const result=aggregateReport(rows,settings,'a',period);
 assert.equal(result.days[0].data,null);assert.equal(result.days[0].scaleVnd,300);assert.equal(result.days[1].data,null);
 assert.equal(normalizeInsights([row(va,'1',period.start,'HUNG',100)],va,period,{actionsRequested:false})[0].data,null);
});
test('monthly report requests actions in same Graph query, warm refresh and old snapshots preserve DATA',async()=>{
 let clock=0,calls=[],data=5;
 const service=createValleyAdReportService({getSettings:async()=>settings,getSelection:()=>['11'],now,cacheNow:()=>clock,pages:async(path,params)=>{
  if(path==='me/adaccounts')return [{account_id:'11',currency:'VND',name:'Mock',timezone_name:'Asia/Bangkok'}];
  calls.push(params);assert.ok(params.fields.includes(',actions'));assert.equal(params.use_unified_attribution_setting,'true');
  const {since,until}=JSON.parse(params.time_range);
  return [row(va,'1',period.start,'HUNG',100,actions(2,3)),row(va,'1',period.end,'HUNG',200,actions(data,1))].filter(r=>r.date_start>=since&&r.date_start<=until);
 }});
 let result=await service.report('a','2027-01');assert.deepEqual(result.days.map(d=>d.data),[5,6]);assert.equal(calls.length,1);
 clock=121000;data=9;result=await service.report('a','2027-01');assert.deepEqual(result.days.map(d=>d.data),[5,10]);assert.equal(calls.length,2);
});
test('unsupported actions falls back to spend-only without fabricating DATA',async()=>{
 let calls=0;
 const service=createValleyAdReportService({getSettings:async()=>settings,getSelection:()=>['11'],now,pages:async(path,params)=>{
  if(path==='me/adaccounts')return [{account_id:'11',currency:'VND',name:'Mock',timezone_name:'Asia/Bangkok'}];
  calls++;if(params.fields.includes(',actions'))throw new AdsReportError('unsupported',503,'ADS_INVALID_PARAMETER');
  return [row(va,'1',period.start,'HUNG',100)];
 }});
 const result=await service.report('a','2027-01');assert.equal(calls,2);assert.equal(result.days[0].scaleVnd,100);assert.equal(result.days[0].data,null);
});
