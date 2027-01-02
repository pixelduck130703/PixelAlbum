// All ad costs are built from verified daily spend in account currency.
// Current configured fee and chosen THB/VND rate are applied to all report days.
const fields=['testVnd','testThb','scaleVnd','scaleThb'];
const validData=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=Number.MAX_SAFE_INTEGER;
export function validateValleyAdReport(data,employeeId,month,today){
  if(data?.success!==true||data.employeeId!==employeeId||data.month!==month||typeof data.configured!=='boolean')throw new Error('Báo cáo Facebook chưa hợp lệ.');
  if(!data.configured)return data;
  const [year,m]=month.split('-').map(Number);
  const start=month+'-01',last=month+'-'+String(new Date(Date.UTC(year,m,0)).getUTCDate()).padStart(2,'0'),end=last<today?last:today;
  if(data.start!==start||data.end!==end||!Number.isFinite(Date.parse(data.updatedAt))||!Number.isInteger(data.accountCount)||data.accountCount<1||!Number.isInteger(data.matchedCampaigns)||data.matchedCampaigns<0||
    !Number.isFinite(data.feePercent)||data.feePercent<0||data.feePercent>100||!Array.isArray(data.days))throw new Error('Báo cáo Facebook chưa đầy đủ.');
  const dates=[];
  for(let t=Date.parse(start+'T00:00:00Z'),lastTime=Date.parse(end+'T00:00:00Z');t<=lastTime;t+=86400000)dates.push(new Date(t).toISOString().slice(0,10));
  if(data.days.length!==dates.length||data.days.some((d,i)=>d.date!==dates[i]||fields.some(k=>typeof d[k]!=='number'||!Number.isFinite(d[k])||d[k]<0)||(d.data!=null&&!validData(d.data))))throw new Error('Dữ liệu chi phí Facebook thiếu ngày hoặc sai định dạng.');
  return data;
}
const ratio=(cost,revenue)=>Number.isFinite(revenue)&&revenue>0?cost/revenue:null;
// Tỷ lệ chốt (TLC): actual Pancake order count / actual Facebook DATA.
// Missing counts and a zero denominator must not turn into a fabricated 0%.
export function valleyClosingRate(orders,data){
  if(!validData(orders)||!validData(data)||data<=0)return null;
  const value=orders/data;
  return Number.isFinite(value)?value:null;
}
// Use the exact same rounded basis points as the displayed two-decimal percentage.
// 30.00% is assigned to purple to close the otherwise undefined boundary.
export function valleyRatioTone(value){
  if(!Number.isFinite(value)||value<0)return 'neutral';
  const bp=Math.round(value*10000);
  return bp>=3000?'purple':bp>=2600?'red':bp>=2100?'yellow':'green';
}
export function calculateValleyAdCosts(report,rate,originalRows,hasRevenue){
  if(!report?.configured||!Number.isFinite(rate)||rate<=0)return null;
  const original=new Map(originalRows.map(r=>[r.date,r]));
  const totals={base:0,fee:0,total:0,test:0,scale:0,ratio:null,data:0};
  const days=new Map();
  let revenue=0,revenueDays=0;
  for(const d of report.days){
    const testRaw=d.testVnd+d.testThb*rate,scaleRaw=d.scaleVnd+d.scaleThb*rate;
    const base=Math.round(testRaw+scaleRaw),fee=Math.round((testRaw+scaleRaw)*report.feePercent/100);
    // Split the already-rounded total fee, with any one-dong remainder
    // assigned to scale. The two displayed costs always reconcile with CPQC.
    const total=base+fee;
    const testBase=Math.round(testRaw),testFee=Math.min(fee,Math.round(testRaw*report.feePercent/100));
    const test=testBase+testFee,scale=total-test;
    if(![base,fee,test,scale,total].every(Number.isSafeInteger))return null;
    const row=original.get(d.date);
    const recorded=hasRevenue&&row?.recorded&&Number.isFinite(row.revenueThb);
    if(recorded){revenue+=row.revenueThb*rate;revenueDays++;}
    const item={base,fee,total,test,scale,ratio:recorded?ratio(total,row.revenueThb*rate):null,data:validData(d.data)?d.data:null};
    days.set(d.date,item);
    totals.data=totals.data===null||item.data===null||!validData(totals.data+item.data)?null:totals.data+item.data;
    for(const key of ['base','fee','total','test','scale'])totals[key]+=item[key];
  }
  if(!['base','fee','total','test','scale'].every(k=>Number.isSafeInteger(totals[k])))return null;
  totals.ratio=revenueDays?ratio(totals.total,revenue):null;
  return {days,totals,feePercent:report.feePercent,updatedAt:report.updatedAt,accountCount:report.accountCount,matchedCampaigns:report.matchedCampaigns};
}

// The first ten CSV fields follow the visible daily table. Keep the original
// raw spend and fee fields at the end for existing reconciliation workflows.
export const VALLEY_DAILY_CSV_HEADERS=['Ngày','CP NHÂN gồm phí (VND)','CP TEST gồm phí (VND)','CPQC gồm phí (VND)','DATA','Số đơn','Doanh số THB','Doanh số VND','TLC (%)','CP/DS (%)','Chi phí Facebook VND','Phí quảng cáo VND'];
export function valleyDailyCsvRow(row,ads,rate){
  const tlc=valleyClosingRate(row.orders,ads?.data);
  return [row.date,ads?.scale??'',ads?.test??'',ads?.total??'',ads?.data??'',row.orders??'',row.revenueThb??'',row.recorded?Math.round(row.revenueThb*rate):'',tlc==null?'':(tlc*100).toFixed(2),ads?.ratio==null?'':(ads.ratio*100).toFixed(2),ads?.base??'',ads?.fee??''];
}
