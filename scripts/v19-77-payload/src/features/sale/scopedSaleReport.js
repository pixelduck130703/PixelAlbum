import { fetchSaleReport } from './saleService';
import { convertSaleReport } from './saleMarketingModel';
import { loadScopedReportSet } from './scopedSaleModel.js';
// Share scoped queries and all-shop Marketing queries between concurrent dashboard consumers.
// Short cache prevents duplicate calls from employee picker, ranking and personal report.
const entries = new Map();
const TTL=12000;
function waitFor(promise,signal) {
  if(!signal)return promise;
  if(signal.aborted)return Promise.reject(new DOMException('Đã hủy','AbortError'));
  return new Promise((resolve,reject)=>{
    const cancel=()=>reject(new DOMException('Đã hủy','AbortError'));
    signal.addEventListener('abort',cancel,{once:true});
    promise.then(resolve,reject).finally(()=>signal.removeEventListener('abort',cancel));
  });
}
function scopedOne(start,end,role,id,signal) {
  const key=JSON.stringify([start,end,role,id]);
  let record=entries.get(key);
  if(!record || record.expires<=Date.now()) {
    if(entries.size>=128) {for(const [k,v] of entries)if(v.expires<=Date.now())entries.delete(k); if(entries.size>=128)entries.delete(entries.keys().next().value);}
    const promise=fetchSaleReport(start,end,role,id,undefined,'1','inserted_at').then(convertSaleReport);
    record={promise,expires:Infinity};entries.set(key,record);
    promise.then(()=>{record.expires=Date.now()+TTL;},()=>{if(entries.get(key)===record)entries.delete(key);});
  }
  return waitFor(record.promise,signal);
}
export async function getScopedConvertedReport(start,end,role,scope,signal) {
  if(scope===null || (Array.isArray(scope)&&(!scope.length||scope.some(id=>typeof id!=='string'||!id))))throw new Error('Chưa xác định đủ mã kho của hệ thống.');
  if(signal?.aborted)throw new DOMException('Đã hủy','AbortError');
  if(Array.isArray(scope)) {
    // Do not return a partial success when any warehouse fetch fails.
    return loadScopedReportSet(scope,id=>scopedOne(start,end,role,id,signal));
  }
  if(scope || role === 'marketer')return scopedOne(start,end,role,scope || '',signal);
  return convertSaleReport(await fetchSaleReport(start,end,role,'',signal,'1','inserted_at'));
}
