'use strict';
// Local-browser credentials are request-scoped; nothing is written to database or disk.
const crypto=require('node:crypto');
const {AdsReportError,graphConfig,createGraphReader,createValleyAdReportService,inventory,resolveAccounts,sameBangkokDay,periodFor}=require('./valleyAdReport');
const TOKEN_HEADER='x-pixelalbum-facebook-token';
const ACCOUNT_HEADER='x-pixelalbum-facebook-accounts';
function normalizeToken(value){
  if(typeof value!=='string'||!/^\S{8,4096}$/.test(value.trim())||/[^\x21-\x7e]/.test(value.trim()))throw new AdsReportError('Nhập token Facebook hợp lệ trong Thiết lập Facebook Ads.',400,'ADS_TOKEN_FORMAT');
  return value.trim();
}
function normalizeSelection(value){
  if(value==='all')return 'all';
  if(!Array.isArray(value)||!value.length||value.length>100||value.some(id=>typeof id!=='string'||!/^\d{1,30}$/.test(id)))throw new AdsReportError('Chọn ít nhất một tài khoản quảng cáo hợp lệ.',400,'ADS_ACCOUNT_SCOPE');
  return [...new Set(value)].sort();
}
function credentials(req,{selectionRequired=true}={}){
  const raw=req.headers?.[TOKEN_HEADER];
  if(!raw)throw new AdsReportError('Chưa nhập token Facebook Ads trên thiết bị này.',400,'ADS_NOT_CONFIGURED');
  const token=normalizeToken(raw);
  const config=graphConfig({...process.env,FACEBOOK_ACCESS_TOKEN:token});
  const selectionRaw=req.headers?.[ACCOUNT_HEADER];
  const selection=selectionRequired?normalizeSelection(selectionRaw==='all'?'all':typeof selectionRaw==='string'?selectionRaw.split(','):null):null;
  return {config,selection};
}
async function checkConnection(req,{verifySelection=false,reader=createGraphReader,now=()=>new Date()}={}){
  const {config,selection}=credentials(req,{selectionRequired:verifySelection});
  const pages=reader({config:()=>config});
  const accounts=inventory(await pages('me/adaccounts',{fields:'account_id,name,currency,timezone_name,account_status',limit:100},{maxRows:500,maxPages:20,signal:AbortSignal.timeout(25000)}));
  if(!accounts.length)throw new AdsReportError('Token không có tài khoản quảng cáo được cấp quyền.',400,'ADS_NO_ACCOUNTS');
  if(verifySelection){
    const chosen=resolveAccounts(accounts,selection);
    const date=now(),month=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit'}).format(date);
    if(chosen.some(a=>!['VND','THB'].includes(a.currency)||!sameBangkokDay(a,periodFor(month,date))))throw new AdsReportError('Chỉ chọn tài khoản VND/THB, múi giờ GMT+7.',400,'ADS_ACCOUNT_SCOPE');
  }
  return accounts;
}
// Cache per exact token, graph API version and selected account scope; never give
// one device/report a snapshot fetched using a different credential.
function createCredentialReportPool({make=options=>createValleyAdReportService(options),now=Date.now,maxEntries=4,ttlMs=30*60000}={}){
  const entries=new Map();
  return {
    invalidateCampaignMetadata(accountId){for(const entry of entries.values())entry.instance.invalidateCampaignMetadata?.(accountId);},
    get(req,{create=true}={}){
      const {config,selection}=credentials(req);
      const key=crypto.createHash('sha256').update(JSON.stringify([config,selection])).digest('hex');
      const clock=now();
      for(const [k,e] of entries)if(clock-e.lastUsed>ttlMs&&!e.active)entries.delete(k);
      let entry=entries.get(key);
      if(!entry){
        if(!create)return null;
        if(entries.size>=maxEntries){
          const evict=[...entries].find(([,v])=>!v.active);
          if(!evict)throw new AdsReportError('Đang tải nhiều kết nối Facebook. Vui lòng thử lại sau.',503,'ADS_BUSY');
          entries.delete(evict[0]);
        }
        const instance=make({pages:createGraphReader({config:()=>config}),getSelection:()=>selection});
        entry={active:0,lastUsed:clock,instance};
      }
      entry.lastUsed=clock;entries.delete(key);entries.set(key,entry);
      // Capture only this request; never reuse another browser's backup.
      const settingsProvider=()=>require('./valleySettingsSnapshot').readReportSettings(req);
      return {
        async report(employeeId,month){entry.active++;try{return await entry.instance.report(employeeId,month,{settingsProvider});}finally{entry.active--;entry.lastUsed=now();}},
        async campaignDetails(employeeId,month,start,end,options){entry.active++;try{return await entry.instance.campaignDetails(employeeId,month,start,end,{...options,settingsProvider});}finally{entry.active--;entry.lastUsed=now();}},
        async prefetch(...args){entry.active++;try{return await entry.instance.prefetch(...args);}finally{entry.active--;entry.lastUsed=now();}},
        cachedReport:(employeeId,month)=>entry.instance.cachedReport(employeeId,month,{settingsProvider}),
        progress:(...args)=>entry.instance.progress(...args),
      };
    }
  };
}
const credentialReports=createCredentialReportPool();
module.exports={TOKEN_HEADER,ACCOUNT_HEADER,normalizeToken,normalizeSelection,credentials,checkConnection,createCredentialReportPool,credentialReports};
