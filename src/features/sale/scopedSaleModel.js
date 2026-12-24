import { fullWeekRange } from '../sales/models/salesDashboardModel.js';
const cents = n => {
  const value = Math.round(n * 100);
  if (!Number.isFinite(n) || !Number.isSafeInteger(value)) throw new Error('Doanh số hệ thống không hợp lệ.');
  return value;
};
function mergeRows(reports, field, key) {
  const map=new Map();
  for (const report of reports) for (const row of report[field]) {
    const id=key(row);
    const prev=map.get(id);
    const sum=(prev?.amountCents || 0)+cents(row.revenueThb);
    const orders=(prev?.orders || 0)+row.orders;
    if (!Number.isSafeInteger(sum)||!Number.isSafeInteger(orders)||orders<0) throw new Error('Tổng doanh số hệ thống vượt phạm vi an toàn.');
    const name = prev?.name && row.name?.startsWith('Nhân viên ngoài danh sách (') && !prev.name.startsWith('Nhân viên ngoài danh sách (') ? prev.name : row.name;
    map.set(id,{...prev,...row,...(name ? {name} : {}),avatarUrl:row.avatarUrl || prev?.avatarUrl || null,amountCents:sum,orders});
  }
  return [...map.values()].map(({amountCents,...row})=>({...row,revenueThb:amountCents/100}));
}
export function combineConvertedReports(reports) {
  if (!reports.length) throw new Error('Chưa xác định được kho của hệ thống.');
  const rows=mergeRows(reports,'rows',row=>row.employeeId).sort((a,b)=>b.revenueThb-a.revenueThb||a.name.localeCompare(b.name,'vi')||a.employeeId.localeCompare(b.employeeId));
  const employeeDaily=mergeRows(reports,'employeeDaily',row=>JSON.stringify([row.employeeId,row.date])).sort((a,b)=>a.date.localeCompare(b.date)||a.employeeId.localeCompare(b.employeeId));
  return {rows,employeeDaily,measureLabel:'Doanh số',updatedAt:reports.map(r=>r.updatedAt).sort()[0]};
}
export function scopedWeeklyRanks(report, employeeId, team) {
  const names = new Map(report.rows.map(row=>[row.employeeId,row.name]));
  const weeks = new Map();
  for (const row of report.employeeDaily) {
    const name=names.get(row.employeeId);
    if (!name || (team==='marketing' && row.employeeId==='__unassigned__')) continue;
    const week=fullWeekRange(row.date).startDate;
    if (!weeks.has(week)) weeks.set(week,new Map());
    const amounts=weeks.get(week);
    const total=(amounts.get(row.employeeId)||0)+cents(row.revenueThb);
    if(!Number.isSafeInteger(total))throw new Error('Tổng tuần vượt phạm vi an toàn.');
    amounts.set(row.employeeId,total);
  }
  const out={};
  for(const [week, amounts] of weeks) {
    const sorted=[...amounts].filter(([,sum])=>sum>0).sort((a,b)=>b[1]-a[1]||names.get(a[0]).localeCompare(names.get(b[0]),'vi')||a[0].localeCompare(b[0]));
    const index=sorted.findIndex(([id])=>id===employeeId);
    if(index>=0)out[week]=index+1;
  }
  return out;
}

export async function loadScopedReportSet(scope, fetchOne) {
  if(!Array.isArray(scope)||!scope.length||scope.some(id=>typeof id!=='string'||!id))throw new Error('Chưa xác định đủ mã kho của hệ thống.');
  const reports=await Promise.all([...new Set(scope)].map(id=>fetchOne(id)));
  return combineConvertedReports(reports);
}
