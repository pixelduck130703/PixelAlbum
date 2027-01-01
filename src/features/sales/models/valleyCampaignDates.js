const DAY_MS=86400000;
const DATE=/^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const toDate=day=>new Date(day+'T00:00:00Z');
const iso=d=>d.toISOString().slice(0,10);
export const validCampaignDate=day=>typeof day==='string'&&DATE.test(day)&&Number.isFinite(toDate(day).getTime())&&iso(toDate(day))===day;
export function addDays(day,n){return iso(new Date(toDate(day).getTime()+n*DAY_MS));}
export function monthShift(month,n){const [y,m]=month.split('-').map(Number);return iso(new Date(Date.UTC(y,m-1+n,1))).slice(0,7);}
export const monthEnd=month=>addDays(monthShift(month,1)+'-01',-1);
export const weekStart=day=>addDays(day,-((toDate(day).getUTCDay()+6)%7));
export const rangeValid=(range,today)=>validCampaignDate(range.start)&&validCampaignDate(range.end)&&range.start<=range.end&&range.end<=today&&((toDate(range.end)-toDate(range.start))/DAY_MS)<93;
export const defaultCampaignRange=today=>({start:today,end:today});
export function initialCampaignRange(month,today){
  return month+'-01'>today?{start:today,end:today}:{start:month+'-01',end:monthEnd(month)<today?monthEnd(month):today};
}
export function campaignPresets(today,month){
  const yesterday=addDays(today,-1),week=weekStart(today),current=today.slice(0,7),previous=monthShift(current,-1);
  return [
    ['Hôm nay',{start:today,end:today}],['Hôm qua',{start:yesterday,end:yesterday}],
    ['Hôm nay và hôm qua',{start:yesterday,end:today}],
    ...[7,14,28,30].map(n=>[n+' ngày qua',{start:addDays(today,1-n),end:today}]),
    ['Tuần này',{start:week,end:today}],['Tuần trước',{start:addDays(week,-7),end:addDays(week,-1)}],
    ['Tháng này',{start:current+'-01',end:today}],['Tháng trước',{start:previous+'-01',end:monthEnd(previous)}],
    ['Tháng báo cáo',initialCampaignRange(month,today)]
  ].filter(([,r])=>rangeValid(r,today));
}
export function calendarDays(month){
  const first=month+'-01',offset=(toDate(first).getUTCDay()+6)%7,count=Number(monthEnd(month).slice(-2));
  return [...Array(offset).fill(null),...Array.from({length:count},(_,i)=>addDays(first,i))];
}
export const shortCampaignDate=day=>day.split('-').reverse().join('/');
