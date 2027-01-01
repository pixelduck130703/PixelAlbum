'use strict';
// Read-only diagnostic. Never prints keys, order records or full IDs.
const path=require('node:path');
require('dotenv').config({path:path.join(__dirname,'../.env'),quiet:true});
const {getEmployees,getWarehouses,requestPancakeAnalytics,validateRankingRange}=require('../services/pancakeSales');
const {reconcileCampaignRevenue,diagnostic}=require('../services/valleyCampaignRevenue');
const fold=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/gi,'d').trim().toUpperCase();
const groups=[['Ads.ad_campaign_id'],['Ads.ad_campaign_id','Order.ad_id'],['Order.ad_id'],['Ads.ad_id']];
function shape(rows,d){
  return rows.reduce((m,r)=>{const v=r?.[d];const kind=!r||!Object.hasOwn(r,d)?'missing':v==null?'null':typeof v==='string'?(v?'string':'empty'):typeof v==='number'?'number':typeof v==='object'?'object':typeof v;m[kind]=(m[kind]||0)+1;return m;},{});
}
async function main(){
  const now=new Date(),today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Bangkok'}).format(now);
  const name=process.argv[2],start=process.argv[3]||today,end=process.argv[4]||start;
  if(!name)throw Object.assign(Error('usage'),{code:'USAGE'});
  validateRankingRange(start,end,now);
  const [employees,warehouses]=await Promise.all([getEmployees(),getWarehouses()]);
  const matches=employees.filter(x=>fold(x.name).includes(fold(name))||x.id===name||x.id.endsWith(name));
  const w=warehouses.filter(x=>fold(x.name)==='VALLEY');
  if(matches.length!==1||w.length!==1)throw Object.assign(Error('scope'),{code:'AMBIGUOUS_SCOPE'});
  const scope={employeeId:matches[0].id,warehouseId:w[0].id,start,end};
  const params=[['since',new Date(start+'T00:00:00+07:00').toISOString()],['until',new Date(Math.min(now.getTime(),Date.parse(end+'T23:59:59+07:00'))).toISOString()],
    ['split_by[]','Time.day'],['split_by[]','User.id'],['split_by[]','Order.warehouse_id'],['filter[User.id][]',scope.employeeId],['filter[Order.warehouse_id][]',scope.warehouseId],
    ['select_fields[]','price'],['select_fields[]','order_count'],['user_type','marketer'],['success_status','1'],['success_record','inserted_at']];
  console.log('VALLEY |',start,'—',end);
  const control=await requestPancakeAnalytics('analytics/sale',params);
  const total=reconcileCampaignRevenue([],control,scope);
  console.log('CONTROL:',JSON.stringify({rows:control.length,orders:total.totalOrders,priceThb:total.totalPrice/100}));
  for(const dims of groups){
    let rows;
    try{
      rows=await requestPancakeAnalytics('analytics/sale',[...params,...dims.map(d=>['split_by[]',d])],false,12000,true);
      const result=reconcileCampaignRevenue(rows,control,scope,dims);
      const withId=result.buckets.filter(b=>b.campaignId||b.adId);
      console.log(dims.join('+'),JSON.stringify({rows:rows.length,withIdOrders:withId.reduce((n,b)=>n+b.orders,0),withIdRevenueThb:withId.reduce((n,b)=>n+b.price,0)/100,partial:result.partial,types:Object.fromEntries(dims.map(d=>[d,shape(rows,d)]))}));
    }catch(error){
      console.log(dims.join('+'),diagnostic(error),rows?JSON.stringify({rows:rows.length,types:Object.fromEntries(dims.map(d=>[d,shape(rows,d)]))}):'');
    }
  }
  console.log('PASS: chỉ đọc số tổng hợp; không hiển thị API key, dữ liệu khách hàng hoặc ID quảng cáo.');
}
main().catch(e=>{console.error('FAIL:',e?.code==='USAGE'?'Cách dùng: node server/scripts/diagnose-valley-cpds-v19-91-12.js "HÙNG BLACK VL" 2027-01-01':e?.code==='AMBIGUOUS_SCOPE'?'Không tìm được duy nhất nhân viên/kho; dùng tên hoặc ID chính xác.':diagnostic(e));process.exitCode=1;});
