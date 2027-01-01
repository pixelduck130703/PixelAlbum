'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
let jwt;try{jwt=require('jsonwebtoken');}catch(e){if(e.code!=='MODULE_NOT_FOUND')throw e;}
const {createCampaignControl,minorUnits}=require('../services/valleyCampaignControl');
const token='mock-private-token';
const base={employeeId:'a',accountId:'11',campaignId:'123456789012345678',currency:'VND',action:'status',expectedStatus:'ACTIVE',nextStatus:'PAUSED'};
function fixture(opts={}){
  const c={id:base.campaignId,account_id:'11',name:'HUNG VCL NHAN',status:'ACTIVE',effective_status:'ACTIVE',daily_budget:'152000',...opts.campaign};
  const calls=[],invalidations=[];
  const control=createCampaignControl({readCredentials:()=>({config:{token,version:'v25.0'},selection:opts.selection??['11']}),getSettings:async()=>opts.settings??[{employeeId:'a',campaignAliases:'HUNG'}],invalidate:k=>invalidations.push(k),
    fetchImpl:async(url,init)=>{
      const path=url.pathname.split('/').at(-1),form=init.body?Object.fromEntries(init.body):null;
      calls.push({path,method:init.method,form});
      assert.equal(url.hostname,'graph.facebook.com');assert.equal(init.headers.Authorization,'Bearer '+token);assert.ok(!String(url).includes(token));assert.equal(init.redirect,'error');
      if(path==='act_11')return {ok:true,json:async()=>({account_id:'11',currency:opts.currency||'VND',account_status:1})};
      if(init.method==='POST'){
        if(opts.permission)return {ok:false,status:403,json:async()=>({error:{code:200,message:token}})};
        if(!opts.noApply)Object.assign(c,form);
        if(opts.timeout)throw Error('timeout '+token);
        return {ok:true,json:async()=>({success:true})};
      }
      return {ok:true,json:async()=>({...c})};
    }});
  return {c,calls,invalidations,run:body=>control({body:{...base,...body}}),control};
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
test('mutation route explicitly requires existing admin middleware',()=>{
  const source=require('node:fs').readFileSync(require.resolve('../routes/valleyCampaignControl'),'utf8');
  assert.ok(source.includes("router.post('/api/sales/valley-campaign-control'"));
  assert.match(source,/},verifyAdminToken,async/);assert.ok(!source.includes('salesReadAccess'));
});
test('actual admin JWT middleware rejects public readers, non-admin and expired tokens',{skip:!jwt&&'Backend dependencies not installed in this test environment'},async()=>{
  const {registerValleyCampaignControlRoute}=require('../routes/valleyCampaignControl');
  const old=process.env.JWT_SECRET;process.env.JWT_SECRET='unit-test-secret';
  try{
    let handler,called=0;
    registerValleyCampaignControlRoute({post:(path,...chain)=>{assert.equal(path,'/api/sales/valley-campaign-control');handler=(req,res)=>{let i=0;const next=()=>chain[i++](req,res,next);return next();};}},async()=>{called++;return {id:'1'};});
    async function request(authorization){
      let status=200,body;const res={set(){return res},status(v){status=v;return res},json(v){body=v;return res}};
      await handler({headers:{authorization}},res);return {status,body};
    }
    const signature=(role,expiresIn=3600)=>'Bearer '+jwt.sign({role},process.env.JWT_SECRET,{expiresIn});
    assert.equal((await request()).status,401);assert.equal((await request(signature('viewer'))).status,403);assert.equal((await request(signature('admin',-1))).status,401);assert.equal(called,0);
    assert.equal((await request(signature('admin'))).body.success,true);assert.equal(called,1);
  }finally{if(old===undefined)delete process.env.JWT_SECRET;else process.env.JWT_SECRET=old;}
});
