export const CAMPAIGN_COLUMNS=[
  ['name','Chiến dịch'],['status','Phân phối'],['cost','TCT + P'],['budget','Ngân sách'],
  ['base','Chi tiêu'],['data','DATA - H'],['priceData','GIÁ DATA - H'],['cpds','CP/DS - H'],
  ['purchases','Lượt mua'],['cpc','CPC'],['ctr','CTR'],['cpm','CPM']
];
const idPattern=/^\d{1,30}$/;
const finite=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0;
const nullable=n=>n===null||finite(n);
const normalizeString=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/gi,'d').toUpperCase().trim();
export const campaignSearchText=normalizeString;
export function validateCampaignReport(report,employeeId,month,start,end){
  if(report?.success!==true||report.employeeId!==employeeId||report.month!==month||report.start!==start||report.end!==end||
    !finite(report.feePercent)||report.feePercent>100||!Array.isArray(report.accounts)||report.accounts.length>100||
    !Array.isArray(report.rows)||report.rows.length>60000||!Number.isFinite(Date.parse(report.updatedAt)))throw new Error('Báo cáo Campaign không đúng kỳ hoặc không hợp lệ.');
  const accounts=new Map();for(const a of report.accounts){
    if(typeof a?.id!=='string'||!idPattern.test(a.id)||accounts.has(a.id)||typeof a.name!=='string'||!['VND','THB'].includes(a.currency))throw new Error('Danh sách tài khoản không hợp lệ.');
    accounts.set(a.id,a);
  }
  const seen=new Set();
  for(const r of report.rows){
    const key=r?.accountId+':'+r?.id;
    if(typeof r?.id!=='string'||!idPattern.test(r.id)||seen.has(key)||!accounts.has(r.accountId)||accounts.get(r.accountId).currency!==r.currency||typeof r.name!=='string'||!finite(r.spend)||
      !['scale','test'].includes(r.kind)||!['clicks','impressions','messages','comments','purchases'].every(k=>nullable(r[k]))||
      (r.status!==null&&typeof r.status!=='string')||(r.budget!==null&&(!['daily','lifetime'].includes(r.budget?.type)||!finite(r.budget.amount)))||
      !Array.isArray(r.results)||r.results.length>20||!r.results.every(v=>typeof v?.indicator==='string'&&nullable(v.value)))throw new Error('Dòng Campaign không hợp lệ.');
    seen.add(key);
  }
  return report;
}
export function distribution(status){
  if(status==='ACTIVE')return {key:'active',label:'Đang hoạt động'};
  if(['PAUSED','CAMPAIGN_PAUSED','ADSET_PAUSED','ARCHIVED','DELETED'].includes(status))return {key:'off',label:status==='ARCHIVED'?'Đã lưu trữ':status==='DELETED'?'Đã xóa':'Đã tắt'};
  return {key:'other',label:({IN_PROCESS:'Đang xử lý',PENDING_REVIEW:'Đang xét duyệt',DISAPPROVED:'Không được duyệt',WITH_ISSUES:'Có vấn đề',PENDING_BILLING_INFO:'Chờ thanh toán'})[status]||status||'—'};
}
const ratio=(n,d)=>finite(n)&&finite(d)&&d>0?n/d:null;
const plus=(a,b)=>finite(a)&&finite(b)?a+b:null;
export function campaignMetrics(rows,rate,feePercent){
  return rows.map(r=>{
    const fx=r.currency==='THB'?rate:1, base=r.spend*fx,cost=base*(1+feePercent/100),data=plus(r.messages,r.comments);
    return {...r,base,cost,data,priceData:ratio(cost,data),cpds:null,cpc:ratio(base,r.clicks),ctr:ratio(r.clicks,r.impressions),cpm:ratio(base*1000,r.impressions),
      budgetVnd:r.budget?r.budget.amount*fx:null,result:r.results.length===1?r.results[0].value:null,distribution:distribution(r.status),searchName:normalizeString(r.name)};
  });
}
export function filterCampaigns(rows,{accountIds=null,keywords=[],kind='all',status='all'}={}){
  const ids=accountIds===null?null:new Set(accountIds),terms=keywords.map(normalizeString).filter(Boolean);
  return rows.filter(r=>(!ids||ids.has(r.accountId))&&(kind==='all'||r.kind===kind)&&(status==='all'||r.distribution.key===status)&&terms.every(t=>r.searchName.includes(t)));
}
const sum=(rows,key)=>rows.every(r=>finite(r[key]))?rows.reduce((n,r)=>n+r[key],0):null;
export function campaignTotals(rows){
  const base=sum(rows,'base'),cost=sum(rows,'cost'),data=sum(rows,'data'),clicks=sum(rows,'clicks'),impressions=sum(rows,'impressions');
  const indicator=rows[0]?.results?.length===1?rows[0].results[0].indicator:null;
  const result=indicator&&rows.every(r=>r.results.length===1&&r.results[0].indicator===indicator)?sum(rows,'result'):null;
  return {base,cost,data,priceData:ratio(cost,data),purchases:sum(rows,'purchases'),clicks,impressions,cpc:ratio(base,clicks),ctr:ratio(clicks,impressions),cpm:ratio(base===null?null:base*1000,impressions),result,resultIndicator:indicator,cpds:null,budgetVnd:null};
}
export function sortCampaigns(rows,key='cost',direction='desc'){
  const val=r=>key==='budget'?r.budgetVnd:key==='status'?r.distribution.label:r[key];
  return [...rows].sort((a,b)=>{
    const x=val(a),y=val(b);
    if(x==null||y==null)return x==null?(y==null?0:1):-1;
    return (typeof x==='number'&&typeof y==='number'?x-y:String(x).localeCompare(String(y),'vi',{numeric:true,sensitivity:'base'}))*(direction==='asc'?1:-1);
  });
}

// Render a verified Meta indicator separately from the value; never infer it
// from the campaign name or manufacture a result when Meta did not report one.
const RESULT_LABELS={
  purchase:'Lượt mua',omni_purchase:'Lượt mua','offsite_conversion.fb_pixel_purchase':'Lượt mua trên trang web',
  'onsite_conversion.purchase':'Lượt mua trên Meta','onsite_conversion.messaging_purchase':'Lượt mua trên Meta',
  'onsite_conversion.messaging_detected_purchase_deduped':'Lượt mua trên Meta',
  'onsite_conversion.lead_grouped':'Khách hàng tiềm năng trên Meta','onsite_conversion.lead':'Khách hàng tiềm năng trên Meta',
  leadgen_grouped:'Khách hàng tiềm năng trên Meta',lead:'Khách hàng tiềm năng','offsite_conversion.fb_pixel_lead':'Khách hàng tiềm năng trên web',
  'onsite_conversion.messaging_conversation_started_7d':'Lượt bắt đầu cuộc trò chuyện qua tin nhắn',
  messaging_conversation_started_7d:'Lượt bắt đầu cuộc trò chuyện qua tin nhắn',
  comment:'Bình luận',impressions:'Lượt hiển thị',reach:'Số người tiếp cận',link_click:'Lượt nhấp liên kết',
  post_engagement:'Lượt tương tác bài viết',landing_page_view:'Lượt xem trang đích',video_view:'Lượt xem video',
};
export function campaignResultLabel(indicator){
  const normalized=String(indicator??'').toLowerCase().replace(/^actions:/,'');
  return RESULT_LABELS[normalized]||indicator||'';
}

export function campaignExcelRow(r){
  return {name:r.name,status:r.distribution.label,cost:r.cost,budget:r.budgetVnd,base:r.base,data:r.data,priceData:r.priceData,cpds:null,purchases:r.purchases,cpc:r.cpc,ctr:r.ctr,cpm:r.cpm};
}
export function campaignExcelTotal(t){
  return {name:'TỔNG LỌC',cost:t.cost,base:t.base,data:t.data,priceData:t.priceData,purchases:t.purchases,cpc:t.cpc,ctr:t.ctr,cpm:t.cpm};
}
