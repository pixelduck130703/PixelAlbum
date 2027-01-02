'use strict';
// Read-only Meta Marketing API, token kept solely in Authorization header.
const {createDbReadCache}=require('./dbReadCache');
const {createCampaignDetails,actionValue}=require('./valleyCampaignDetails');
class AdsReportError extends Error {
  constructor(message,status=503,code='ADS_REPORT_UNAVAILABLE'){super(message);this.status=status;this.code=code;}
}
const datePattern=/^20\d{2}-(0[1-9]|1[0-2])$/;
function periodFor(month,now=new Date()){
  if(typeof month!=='string'||!datePattern.test(month))throw new AdsReportError('Tháng không hợp lệ.',400);
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
  const [y,m]=month.split('-').map(Number);
  const start=month+'-01',last=month+'-'+String(new Date(Date.UTC(y,m,0)).getUTCDate()).padStart(2,'0');
  return {start,end:last<today?last:today,today};
}
function graphConfig(env=process.env){
  const token=String(env.FACEBOOK_ACCESS_TOKEN||'').trim();
  if(!token||/[\r\n]/.test(token))throw new AdsReportError('Backend chưa cấu hình FACEBOOK_ACCESS_TOKEN.',503,'ADS_NOT_CONFIGURED');
  const version=String(env.FACEBOOK_GRAPH_VERSION||'v25.0').trim();
  if(!/^v\d{2,3}\.0$/.test(version))throw new AdsReportError('Phiên bản Facebook API không hợp lệ.',503,'ADS_NOT_CONFIGURED');
  return {token,version};
}
function accountSelection(env=process.env){
  const value=String(env.FACEBOOK_AD_ACCOUNT_IDS||'').trim();
  if(value.toLowerCase()==='all')return 'all';
  const ids=[...new Set(value.split(',').map(s=>s.trim().replace(/^act_/,'')).filter(Boolean))];
  if(!ids.length||ids.length>100||ids.some(s=>!/^\d{1,30}$/.test(s)))throw new AdsReportError('Chưa thiết lập danh sách tài khoản Facebook Ads của VALLEY.',503,'ADS_NOT_CONFIGURED');
  return ids;
}
function graphFailure(code){
  if(code===100)return new AdsReportError('Facebook không hỗ trợ trường dữ liệu hoặc tham số này.',503,'ADS_INVALID_PARAMETER');
  if(code===190||code===102)return new AdsReportError('Token Facebook hết hạn hoặc không hợp lệ. Cập nhật token trong Thiết lập Facebook Ads.',503,'ADS_TOKEN');
  if([4,17,32,613,80004].includes(code))return new AdsReportError('Facebook đang giới hạn lượt truy vấn. Vui lòng thử lại sau.',503,'ADS_RATE_LIMIT');
  if([10,200,294].includes(code))return new AdsReportError('Token thiếu quyền đọc quảng cáo hoặc quyền tài khoản được chọn.',503,'ADS_PERMISSION');
  return new AdsReportError('Facebook chưa trả báo cáo đầy đủ. Vui lòng thử lại.');
}
function createGraphReader({fetchImpl=global.fetch,config=graphConfig}={}){
  return async function pages(path,params,{signal,maxPages=100,maxRows=100000,singleAd=false}={}){
    const {token,version}=config();
    if(singleAd&&(!/^\d{1,30}$/.test(path)||params.fields!=='id,campaign_id,account_id'))throw new AdsReportError('ID quảng cáo không hợp lệ.');
    const rows=[],seen=new Set();
    let after;
    for(let i=0;i<maxPages;i++){
      const url=new URL('https://graph.facebook.com/'+version+'/'+path);
      for(const [k,v] of Object.entries(params))url.searchParams.set(k,String(v));
      if(after)url.searchParams.set('after',after);
      let response,json;
      try{
        const timeout=AbortSignal.timeout(18000);
        response=await fetchImpl(url,{headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'error',signal:signal?AbortSignal.any([signal,timeout]):timeout});
        json=await response.json();
      }catch{throw new AdsReportError('Không kết nối được Facebook Ads. Vui lòng thử lại.');}
      if(!response.ok||json?.error)throw graphFailure(Number(json?.error?.code));
      if(singleAd){
        if(json?.id!==path||typeof json.campaign_id!=='string'||!/^\d{1,30}$/.test(json.campaign_id)||typeof json.account_id!=='string'||!/^\d{1,30}$/.test(json.account_id))throw new AdsReportError('Facebook trả ID quảng cáo không hợp lệ.');
        return [json];
      }
      if(!Array.isArray(json?.data))throw new AdsReportError('Facebook trả dữ liệu không hợp lệ.');
      rows.push(...json.data);
      if(rows.length>maxRows)throw new AdsReportError('Báo cáo Facebook quá lớn; giới hạn tài khoản quảng cáo.');
      if(!json.paging?.next)return rows;
      // Never follow a provider-supplied URL (may contain token or another host).
      after=json.paging?.cursors?.after;
      if(typeof after!=='string'||!after||after.length>4096||seen.has(after))throw new AdsReportError('Không đọc được toàn bộ các trang báo cáo Facebook.');
      seen.add(after);
    }
    throw new AdsReportError('Báo cáo Facebook vượt giới hạn phân trang.');
  };
}
function inventory(rows){
  const accounts=new Map();
  for(const row of rows){
    const id=String(row?.account_id||row?.id||'').replace(/^act_/,'');
    if(!/^\d{1,30}$/.test(id)||typeof row.currency!=='string'||accounts.has(id))throw new AdsReportError('Danh sách tài khoản Facebook không hợp lệ.');
    accounts.set(id,{id,name:typeof row.name==='string'?row.name:'',currency:row.currency,timezoneName:row.timezone_name||'',accountStatus:row.account_status??null});
  }
  return [...accounts.values()];
}
function resolveAccounts(accounts,selection){
  const chosen=selection==='all'?accounts:selection.map(id=>accounts.find(a=>a.id===id));
  if(!chosen.length||chosen.length>100||chosen.some(a=>!a))throw new AdsReportError('Không tìm thấy đầy đủ tài khoản Ads được cấu hình. Kiểm tra danh sách ID và quyền token.');
  return chosen;
}
function sameBangkokDay(account,period){
  try{
    const fmt=new Intl.DateTimeFormat('en-US',{timeZone:account.timezoneName,timeZoneName:'longOffset'});
    for(let t=Date.parse(period.start+'T00:00:00Z'),end=Date.parse(period.end+'T00:00:00Z');t<=end;t+=86400000){
      // Check both boundaries; reject timezones using different day boundaries.
      for(const h of [0,23])if(fmt.formatToParts(new Date(t+h*3600000)).find(p=>p.type==='timeZoneName')?.value!=='GMT+07:00')return false;
    }
    return Boolean(account.timezoneName);
  }catch{return false;}
}
function cents(value){
  const str=typeof value==='number'?String(value):value;
  if(typeof str!=='string'||!/^\d{1,13}(\.\d{1,2})?$/.test(str))throw new AdsReportError('Facebook trả số chi phí không hợp lệ.');
  const [whole,fraction='']=str.split('.');
  const amount=Number(whole)*100+Number(fraction.padEnd(2,'0'));
  if(!Number.isSafeInteger(amount))throw new AdsReportError('Chi phí Facebook vượt giới hạn an toàn.');
  return amount;
}
function normalizeInsights(rows,account,period,{actionsRequested=true}={}){
  const seen=new Set();
  return rows.map(row=>{
    if(typeof row.campaign_id!=='string'||!/^\d{1,30}$/.test(row.campaign_id)||typeof row.campaign_name!=='string'||
      row.date_start!==row.date_stop||!/^\d{4}-\d{2}-\d{2}$/.test(row.date_start)||row.date_start<period.start||row.date_start>period.end||
      String(row.account_id)!==account.id||row.account_currency!==account.currency)throw new AdsReportError('Facebook trả báo cáo sai ngày, tài khoản hoặc tiền tệ.');
    const key=row.campaign_id+':'+row.date_start;
    if(seen.has(key))throw new AdsReportError('Facebook trả dòng chi phí trùng nhau.');
    seen.add(key);
    // With actions explicitly requested, an omitted sparse action list reports no events.
    // A malformed list or spend-only fallback is unknown, not zero.
    const actions=actionsRequested?(row.actions===undefined?[]:row.actions):null;
    const messages=actionValue(actions,['onsite_conversion.messaging_conversation_started_7d','messaging_conversation_started_7d']);
    const comments=actionValue(actions,['comment']);
    const data=messages===null||comments===null||messages+comments>Number.MAX_SAFE_INTEGER?null:messages+comments;
    return {date:row.date_start,campaignKey:account.id+':'+row.campaign_id,name:row.campaign_name,currency:account.currency,amount:cents(row.spend),data};
  });
}
function normalizeName(value){return value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[đĐ]/g,'D').toUpperCase();}
function tokenMatcher(key){
  // Underscore/hyphen in an alias are literal; they may also separate ordinary keys.
  const escaped=key.replace(/[.*+?^$${}()|[\]\\]/g,'\\$&');
  const pattern=new RegExp('(?:^|[^A-Z0-9])'+escaped+'(?=$|[^A-Z0-9])');
  return name=>pattern.test(name);
}
function aggregateReport(rows,settings,employeeId,period){
  const current=settings.find(s=>s.employeeId===employeeId);
  if(!current)return {configured:false};
  const matchers=settings.map(s=>({id:s.employeeId,match:s.campaignAliases.split(',').map(x=>tokenMatcher(x.trim()))}));
  const test=tokenMatcher(current.testKey);
  const daily=new Map();
  let ambiguous=0;const campaigns=new Set();
  for(let t=Date.parse(period.start+'T00:00:00Z'),end=Date.parse(period.end+'T00:00:00Z');t<=end;t+=86400000)daily.set(new Date(t).toISOString().slice(0,10),{testVnd:0,testThb:0,scaleVnd:0,scaleThb:0,data:0});
  for(const row of rows){
    if(!row.amount&&row.data===0)continue;
    const name=normalizeName(row.name);
    const matched=matchers.filter(s=>s.match.some(fn=>fn(name)));
    if(!matched.some(s=>s.id===employeeId))continue;
    if(matched.length!==1){ambiguous++;continue;}
    if(row.amount||row.data>0)campaigns.add(row.campaignKey);
    const key=(test(name)?'test':'scale')+(row.currency==='VND'?'Vnd':'Thb');
    const d=daily.get(row.date);
    d[key]+=row.amount;
    d.data=d.data===null||row.data==null||d.data+row.data>Number.MAX_SAFE_INTEGER?null:d.data+row.data;
    if(!Number.isSafeInteger(d[key]))throw new AdsReportError('Chi phí Facebook vượt giới hạn an toàn.');
  }
  // Do not present misleading totals if two employees share an alias or a
  // campaign has keys for several people. Preserve Pancake independently.
  if(ambiguous)throw new AdsReportError('Có camp khớp nhiều nhân viên. Kiểm tra lại tên nhận diện trước khi tính chi phí.',409,'ADS_AMBIGUOUS');
  return {configured:true,feePercent:current.feePercent,matchedCampaigns:campaigns.size,days:[...daily].map(([date,d])=>({date,...Object.fromEntries(Object.entries(d).map(([k,v])=>[k,k==='data'?v:v/100]))}))};
}
async function mapLimit(items,limit,work){
  const result=new Array(items.length);let cursor=0;
  const workers=Array.from({length:Math.min(limit,items.length)},async()=>{while(cursor<items.length){const i=cursor++;result[i]=await work(items[i]);}});
  await Promise.all(workers);return result;
}
function createValleyAdReportService({pages=createGraphReader(),getSelection=accountSelection,getSettings=()=>require('./valleyAdSettings').store.listConfigured(),now=()=>new Date(),cacheNow=Date.now,loadRevenue}={}){
  const accountsCache=createDbReadCache({ttlMs:15*60*1000,errorTtlMs:60000,maxEntries:2,now:cacheNow});
  // Keep an authoritative monthly snapshot in memory. On a warm current month,
  // replace only today's rows; periodically replace yesterday too for corrections.
  const snapshots=new Map();
  const LIVE_TTL=120000, RECENT_TTL=15*60000, CURRENT_FULL_TTL=60*60000, OLD_TTL=6*60*60000;
  const selectionKey=(period,selected)=>JSON.stringify([selected,period.start]);
  const listAccounts=()=>accountsCache.read('inventory',async()=>inventory(await pages('me/adaccounts',{fields:'account_id,name,currency,timezone_name,account_status',limit:100},{maxRows:500,maxPages:20,signal:AbortSignal.timeout(25000)})));
  const shift=(day,n)=>new Date(Date.parse(day+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
  const latest=(a,b)=>a>b?a:b;
  function trim(){
    for(const [key,entry] of snapshots){if(snapshots.size<=6)break;if(!entry.pending)snapshots.delete(key);}
  }
  async function fetchRange(accounts,period,progress){
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),55000);
    progress.total=accounts.length;
    let count=0;
    try{
      const reports=await mapLimit(accounts,3,async account=>{
        if(controller.signal.aborted)throw new AdsReportError('Quá thời gian tải báo cáo Facebook.');
        const path='act_'+account.id+'/insights';
        const fields='account_id,account_currency,campaign_id,campaign_name,date_start,date_stop,spend';
        const params={fields:fields+',actions',level:'campaign',time_increment:1,time_range:JSON.stringify({since:period.start,until:period.end}),use_unified_attribution_setting:'true',limit:500};
        const options={signal:controller.signal,maxPages:100,maxRows:50000};
        let raw,actionsRequested=true;
        try{raw=await pages(path,params,options);}
        catch(error){
          if(error?.code!=='ADS_INVALID_PARAMETER')throw error;
          actionsRequested=false;
          // Some accounts may reject action fields; preserve the original spend report.
          const {use_unified_attribution_setting:unused,...spendParams}=params;
          raw=await pages(path,{...spendParams,fields},options);
        }
        const rows=normalizeInsights(raw,account,period,{actionsRequested});
        count+=rows.length;
        if(count>150000)throw new AdsReportError('Báo cáo Facebook quá lớn. Giới hạn tài khoản quảng cáo.');
        progress.completed++;
        return rows;
      });
      return reports.flat();
    }finally{clearTimeout(timeout);controller.abort();}
  }
  function rawReport(period,selected){
    const key=selectionKey(period,selected),clock=cacheNow(),live=period.end===period.today;
    let entry=snapshots.get(key);
    if(!entry){
      if(snapshots.size>=6&&[...snapshots.values()].every(e=>e.pending))return Promise.reject(new AdsReportError('Đang tải nhiều kỳ báo cáo. Vui lòng thử lại sau.'));
      entry={};snapshots.set(key,entry);
    }
    else {snapshots.delete(key);snapshots.set(key,entry);}
    if(entry.pending)return entry.pending;
    const previous=entry.value;
    if(previous&&previous.end===period.end&&clock-previous.loadedAt<(live?LIVE_TTL:OLD_TTL))return Promise.resolve(previous);
    if(entry.error&&clock<entry.errorUntil)return Promise.reject(entry.error);
    const progress={completed:0,total:0,mode:'initial'};
    entry.progress=progress;
    entry.pending=(async()=>{
      const accounts=resolveAccounts(await listAccounts(),selected);
      if(accounts.some(a=>!['VND','THB'].includes(a.currency)||!sameBangkokDay(a,period)))throw new AdsReportError('Có tài khoản quảng cáo khác VND/THB hoặc múi giờ GMT+7. Kiểm tra danh sách tài khoản VALLEY; không cộng sai dữ liệu.',503,'ADS_ACCOUNT_SCOPE');
      const signature=JSON.stringify(accounts.map(a=>[a.id,a.currency,a.timezoneName]).sort((a,b)=>a[0].localeCompare(b[0])));
      const full=!previous||previous.signature!==signature||!live||previous.end>period.end||clock-previous.fullAt>=CURRENT_FULL_TTL;
      const recent=!full&&(previous.end!==period.end||clock-previous.recentAt>=RECENT_TTL);
      const from=full?period.start:recent?latest(period.start,shift(previous.end!==period.end?previous.end:period.end,-1)):period.end;
      progress.mode=full?'full':recent?'recent':'today';
      const rows=await fetchRange(accounts,{...period,start:from},progress);
      // Atomic replacement: no partial result if any account fails. Zero rows
      // replaces previous days too, so corrections downward are not double counted.
      const merged=full?rows:previous.rows.filter(r=>r.date<from).concat(rows);
      if(merged.length>150000)throw new AdsReportError('Báo cáo Facebook quá lớn. Giới hạn tài khoản quảng cáo.');
      const loadedAt=cacheNow();
      return {rows:merged,signature,end:period.end,accountCount:accounts.length,updatedAt:now().toISOString(),
        loadedAt,fullAt:full?loadedAt:previous.fullAt,recentAt:full||recent?loadedAt:previous.recentAt};
    })().then(value=>{
      entry.value=value;delete entry.error;delete entry.errorUntil;return value;
    },error=>{entry.error=error;entry.errorUntil=cacheNow()+60000;throw error;})
      .finally(()=>{delete entry.pending;delete entry.progress;trim();});
    trim();
    return entry.pending;
  }
  function progress(month){
    const period=periodFor(month,now()),entry=snapshots.get(selectionKey(period,getSelection()));
    return entry?.progress?{...entry.progress}:null;
  }
  function resultFor(raw,settings,employeeId,period){
    return {...aggregateReport(raw.rows,settings,employeeId,period),start:period.start,end:period.end,accountCount:raw.accountCount,updatedAt:raw.updatedAt};
  }
  const campaignDetails=createCampaignDetails({pages,listAccounts,getSelection,getSettings,periodFor,resolveAccounts,sameBangkokDay,normalizeName,tokenMatcher,cents,mapLimit,now,cacheNow,AdsReportError,loadRevenue});
  return {listAccounts,progress,campaignDetails,invalidateCampaignMetadata:campaignDetails.invalidateMetadata,async prefetch(month){
    const period=periodFor(month,now());
    if(period.start>period.end)return {configured:false,future:true};
    const selected=getSelection();
    let raw=await rawReport(period,selected);
    if(raw.end!==period.end)raw=await rawReport(period,selected);
    if(raw.end!==period.end)throw new AdsReportError('Ngày báo cáo vừa thay đổi. Vui lòng thử lại.');
    return {configured:false,warmed:true,accountCount:raw.accountCount,updatedAt:raw.updatedAt};
  },async cachedReport(employeeId,month,{settingsProvider}={}){
    const period=periodFor(month,now());
    if(period.start>period.end)return {configured:false,future:true};
    const raw=snapshots.get(selectionKey(period,getSelection()))?.value;
    if(!raw||raw.end!==period.end||cacheNow()-raw.loadedAt>OLD_TTL)return {configured:false,cached:false};
    const {settings,...settingsState}=settingsProvider?await settingsProvider():{settings:await getSettings()};
    if(!settings.some(s=>s.employeeId===employeeId))return {configured:false,...settingsState};
    return {...resultFor(raw,settings,employeeId,period),...settingsState,cached:true};
  },async report(employeeId,month,{settingsProvider}={}){
    const period=periodFor(month,now());
    if(period.start>period.end)return {configured:false,future:true};
    const {settings,...settingsState}=settingsProvider?await settingsProvider():{settings:await getSettings()};
    if(!settings.some(s=>s.employeeId===employeeId))return {configured:false,...settingsState};
    const selected=getSelection();
    let raw=await rawReport(period,selected);
    if(raw.end!==period.end)raw=await rawReport(period,selected);
    if(raw.end!==period.end)throw new AdsReportError('Ngày báo cáo vừa thay đổi. Vui lòng thử lại.');
    return {...resultFor(raw,settings,employeeId,period),...settingsState};
  }};
}
const service=createValleyAdReportService();
module.exports={AdsReportError,normalizeName,tokenMatcher,periodFor,graphConfig,accountSelection,createGraphReader,inventory,resolveAccounts,sameBangkokDay,normalizeInsights,aggregateReport,createValleyAdReportService,service};
