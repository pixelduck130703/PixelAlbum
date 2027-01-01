'use strict';
// Official Pancake analytics/sale dimension Ads.ad_campaign_id. No customer
// records or conversion estimates. Compare grouped with ungrouped daily totals
// in the exact same scope as the MKT VALLEY report.
const {createDbReadCache}=require('./dbReadCache');
const {getWarehouses,requestPancakeAnalytics,validateRankingRange}=require('./pancakeSales');
const DIM='Ads.ad_campaign_id',AD_DIM='Order.ad_id',ADS_AD_DIM='Ads.ad_id';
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
const fail=(code='INVALID_REPORT')=>Object.assign(new Error('Pancake chưa trả được doanh số theo ID chiến dịch hợp lệ.'),{code});
function diagnostic(error){
  if(['INVALID_REPORT','SCOPE','METRICS','MISSING_DIMENSION','INVALID_ID','DUPLICATE','OVERCOUNT'].includes(error?.code))return error.code;
  const message=String(error?.message||'');
  const http=/^Pancake trả lỗi HTTP (\d{3})\.$/.exec(message);
  if(http)return 'HTTP_'+http[1];
  if(message.startsWith('Pancake từ chối quyền'))return 'PERMISSION';
  if(message.startsWith('Pancake đang giới hạn'))return 'RATE_LIMIT';
  if(message.startsWith('Không thể kết nối Pancake'))return 'CONNECTION';
  return 'UNAVAILABLE';
}
function normalizeRows(rows,{employeeId,warehouseId,start,end,grouped,dimensions=grouped?[DIM]:[]}){
  if(!Array.isArray(rows)||rows.length>60000)throw fail();
  const seen=new Set(),daily=new Map(),campaigns=new Map(),buckets=[];
  for(const r of rows){
    const day=r?.['Time.day'];
    if(typeof day!=='string'||day<start||day>end||!/^\d{4}-\d{2}-\d{2}$/.test(day)||
      groupId(r['User.id'],['id','user_id'])!==employeeId||groupId(r['Order.warehouse_id'],['id','warehouse_id'])!==warehouseId)throw fail('SCOPE');
    // Same semantics as the main sales report: returned-only buckets have no successful revenue.
    if(r.success===null)continue;
    const price=r.success?.price,orders=r.success?.order_count;
    if(typeof price!=='number'||!Number.isFinite(price)||price<0||price>1e14||!Number.isSafeInteger(orders)||orders<0)throw fail('METRICS');
    const ids={};
    for(const dimension of dimensions){
      if(!Object.hasOwn(r,dimension))throw fail('MISSING_DIMENSION');
      const raw=r[dimension];
      const keys=dimension===DIM?['id','ad_campaign_id','campaign_id']:['id','ad_id'];
      let id=groupId(raw,keys);
      if(raw===0||raw==='0')id='';
      if(id&&!idPattern.test(id))throw fail('INVALID_ID');
      if(!id&&raw!=null&&raw!==''&&raw!==0&&raw!=='0')throw fail('INVALID_ID');
      ids[dimension]=id;
    }
    const id=ids[DIM]||'';
    const key=JSON.stringify([day,...dimensions.map(k=>ids[k])]);
    if(seen.has(key))throw fail('DUPLICATE');
    seen.add(key);
    const d=daily.get(day)||{price:0,orders:0};
    d.price+=price;d.orders+=orders;daily.set(day,d);
    if(dimensions.length)buckets.push({campaignId:id,adId:ids[AD_DIM]||ids[ADS_AD_DIM]||'',price,orders});
    if(id){
      const c=campaigns.get(id)||{price:0,orders:0};
      c.price+=price;c.orders+=orders;campaigns.set(id,c);
    }
  }
  return {daily,campaigns,buckets};
}
function reconcileCampaignRevenue(groupRows,controlRows,scope,dimensions=[DIM]){
  const grouped=normalizeRows(groupRows,{...scope,dimensions}),control=normalizeRows(controlRows,{...scope,grouped:false});
  let totalPrice=0,totalOrders=0,partial=false;
  for(const [day,d] of grouped.daily){
    const c=control.daily.get(day)||{price:0,orders:0};
    // An overcount, duplicate or wrong scope cannot be safely attributed.
    if(d.price>c.price+.01||d.orders>c.orders)throw fail('OVERCOUNT');
  }
  for(const [day,c] of control.daily){
    const d=grouped.daily.get(day)||{price:0,orders:0};
    if(Math.abs(d.price-c.price)>.01||d.orders!==c.orders)partial=true;
    totalPrice+=c.price;totalOrders+=c.orders;
  }
  if(!Number.isFinite(totalPrice)||totalPrice>1e14||!Number.isSafeInteger(totalOrders))throw fail();
  return {campaigns:grouped.campaigns,buckets:grouped.buckets,totalPrice,totalOrders,partial};
}
function createCampaignRevenueService({request=requestPancakeAnalytics,warehouses=getWarehouses,now=()=>new Date(),cacheNow=Date.now}={}){
  const cache=createDbReadCache({ttlMs:120000,errorTtlMs:15000,maxEntries:24,now:cacheNow});
  const fallbackCache=createDbReadCache({ttlMs:120000,errorTtlMs:15000,maxEntries:24,now:cacheNow});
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
          request('analytics/sale',[...params,['split_by[]',DIM]],false,20000,true).catch(error=>({error})),request('analytics/sale',params)
        ]);
        let direct;const directAttempts=[];
        try{
          if(groupRows?.error)throw groupRows.error;
          direct=reconcileCampaignRevenue(groupRows,controlRows,scope);
          directAttempts.push({group:DIM,result:direct.campaigns.size?'OK':'NO_ID'});
        }catch(error){
          directAttempts.push({group:DIM,result:diagnostic(error)});
          direct=reconcileCampaignRevenue([],controlRows,scope);
        }
        // Same control query and exact same cut-off time. A joint group is safe
        // to combine within itself; an ad-only report is an alternative, never
        // added to direct totals because the same order could occur in both.
        const loadFallback=()=>fallbackCache.read(JSON.stringify([employeeId,warehouseId,start,end,params[1][1]]),async()=>{
          if(active>=3)throw fail();
          active++;
          try{
            const attempts=[];
            let noIdResult=null;
            // Each response is an independent partition of the same control set.
            // Never add together reports from different grouping dimensions.
            for(const dimensions of [[DIM,AD_DIM],[AD_DIM],[ADS_AD_DIM]]){
              const group=dimensions.join('+');
              try{
                const grouped=await request('analytics/sale',[...params,...dimensions.map(d=>['split_by[]',d])],false,8500,true);
                const candidate=reconcileCampaignRevenue(grouped,controlRows,scope,dimensions);
                const usable=candidate.buckets.some(b=>!b.campaignId&&b.adId&&(b.orders>0||b.price>0));
                attempts.push({group,result:usable?'OK':'NO_ID'});
                if(usable)return {...candidate,attempts};
                // A group with direct IDs is useful, but still try the other ad
                // dimension if all unmatched orders are missing their ad IDs.
                if(!noIdResult||candidate.campaigns.size>noIdResult.campaigns.size)noIdResult=candidate;
              }catch(error){attempts.push({group,result:diagnostic(error)});}
            }
            if(noIdResult)return {...noIdResult,attempts};
            throw Object.assign(fail('INVALID_REPORT'),{attempts});
          }finally{active--;}
        });
        return {...direct,loadFallback,directAttempts};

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
// Resolve only IDs from Pancake rows; never guess attribution from camp names,
// page names or Meta conversion counts. The lookup verifies the account as well.
async function resolveCampaignRevenue(rows,data,lookupAds){
  const direct=attachCampaignRevenue(rows,data);
  if(!data?.loadFallback||direct.pancakeRevenue.status==='unavailable'||
    (!direct.pancakeRevenue.unmatchedOrders&&!direct.pancakeRevenue.unmatchedRevenueThb))return direct;
  let fallback;
  try{fallback=await data.loadFallback();}catch(error){return {...direct,pancakeRevenue:{...direct.pancakeRevenue,adFallback:'unavailable',diagnostics:[...(data.directAttempts||[]),...(error?.attempts||[])]}};}
  const wanted=new Map(rows.map(r=>[r.id,r.accountId]));
  const ids=new Map();
  for(const b of fallback.buckets){
    if(b.campaignId||!b.adId||(!b.price&&!b.orders))continue;
    const old=ids.get(b.adId)||0;ids.set(b.adId,old+b.price);
  }
  const adIds=[...ids].sort((a,b)=>b[1]-a[1]).map(([id])=>id);
  let adMap=new Map();
  if(adIds.length)try{adMap=await lookupAds(adIds);}catch{}
  const campaigns=new Map();
  let noAdIdOrders=0,unresolvedAdOrders=0,outsideCampaignOrders=0,mappedAdOrders=0;
  for(const b of fallback.buckets){
    let id=b.campaignId;
    if(!id&&b.adId){
      const a=adMap.get(b.adId);
      if(!a){unresolvedAdOrders+=b.orders;continue;}
      if(wanted.get(a.campaignId)!==a.accountId){outsideCampaignOrders+=b.orders;continue;}
      id=a.campaignId;mappedAdOrders+=b.orders;
    }
    if(!id){noAdIdOrders+=b.orders;continue;}
    if(!wanted.has(id)){outsideCampaignOrders+=b.orders;continue;}
    const c=campaigns.get(id)||{price:0,orders:0};
    c.price+=b.price;c.orders+=b.orders;campaigns.set(id,c);
  }
  const alternative=attachCampaignRevenue(rows,{...fallback,campaigns});
  const a=alternative.pancakeRevenue,d=direct.pancakeRevenue;
  const better=a.matchedOrders>=d.matchedOrders&&a.unmatchedRevenueThb<=d.unmatchedRevenueThb&&
    (a.matchedOrders>d.matchedOrders||a.unmatchedRevenueThb<d.unmatchedRevenueThb);
  const result=better?alternative:direct;
  return {...result,pancakeRevenue:{...result.pancakeRevenue,adFallback:'checked',
    mappedAdOrders:better?mappedAdOrders:0,noAdIdOrders,unresolvedAdOrders,outsideCampaignOrders,diagnostics:[...(data.directAttempts||[]),...(fallback.attempts||[])]}};
}
const getRevenue=createCampaignRevenueService();
module.exports={createCampaignRevenueService,reconcileCampaignRevenue,attachCampaignRevenue,resolveCampaignRevenue,getRevenue,diagnostic};
