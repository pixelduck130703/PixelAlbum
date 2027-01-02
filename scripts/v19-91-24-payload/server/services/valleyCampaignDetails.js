'use strict';
const {createDbReadCache}=require('./dbReadCache');
const {getRevenue,resolveCampaignRevenue}=require('./valleyCampaignRevenue');
const ID=/^\d{1,30}$/;
const DAY=/^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const validDate=s=>typeof s==='string'&&DAY.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
function metric(v){
  if(typeof v!=='number'&&!(typeof v==='string'&&/^\d+(\.\d+)?$/.test(v)))return null;
  const n=Number(v);return Number.isFinite(n)&&n>=0&&n<=Number.MAX_SAFE_INTEGER?n:null;
}
function actionValue(actions,keys){
  if(!Array.isArray(actions))return null;
  for(const key of keys){
    const found=actions.filter(a=>a?.action_type===key);
    if(found.length)return found.length===1?metric(found[0].value):null;
  }
  // The actions response is sparse: absent action types have no reported events.
  return 0;
}
function nativeResults(results,performanceIndicator){
  const items=(Array.isArray(results)?results:[]).slice(0,20).flatMap(r=>{
    if(typeof r?.indicator!=='string'||!r.indicator.trim())return [];
    const values=Array.isArray(r.values)?r.values:[];
    // Do not add overlapping attribution windows; request the unified default.
    const explicit=values.find(v=>Array.isArray(v?.attribution_windows)&&v.attribution_windows.includes('default'));
    const value=metric((explicit|| (values.length===1?values[0]:null))?.value);
    return [{indicator:r.indicator.slice(0,150),value}];
  });
  if(!items.length&&typeof performanceIndicator==='string'&&performanceIndicator.trim()&&performanceIndicator.toLowerCase()!=='none')
    items.push({indicator:performanceIndicator.slice(0,150),value:null});
  return items;
}
function budgetFor(row,currency){
  // Campaign budgets are expressed in currency minor units, VND uses whole dong.
  for(const [field,type] of [['daily_budget','daily'],['lifetime_budget','lifetime']]){
    const v=metric(row?.[field]);
    if(v>0&&Number.isSafeInteger(v))return {type,amount:currency==='THB'?v/100:v};
  }
  return null;
}
function normalizeRow(row,account,range,fail,cents){
  if(typeof row?.campaign_id!=='string'||!ID.test(row.campaign_id)||typeof row.campaign_name!=='string'||String(row.account_id)!==account.id||row.account_currency!==account.currency||
   row.date_start!==range.start||row.date_stop!==range.end)throw fail('Facebook trả chi tiết camp sai kỳ, tài khoản hoặc tiền tệ.');
  const messages=actionValue(row.actions,['onsite_conversion.messaging_conversation_started_7d','messaging_conversation_started_7d']);
  const comments=actionValue(row.actions,['comment']);
  return {id:row.campaign_id,accountId:account.id,name:row.campaign_name,currency:account.currency,
    spend:cents(row.spend)/100,impressions:metric(row.impressions),clicks:metric(row.clicks),messages,comments,
    purchases:actionValue(row.actions,['omni_purchase','purchase','offsite_conversion.fb_pixel_purchase','onsite_conversion.purchase']),
    results:nativeResults(row.results,row.result_values_performance_indicator)};
}
function createCampaignDetails({pages,listAccounts,getSelection,getSettings,periodFor,resolveAccounts,sameBangkokDay,normalizeName,tokenMatcher,cents,mapLimit,now,cacheNow,AdsReportError,loadRevenue=getRevenue}){
  const fail=(message,status=503,code='ADS_CAMPAIGN_UNAVAILABLE')=>new AdsReportError(message,status,code);
  const reports=createDbReadCache({ttlMs:120000,errorTtlMs:30000,maxEntries:5,now:cacheNow});
  const historical=createDbReadCache({ttlMs:6*60*60000,errorTtlMs:30000,maxEntries:5,now:cacheNow});
  const metadata=createDbReadCache({ttlMs:10*60000,errorTtlMs:60000,maxEntries:100,now:cacheNow});
  const adMappings=createDbReadCache({ttlMs:6*60*60000,errorTtlMs:30000,maxEntries:5000,now:cacheNow});
  async function lookupAds(ids){
    const map=new Map(),pending=[];
    for(const id of ids){
      if(!ID.test(id))continue;
      const known=adMappings.peek(id);
      if(known)map.set(id,known);
      else if(pending.length<120)pending.push(id);
    }
    const signal=AbortSignal.timeout(12000);
    await mapLimit(pending,6,async id=>{
      if(signal.aborted)return;
      try{
        const row=await adMappings.read(id,async()=>{
          const result=await pages(id,{fields:'id,campaign_id,account_id'},{singleAd:true,signal,maxPages:1,maxRows:1});
          const a=result[0];
          if(result.length!==1||a?.id!==id||typeof a.campaign_id!=='string'||!ID.test(a.campaign_id)||typeof a.account_id!=='string'||!ID.test(a.account_id))throw Error('invalid ad');
          return {campaignId:a.campaign_id,accountId:a.account_id};
        });
        map.set(id,row);
      }catch{}
    });
    return map;
  }

  // Bound concurrent raw detail reads per credential; filters never make requests.
  let active=0;
  const baseFields='account_id,account_currency,campaign_id,campaign_name,date_start,date_stop,spend,impressions,clicks,actions';
  async function loadRange(accounts,range){
    if(active>=2)throw fail('Đang tải báo cáo Campaign khác. Thử lại sau.',503,'ADS_BUSY');
    active++;
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),55000);
    let total=0;
    try{
      const groups=await mapLimit(accounts,3,async account=>{
        const path='act_'+account.id+'/insights';
        const params={level:'campaign',time_increment:'all_days',time_range:JSON.stringify({since:range.start,until:range.end}),use_unified_attribution_setting:'true',limit:500};
        let insights;
        const options={signal:controller.signal,maxRows:30000,maxPages:70};
        try{insights=await pages(path,{...params,fields:baseFields+',result_values_performance_indicator,results'},options);}
        catch(e){
          if(e?.code!=='ADS_INVALID_PARAMETER')throw e;
          // Older API versions may support results but not the separate indicator.
          try{insights=await pages(path,{...params,fields:baseFields+',results'},options);}
          catch(e){if(e?.code!=='ADS_INVALID_PARAMETER')throw e;
            // Preserve spend/actions if Meta does not support results.
            insights=await pages(path,{...params,fields:baseFields},options);}
        }
        const seen=new Set();
        const rows=insights.map(r=>{const v=normalizeRow(r,account,range,fail,cents);if(seen.has(v.id))throw fail('Facebook trả camp trùng nhau.');seen.add(v.id);return v;});
        total+=rows.length;if(total>60000)throw fail('Chi tiết Campaign quá lớn. Hãy giảm khoảng ngày hoặc số tài khoản.');
        return rows;
      });
      return {rows:groups.flat(),updatedAt:now().toISOString()};
    }finally{clearTimeout(timer);controller.abort();active--;}
  }
  async function getMetadata(account,signal){
    return metadata.read(account.id,async()=>{
      const rows=await pages('act_'+account.id+'/campaigns',{fields:'id,effective_status,status,daily_budget,lifetime_budget',limit:500},{maxRows:30000,maxPages:65,signal:AbortSignal.any([signal,AbortSignal.timeout(25000)])});
      const map=new Map();
      for(const r of rows)if(typeof r?.id==='string'&&ID.test(r.id))map.set(r.id,{configuredStatus:typeof r.status==='string'?r.status:null,status:typeof r.effective_status==='string'?r.effective_status:typeof r.status==='string'?r.status:null,budget:budgetFor(r,account.currency)});
      return map;
    });
  }
  async function details(employeeId,month,start,end,{includePancake=false,settingsProvider}={}){
    const period=periodFor(month,now());
    if(!validDate(start)||!validDate(end)||end>period.today||start>end||(Date.parse(end)-Date.parse(start))/86400000>=93)
      throw fail('Chọn tối đa 93 ngày, không vượt hôm nay.',400,'ADS_CAMPAIGN_RANGE');
    const {settings,...settingsState}=settingsProvider?await settingsProvider():{settings:await getSettings()};
    const current=settings.find(s=>s.employeeId===employeeId);
    if(!current)throw fail('Lưu tên nhận diện camp và phí của nhân viên trước.',400,'ADS_CAMPAIGN_SETTINGS');
    const accounts=resolveAccounts(await listAccounts(),getSelection()),range={...period,start,end};
    if(accounts.some(a=>!['VND','THB'].includes(a.currency)||!sameBangkokDay(a,range)))throw fail('Chỉ dùng tài khoản VND/THB, múi giờ GMT+7.',400,'ADS_ACCOUNT_SCOPE');
    const key=JSON.stringify([start,end,accounts.map(a=>[a.id,a.currency,a.timezoneName]).sort((a,b)=>a[0].localeCompare(b[0]))]);
    const revenuePending=includePancake?Promise.resolve().then(()=>loadRevenue(employeeId,start,end)).catch(()=>null):null;
    const raw=await ((end.slice(0,7)===period.today.slice(0,7)||Date.parse(period.today)-Date.parse(end)<=2*86400000)?reports:historical).read(key,()=>loadRange(accounts,range));
    const matchers=settings.map(s=>({id:s.employeeId,match:s.campaignAliases.split(',').map(x=>tokenMatcher(x.trim()))}));
    const test=tokenMatcher(current.testKey);
    const selected=[];
    for(const row of raw.rows){
      const name=normalizeName(row.name),matched=matchers.filter(s=>s.match.some(fn=>fn(name)));
      if(!matched.some(s=>s.id===employeeId))continue;
      if(matched.length!==1)throw fail('Có camp khớp nhiều nhân viên. Kiểm tra lại tên nhận diện.',409,'ADS_AMBIGUOUS');
      selected.push({...row,kind:test(name)?'test':'scale'});
    }
    // Inventory and insight scope must be exact. Metadata is optional: a failure
    // must not erase authoritative spend and actions.
    const attributed=includePancake?revenuePending.then(data=>resolveCampaignRevenue(selected,data,lookupAds)).catch(()=>({rows:selected,pancakeRevenue:{status:'unavailable'}})):null;
    const neededIds=new Set(selected.map(r=>r.accountId));
    const needed=accounts.filter(a=>neededIds.has(a.id));
    const metadataSignal=AbortSignal.timeout(18000);
    const byAccount=new Map();let metadataIncomplete=false;
    await mapLimit(needed,3,async account=>{
      try{if(metadataSignal.aborted)throw new Error("timeout");byAccount.set(account.id,await getMetadata(account,metadataSignal));}
      catch{metadataIncomplete=true;}
    });
    const revenue=attributed?await attributed:{rows:selected};
    const rows=revenue.rows.map(r=>{const m=byAccount.get(r.accountId)?.get(r.id);if(!m)metadataIncomplete=true;return {...r,status:m?.status??null,configuredStatus:m?.configuredStatus??null,budget:m?.budget??null};});
    revenue.rows=rows;
    return {start,end,feePercent:current.feePercent,updatedAt:raw.updatedAt,metadataIncomplete,...settingsState,accounts:accounts.map(({id,name,currency})=>({id,name,currency})),...revenue};
  }
  details.invalidateMetadata=accountId=>metadata.invalidate(accountId);
  return details;
}
module.exports={createCampaignDetails,metric,actionValue,nativeResults,budgetFor};
