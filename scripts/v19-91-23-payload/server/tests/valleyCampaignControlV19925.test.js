'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createCampaignControl,minorUnits}=require('../services/valleyCampaignControl');
const token='mock-private-token';
const base={employeeId:'a',accountId:'11',campaignId:'123456789012345678',currency:'VND',action:'status',expectedStatus:'ACTIVE',nextStatus:'PAUSED'};
function fixture(opts={}){
  const c={id:base.campaignId,account_id:'11',name:'HUNG VCL NHAN',status:'ACTIVE',effective_status:'ACTIVE',daily_budget:'152000',...opts.campaign};
  const calls=[],invalidations=[];let settingsReads=0;
  const control=createCampaignControl({...(opts.realCredentials?{}:{readCredentials:()=>({config:{token,version:'v25.0'},selection:opts.selection??['11']})}),getSettings:async()=>{settingsReads++;return opts.settings??[{employeeId:'a',campaignAliases:'HUNG'}];},invalidate:k=>invalidations.push(k),
    fetchImpl:async(url,init)=>{
      const path=url.pathname.split('/').at(-1),form=init.body?Object.fromEntries(init.body):null;
      calls.push({path,method:init.method,form});
      assert.equal(url.hostname,'graph.facebook.com');assert.equal(init.headers.Authorization,'Bearer '+token);assert.ok(!String(url).includes(token));assert.equal(init.redirect,'error');
      if(opts.expired)return {ok:false,status:400,json:async()=>({error:{code:190,message:token}})};
      if(opts.inaccessible)return {ok:false,status:403,json:async()=>({error:{code:200,message:token}})};
      if(path==='act_11')return {ok:true,json:async()=>({account_id:'11',currency:opts.currency||'VND',account_status:1})};
      if(init.method==='POST'){
        if(opts.permission)return {ok:false,status:403,json:async()=>({error:{code:200,message:token}})};
        if(!opts.noApply)Object.assign(c,form);
        if(opts.timeout)throw Error('timeout '+token);
        return {ok:true,json:async()=>({success:true})};
      }
      return {ok:true,json:async()=>({...c})};
    }});
  return {c,calls,invalidations,get settingsReads(){return settingsReads;},run:body=>control({body:{...base,...body}}),control};
}
const posts=f=>f.calls.filter(c=>c.method==='POST');
test('only configured state is changed, read-after-write returns actual effective delivery',async()=>{
  const f=fixture(),r=await f.run({});
  assert.equal(r.configuredStatus,'PAUSED');assert.equal(r.status,'ACTIVE');assert.deepEqual(posts(f),[{path:base.campaignId,method:'POST',form:{status:'PAUSED'}}]);assert.equal(f.calls.length,4);assert.ok(f.invalidations.every(x=>x==='11'));
});
test('turn on, VND daily, THB lifetime budget; exact minor units and no fee',async()=>{
  const f=fixture({campaign:{status:'PAUSED'}});assert.equal((await f.run({expectedStatus:'PAUSED',nextStatus:'ACTIVE'})).configuredStatus,'ACTIVE');
  const v=fixture();assert.equal((await v.run({action:'budget',budgetType:'daily',expectedAmount:'152000',amount:'162000'})).budget.amount,162000);
  assert.deepEqual(posts(v)[0].form,{daily_budget:'162000'});
  const t=fixture({currency:'THB',campaign:{daily_budget:'0',lifetime_budget:'12345'}});
  const r=await t.run({currency:'THB',action:'budget',budgetType:'lifetime',expectedAmount:'123.45',amount:'150.03'});
  assert.deepEqual(posts(t)[0].form,{lifetime_budget:'15003'});assert.equal(r.budget.amount,150.03);
  for(const x of ['0','-1','1e5','1.000','NaN',' 2','1,000'])assert.throws(()=>minorUnits(x,'THB'));
  assert.equal(minorUnits('12.1','THB'),'1210');assert.throws(()=>minorUnits('1.1','VND'));
});
test('wrong account/employee/currency, conflicting aliases, archive, missing budget, stale data never write',async()=>{
  const cases=[
    [fixture({selection:['22']}),{},'ADS_ACCOUNT_SCOPE'],
    [fixture({campaign:{account_id:'22'}}),{},'ADS_ACCOUNT_SCOPE'],
    [fixture({currency:'THB'}),{},'ADS_ACCOUNT_SCOPE'],
    [fixture({campaign:{name:'OTHER NHAN'}}),{},'ADS_CAMPAIGN_SCOPE'],
    [fixture({settings:[{employeeId:'a',campaignAliases:'HUNG'},{employeeId:'b',campaignAliases:'HUNG'}]}),{},'ADS_CAMPAIGN_SCOPE'],
    [fixture({campaign:{status:'ARCHIVED'}}),{},'ADS_CONTROL_STATUS'],
    [fixture({campaign:{daily_budget:'0'}}),{action:'budget',budgetType:'daily',expectedAmount:'152000',amount:'162000'},'ADS_CONTROL_BUDGET'],
    [fixture({campaign:{status:'PAUSED'}}),{},'ADS_CONTROL_STALE'],
    [fixture(),{action:'budget',budgetType:'daily',expectedAmount:'123',amount:'456'},'ADS_CONTROL_STALE']
  ];
  for(const [f,b,code] of cases){await assert.rejects(f.run(b),{code});assert.equal(posts(f).length,0);}
});
test('permissions and ambiguous mutation, no retry, no token leakage, invalidate metadata',async()=>{
  const p=fixture({permission:true});await assert.rejects(p.run({}),e=>e.code==='ADS_PERMISSION'&&!e.message.includes(token));assert.equal(posts(p).length,1);
  const t=fixture({timeout:true});assert.equal((await t.run({})).configuredStatus,'PAUSED');assert.equal(posts(t).length,1);
  const n=fixture({timeout:true,noApply:true});await assert.rejects(n.run({}),{code:'ADS_MUTATION_UNKNOWN'});assert.equal(posts(n).length,1);assert.ok(n.invalidations.length);
});
test('concurrent duplicate mutation receives conflict',async()=>{
  const f=fixture();const work=f.run({});await assert.rejects(f.run({}),{code:'ADS_CONTROL_BUSY'});await work;assert.equal(posts(f).length,1);
});

const {registerValleyCampaignControlRoute}=require('../routes/valleyCampaignControl');
const headers={'x-pixelalbum-facebook-token':token,'x-pixelalbum-facebook-accounts':'11'};
function routeFixture(control){
  let handler;
  registerValleyCampaignControlRoute({post:(path,...chain)=>{assert.equal(path,'/api/sales/valley-campaign-control');handler=(req,res)=>{let i=0;const next=()=>chain[i++](req,res,next);return next();};}},control);
  return async(reqHeaders={},body=base)=>{
    let status=200,result;const responseHeaders={};
    const res={set(k,v){responseHeaders[k]=v;return res},status(v){status=v;return res},json(v){result=v;return res}};
    await handler({headers:reqHeaders,body},res);
    assert.equal(responseHeaders['Cache-Control'],'no-store');
    assert.ok(!JSON.stringify(result).includes(token));
    return {status,body:result};
  };
}
test('without admin JWT, valid Facebook token can enable, pause and change budget through actual route + service',async()=>{
  const f=fixture({realCredentials:true}),request=routeFixture(f.control);
  assert.equal((await request(headers)).body.campaign.configuredStatus,'PAUSED');
  assert.equal((await request(headers,{...base,expectedStatus:'PAUSED',nextStatus:'ACTIVE'})).body.campaign.configuredStatus,'ACTIVE');
  const budget=await request(headers,{...base,action:'budget',budgetType:'daily',expectedAmount:'152000',amount:'162000'});
  assert.equal(budget.status,200);assert.equal(budget.body.campaign.budget.amount,162000);assert.equal(posts(f).length,3);
});
test('missing/invalid Facebook token or account selection rejected, even with JWT; no server token fallback',async()=>{
  const f=fixture({realCredentials:true}),request=routeFixture(f.control);
  const requests=[{}, {authorization:'Bearer admin-jwt'}, {'x-pixelalbum-facebook-token':'bad','x-pixelalbum-facebook-accounts':'11'}, {'x-pixelalbum-facebook-token':token}, {...headers,'x-pixelalbum-facebook-accounts':'12'}];
  for(const h of requests){const r=await request(h);assert.ok(r.status>=400);assert.equal(r.body.success,false);}
  assert.equal(f.calls.length,0);assert.equal(f.settingsReads,0);
});
test('expired/no-account-access token cannot mutate or read shared aliases; read-only token denied by Meta',async()=>{
  for(const options of [{expired:true},{inaccessible:true},{permission:true}]){
    const f=fixture({realCredentials:true,...options}),request=routeFixture(f.control);
    const r=await request(headers);
    assert.equal(r.status,403);assert.equal(r.body.success,false);assert.equal(r.body.code,options.expired?'ADS_TOKEN':'ADS_PERMISSION');
    assert.equal(f.c.status,'ACTIVE');
    assert.equal(posts(f).length,options.permission?1:0);
    if(!options.permission)assert.equal(f.settingsReads,0);
  }
});
