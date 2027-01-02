'use strict';
// Mutations use only the caller-supplied Facebook credential. Meta enforces
// ads_management and account access; no persistent credentials or admin JWT.
const {AdsReportError,normalizeName,tokenMatcher}=require('./valleyAdReport');
const {credentials,credentialReports}=require('./valleyAdConnection');
const {validateId,store}=require('./valleyAdSettings');
const {budgetFor}=require('./valleyCampaignDetails');
const ID=/^\d{1,30}$/;
const controllable=s=>s==='ACTIVE'||s==='PAUSED';
const fail=(message,status=400,code='ADS_CONTROL_INVALID')=>new AdsReportError(message,status,code);
function minorUnits(value,currency){
  const re=currency==='VND'?/^\d{1,12}$/:currency==='THB'?/^\d{1,10}(\.\d{1,2})?$/:null;
  if(typeof value!=='string'||!re?.test(value))throw fail('Ngân sách phải là số dương theo đúng đơn vị tiền của tài khoản.');
  const [whole,fraction='']=value.split('.');
  const n=currency==='THB'?BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0')):BigInt(whole);
  if(n<=0n)throw fail('Ngân sách phải lớn hơn 0.');
  return String(n);
}
function graphError(code,http){
  if([190,102].includes(code))return fail('Token Facebook hết hạn hoặc không hợp lệ. Cập nhật trong Thiết lập Facebook Ads.',403,'ADS_TOKEN');
  if([10,200,294,2500].includes(code)||http===403)return fail('Token cần quyền ads_management và quyền quản lý tài khoản quảng cáo này.',403,'ADS_PERMISSION');
  if([4,17,32,613,80004].includes(code)||http===429)return fail('Facebook đang giới hạn thao tác. Vui lòng thử lại sau.',429,'ADS_RATE_LIMIT');
  if(code===100||http===400)return fail('Facebook từ chối thay đổi. Kiểm tra loại ngân sách, mức tối thiểu/tối đa và trạng thái chiến dịch.',400,'ADS_REJECTED');
  return fail('Facebook chưa xác nhận thao tác. Đồng bộ hoặc kiểm tra Ads Manager trước khi thử lại.',502,'ADS_MUTATION_UNKNOWN');
}
const unknown=()=>fail('Chưa xác nhận được thay đổi. Đồng bộ hoặc kiểm tra Ads Manager trước khi thao tác lại.',502,'ADS_MUTATION_UNKNOWN');
function createCampaignControl({fetchImpl=global.fetch,readCredentials=credentials,getSettings=async()=>{const values=await store.listConfigured();if(require('../database/featureDb').databaseIsOffline())throw fail('DB chưa kết nối; đang chỉ xem báo cáo Camp. Đồng bộ lại khi kết nối phục hồi.',503,'ADS_SETTINGS_UNAVAILABLE');return values;},invalidate=id=>credentialReports.invalidateCampaignMetadata(id),now=Date.now}={}){
  const locked=new Set(),attempts=[];
  return async function control(req){
    const b=req.body;
    if(!b||typeof b!=='object'||Array.isArray(b))throw fail('Yêu cầu không hợp lệ.');
    const {employeeId,accountId,campaignId,currency,action}=b;
    validateId(employeeId);
    if(typeof accountId!=='string'||!ID.test(accountId)||typeof campaignId!=='string'||!ID.test(campaignId)||!['VND','THB'].includes(currency)||!['status','budget'].includes(action))throw fail('ID, tiền tệ hoặc thao tác không hợp lệ.');
    const {config,selection}=readCredentials(req);
    if(selection!=='all'&&!selection.includes(accountId))throw fail('Tài khoản không nằm trong thiết lập Facebook Ads.',403,'ADS_ACCOUNT_SCOPE');
    let field,expected,next;
    if(action==='status'){
      if(!controllable(b.expectedStatus)||!controllable(b.nextStatus)||b.expectedStatus===b.nextStatus)throw fail('Trạng thái bật/tắt không hợp lệ.');
      field='status';expected=b.expectedStatus;next=b.nextStatus;
    }else{
      if(!['daily','lifetime'].includes(b.budgetType))throw fail('Chỉ sửa ngân sách hiện có ở cấp chiến dịch.');
      field=b.budgetType+'_budget';expected=minorUnits(b.expectedAmount,currency);next=minorUnits(b.amount,currency);
      if(expected===next)throw fail('Ngân sách chưa thay đổi.');
    }
    if(locked.has(campaignId)||locked.size>=3)throw fail('Đang xử lý thao tác khác. Vui lòng đợi.',409,'ADS_CONTROL_BUSY');
    while(attempts.length&&attempts[0]<=now()-60000)attempts.shift();
    if(attempts.length>=30)throw fail('Quá nhiều thao tác. Vui lòng đợi một phút.',429,'ADS_RATE_LIMIT');
    attempts.push(now());locked.add(campaignId);
    async function graph(path,fields,form){
      const url=new URL('https://graph.facebook.com/'+config.version+'/'+path);
      if(fields)url.searchParams.set('fields',fields);
      let res,j;
      try{
        res=await fetchImpl(url,{method:form?'POST':'GET',headers:{Authorization:'Bearer '+config.token,Accept:'application/json',...(form?{'Content-Type':'application/x-www-form-urlencoded'}:{})},...(form?{body:new URLSearchParams(form)}:{}),redirect:'error',signal:AbortSignal.timeout(12000)});
        j=await res.json();
      }catch{throw unknown();}
      if(!res.ok||j?.error)throw graphError(Number(j?.error?.code),res.status);
      if(form&&j?.success!==true)throw unknown();
      return j;
    }
    const fields='id,name,account_id,status,effective_status,daily_budget,lifetime_budget';
    function checkScope(c,settings){
      if(c?.id!==campaignId||c.account_id!==accountId||typeof c.name!=='string')throw fail('Không xác minh được Camp thuộc tài khoản đã chọn.',403,'ADS_ACCOUNT_SCOPE');
      const name=normalizeName(c.name);
      const matches=settings.filter(s=>s.campaignAliases.split(',').some(x=>tokenMatcher(x.trim())(name)));
      if(matches.length!==1||matches[0].employeeId!==employeeId)throw fail('Camp không khớp duy nhất tên nhận diện nhân viên đã chọn. Không thay đổi.',403,'ADS_CAMPAIGN_SCOPE');
    }
    function metadata(c){return {id:campaignId,accountId,currency,configuredStatus:c.status,status:typeof c.effective_status==='string'?c.effective_status:null,budget:budgetFor(c,currency)};}
    function currentValue(c){
      if(field==='status')return c.status;
      const v=c[field];return /^\d+$/.test(String(v??''))?String(BigInt(v)):null;
    }
    try{
      const account=await graph('act_'+accountId,'account_id,currency,account_status');
      if(account?.account_id!==accountId||account.currency!==currency)throw fail('Không xác minh được tài khoản và đơn vị tiền.',403,'ADS_ACCOUNT_SCOPE');
      const c=await graph(campaignId,fields);
      // Authenticate with Meta and verify account/campaign before reading
      // shared configuration (including for requests with no web session).
      if(c?.id!==campaignId||c.account_id!==accountId||typeof c.name!=='string')throw fail('Không xác minh được Camp thuộc tài khoản đã chọn.',403,'ADS_ACCOUNT_SCOPE');
      const settings=await getSettings();
      checkScope(c,settings);
      if(!controllable(c.status)||['ARCHIVED','DELETED'].includes(c.effective_status))throw fail('Camp không hỗ trợ bật/tắt hoặc sửa ngân sách.',409,'ADS_CONTROL_STATUS');
      if(action==='budget'&&(budgetFor(c,currency)?.type!==b.budgetType||Number(c.daily_budget)>0&&Number(c.lifetime_budget)>0))throw fail('Camp không có ngân sách cấp chiến dịch đúng loại. Hãy chỉnh cấp nhóm quảng cáo trong Ads Manager.',409,'ADS_CONTROL_BUDGET');
      if(currentValue(c)!==expected){
        invalidate(accountId);
        const error=fail('Camp đã thay đổi ở Facebook. Đồng bộ trước khi thao tác lại.',409,'ADS_CONTROL_STALE');
        error.current=metadata(c);throw error;
      }
      try{await graph(campaignId,null,{[field]:next});}
      catch(e){if(e.code!=='ADS_MUTATION_UNKNOWN')throw e;}
      finally{invalidate(accountId);}
      let updated;
      try{
        updated=await graph(campaignId,fields);checkScope(updated,settings);
        if(!controllable(updated.status)||currentValue(updated)!==next||
          (action==='budget'&&budgetFor(updated,currency)?.type!==b.budgetType))throw unknown();
      }catch{throw unknown();}
      finally{invalidate(accountId);}
      return metadata(updated);
    }finally{locked.delete(campaignId);}
  };
}
const controlCampaign=createCampaignControl();
module.exports={createCampaignControl,controlCampaign,minorUnits};
