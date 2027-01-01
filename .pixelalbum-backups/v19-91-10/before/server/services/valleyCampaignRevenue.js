'use strict';
// Official Pancake analytics/sale dimension Ads.ad_campaign_id. No customer
// records or conversion estimates. Compare grouped with ungrouped daily totals
// in the exact same scope as the MKT VALLEY report.
const {createDbReadCache}=require('./dbReadCache');
const {getWarehouses,requestPancakeAnalytics,validateRankingRange}=require('./pancakeSales');
const DIM='Ads.ad_campaign_id';
const idPattern=/^\d{1,30}$/;
function groupId(value,keys){
  if(value==null||value==='')return '';
  if(typeof value==='object'&&!Array.isArray(value)){
    for(const key of keys)if(value[key]!=null)return groupId(value[key],[]);
    return '';
  }
  if(typeof value==='string')return value;
  return Number.isSafeInteger(value)&&value>=0?String(value):'';
}
const fail=()=>new Error('Pancake chưa trả được doanh số theo ID chiến dịch hợp lệ.');
function normalizeRows(rows,{employeeId,warehouseId,start,end,grouped}){
  if(!Array.isArray(rows)||rows.length>60000)throw fail();
  const seen=new Set(),daily=new Map(),campaigns=new Map();
  for(const r of rows){
    const day=r?.['Time.day'];
    if(typeof day!=='string'||day<start||day>end||!/^\d{4}-\d{2}-\d{2}$/.test(day)||
      groupId(r['User.id'],['id','user_id'])!==employeeId||groupId(r['Order.warehouse_id'],['id','warehouse_id'])!==warehouseId)throw fail();
    const price=r.success?.price,orders=r.success?.order_count;
    if(typeof price!=='number'||!Number.isFinite(price)||price<0||price>1e14||!Number.isSafeInteger(orders)||orders<0)throw fail();
    let id='';
    if(grouped){
      if(!Object.hasOwn(r,DIM))throw fail();
      const raw=r[DIM];
      id=groupId(raw,['id','ad_campaign_id','campaign_id']);
      if(id&&!idPattern.test(id))throw fail();
      if(!id&&raw!=null&&raw!=='')throw fail();
    }
    const key=day+':'+id;
    if(seen.has(key))throw fail();
    seen.add(key);
    const d=daily.get(day)||{price:0,orders:0};
    d.price+=price;d.orders+=orders;daily.set(day,d);
    if(grouped&&id){
      const c=campaigns.get(id)||{price:0,orders:0};
      c.price+=price;c.orders+=orders;campaigns.set(id,c);
    }
  }
  return {daily,campaigns};
}
function reconcileCampaignRevenue(groupRows,controlRows,scope){
  const grouped=normalizeRows(groupRows,{...scope,grouped:true}),control=normalizeRows(controlRows,{...scope,grouped:false});
  let totalPrice=0,totalOrders=0,partial=false;
  for(const [day,d] of grouped.daily){
    const c=control.daily.get(day)||{price:0,orders:0};
    // An overcount, duplicate or wrong scope cannot be safely attributed.
    if(d.price>c.price+.01||d.orders>c.orders)throw fail();
  }
  for(const [day,c] of control.daily){
    const d=grouped.daily.get(day)||{price:0,orders:0};
    if(Math.abs(d.price-c.price)>.01||d.orders!==c.orders)partial=true;
    totalPrice+=c.price;totalOrders+=c.orders;
  }
  if(!Number.isFinite(totalPrice)||totalPrice>1e14||!Number.isSafeInteger(totalOrders))throw fail();
  return {campaigns:grouped.campaigns,totalPrice,totalOrders,partial};
}
function createCampaignRevenueService({request=requestPancakeAnalytics,warehouses=getWarehouses,now=()=>new Date(),cacheNow=Date.now}={}){
  const cache=createDbReadCache({ttlMs:120000,errorTtlMs:15000,maxEntries:24,now:cacheNow});
  let active=0;
  return async function getRevenue(employeeId,start,end){
    const clock=now();
    validateRankingRange(start,end,clock);
    if(!/^[A-Za-z0-9_-]{1,128}$/.test(employeeId)||(Date.parse(end)-Date.parse(start))/86400000>=93)throw fail();
    const matches=(await warehouses()).filter(w=>String(w.name||'').trim().toUpperCase()==='VALLEY');
    if(matches.length!==1||!matches[0].id)throw fail();
    const warehouseId=matches[0].id,scope={employeeId,warehouseId,start,end};
    return cache.read(JSON.stringify([employeeId,warehouseId,start,end]),async()=>{
      if(active>=3)throw fail();
      active++;
      try{
        const params=[
          ['since',new Date(start+'T00:00:00+07:00').toISOString()],
          ['until',new Date(Math.min(clock.getTime(),Date.parse(end+'T23:59:59+07:00'))).toISOString()],
          ['split_by[]','Time.day'],['split_by[]','User.id'],['split_by[]','Order.warehouse_id'],
          ['filter[User.id][]',employeeId],['filter[Order.warehouse_id][]',warehouseId],
          ['select_fields[]','price'],['select_fields[]','order_count'],
          ['user_type','marketer'],['success_status','1'],['success_record','inserted_at']
        ];
        const [groupRows,controlRows]=await Promise.all([
          request('analytics/sale',[...params,['split_by[]',DIM]]),request('analytics/sale',params)
        ]);
        return reconcileCampaignRevenue(groupRows,controlRows,scope);
      }finally{active--;}
    });
  };
}
function attachCampaignRevenue(rows,data){
  if(!data)return {rows,pancakeRevenue:{status:'unavailable'}};
  const seen=new Set();let matchedPrice=0,matchedOrders=0,matchedCampaigns=0;
  // Campaign IDs are global; reject ambiguity rather than double count.
  for(const r of rows){if(seen.has(r.id))return {rows,pancakeRevenue:{status:'unavailable'}};seen.add(r.id);}
  const next=rows.map(r=>{
    const match=data.campaigns.get(r.id);
    if(match){matchedPrice+=match.price;matchedOrders+=match.orders;matchedCampaigns++;}
    // A missing ID is not an invented sale. If reconciliation is incomplete,
    // it remains unknown, otherwise zero revenue with that campaign ID.
    return {...r,pancakeRevenueThb:match?match.price/100:data.partial?null:0};
  });
  return {rows:next,pancakeRevenue:{status:data.partial?'partial':'ready',matchedCampaigns,matchedOrders,
    unmatchedOrders:Math.max(0,data.totalOrders-matchedOrders),
    unmatchedRevenueThb:Math.max(0,data.totalPrice-matchedPrice)/100}};
}
const getRevenue=createCampaignRevenueService();
module.exports={createCampaignRevenueService,reconcileCampaignRevenue,attachCampaignRevenue,getRevenue};
