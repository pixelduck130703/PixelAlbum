import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {MemoryRouter} from 'react-router-dom';
import {createServer} from 'vite';
import {calculateValleyAdCosts,validateValleyAdReport,valleyRatioTone} from '../models/valleyAdCostModel.js';
const data={success:true,employeeId:'a',month:'2026-12',configured:true,feePercent:3,start:'2026-12-01',end:'2026-12-02',accountCount:2,matchedCampaigns:2,updatedAt:'2026-12-02T08:00:00Z',days:[{date:'2026-12-01',testVnd:100000,scaleVnd:150000,testThb:0,scaleThb:100},{date:'2026-12-02',testVnd:0,scaleVnd:0,testThb:0,scaleThb:0}]};
test('cost, fee, percent and mixed VND/THB use actual Pancake original revenue; monthly adds displayed days',()=>{
 const report=validateValleyAdReport(data,'a','2026-12','2026-12-02');
 const costs=calculateValleyAdCosts(report,750,[{date:'2026-12-01',recorded:true,revenueThb:2000},{date:'2026-12-02',recorded:false,revenueThb:null}],true);
 assert.deepEqual(costs.days.get('2026-12-01'),{base:325000,fee:9750,total:334750,test:103000,scale:231750,ratio:334750/1500000,data:null});
 assert.equal(costs.days.get('2026-12-02').total,0);assert.equal(costs.days.get('2026-12-02').ratio,null);
 assert.equal(costs.totals.total,334750);assert.equal(costs.totals.ratio,334750/1500000);assert.equal(costs.totals.test+costs.totals.scale,costs.totals.total);
 assert.equal(calculateValleyAdCosts(report,780,[],false).totals.base,328000);
 assert.equal(calculateValleyAdCosts(null,750,[],false),null);
 assert.throws(()=>validateValleyAdReport({...data,days:data.days.slice(1)},'a','2026-12','2026-12-02'));
 assert.throws(()=>validateValleyAdReport(data,'b','2026-12','2026-12-02'));
});
test('actual JSX: only Valley has new daily cost column and monthly cost block; all original chart and ranking scopes preserved',async()=>{
 const server=await createServer({server:{middlewareMode:true,watch:null,ws:false},appType:'custom'});
 try{
   const {default:Sales}=await server.ssrLoadModule('/src/features/sales/SalesDashboard.jsx');
   const render=(props,route)=>renderToStaticMarkup(React.createElement(MemoryRouter,{initialEntries:[route]},React.createElement(Sales,props)));
   const valley=render({valleyOnly:true},'/mkt-valley');
   for(const label of ['sd-daily-col-data','sd-daily-col-ad','sd-daily-col-ratio','sd-daily-col-tlc','sd-daily-col-scale','sd-daily-col-test','Chi phí quảng cáo','CPQC','CP NHÂN','CP TEST','TLC','CP/DS','Biểu đồ doanh số'])assert.ok(valley.includes(label),label);
   const daily=valley.slice(valley.indexOf('id="sd-daily"'),valley.indexOf('id="sd-summary"'));
   assert.doesNotMatch(daily,/sd-daily-col-rank|sd-week-rank|Xếp hạng|Tổng tuần|sd-daily-col-week|sd-week-total/);
   const header=daily.slice(daily.indexOf('<thead>'),daily.indexOf('</thead>'));
   assert.equal((header.match(/<th(?: |>|$)/g)||[]).length,10);
   for(const [a,b] of [['>Ngày<','>CP NHÂN<'],['>CP NHÂN<','>CP TEST<'],['>CP TEST<','>CPQC<'],['>CPQC<','>DATA<'],['>DATA<','>Số đơn<'],['>Số đơn<','>Doanh số THB<'],['>Doanh số THB<','>Doanh số VND<'],['>Doanh số VND<','>TLC<'],['>TLC<','>CP/DS<']])assert.ok(header.indexOf(a)<header.indexOf(b),header);
   assert.doesNotMatch(header,/CPQC \(đ\)/);
   const cols=[...daily.slice(daily.indexOf('<colgroup>'),daily.indexOf('</colgroup>')).matchAll(/<col class="([^"]+)"/g)].map(m=>m[1].replace('sd-daily-col-',''));
   assert.deepEqual(cols,['date','scale','test','ad','data','orders','thb','vnd','tlc','ratio']);
   const row=daily.match(/<tbody[^>]*>[\s\S]*?<tr[^>]*>([\s\S]*?)<\/tr>/)?.[1];
   const footer=daily.match(/<tfoot><tr>([\s\S]*?)<\/tr>/)?.[1];
   for(const [markup,isFooter] of [[row,false],[footer,true]]){
     assert.ok(markup,'Missing daily row or footer');
     const cells=[...markup.matchAll(/<td\b[^>]*>/g)].map(m=>m[0]);
     assert.equal(cells.length,10);
     for(const [index,type] of [[1,'scale'],[2,'test'],[3,'qc'],[4,'data'],[8,'tlc'],[9,'ratio']])assert.ok(cells[index].includes('sd-valley-cost-'+type),cells[index]);
     assert.ok(cells[6].includes(isFooter?'sd-month-thb':'sd-daily-thb'));
     if(isFooter)assert.ok(cells[7].includes('sd-month-total'));
   }

   assert.doesNotMatch(valley,/sd-valley-cost-breakdown|sd-valley-cost-note/);
   assert.match(valley,/sd-completion sd-valley-stat-ratio sd-valley-tone-neutral/);
   const panel=valley.slice(valley.indexOf('id="sd-summary"'),valley.indexOf('id="sd-summary"')+valley.slice(valley.indexOf('id="sd-summary"')).indexOf('</section>'));
   assert.match(panel,/Thống kê mục tiêu &amp; chi phí quảng cáo/);
   assert.equal((panel.match(/class="sd-stats-header"/g)||[]).length,1);
   assert.equal((panel.match(/class="sd-summary-stats"/g)||[]).length,1);
   assert.equal((panel.match(/class="sd-stats-row /g)||[]).length,6);
   assert.ok(panel.indexOf('Tổng doanh số')<panel.indexOf('sd-valley-stat-total'));
   assert.ok(panel.indexOf('sd-valley-stat-total')<panel.indexOf('Cần thêm'));
   assert.ok(panel.indexOf('sd-valley-summary-ratios')<panel.indexOf('sd-rate-source'));
   assert.equal((panel.match(/sd-valley-cost-retry/g)||[]).length,1);
   assert.doesNotMatch(panel,/sd-valley-ad-summary/);
   assert.doesNotMatch(daily,/sd-table-mobile/);
   const normal=render({},'/sales-dashboard');assert.doesNotMatch(normal,/sd-valley-report-grid|sd-valley-summary-merged|sd-daily-col-ad|sd-daily-col-tlc|sd-valley-shell/);
   assert.match(normal,/id="sd-ranking"/);assert.doesNotMatch(valley,/id="sd-ranking"/);assert.match(normal,/Tổng tuần THB \/ VND/);
 }finally{await server.close();}
});

test('fee reconciliation with fractional VND and THB, whole-dong rounding, zero-only buckets, custom fees',()=>{
 for(const feePercent of [0,3,7.25,100]){
  const days=[
   {date:'2026-12-01',testVnd:0.49,scaleVnd:0.49,testThb:0,scaleThb:0},
   {date:'2026-12-02',testVnd:0,scaleVnd:3.2,testThb:0,scaleThb:0},
   {date:'2026-12-03',testVnd:0,scaleVnd:0,testThb:0.09,scaleThb:0},
   {date:'2026-12-04',testVnd:15.90,scaleVnd:9.91,testThb:0.22,scaleThb:0.11}
  ];
  const c=calculateValleyAdCosts({...data,feePercent,days},763.21,[],false);
  for(const d of c.days.values()){assert.equal(d.test+d.scale,d.total);assert.equal(d.base+d.fee,d.total);assert.ok(d.test>=0&&d.scale>=0);}
  assert.equal(c.days.get('2026-12-02').test,0);assert.equal(c.days.get('2026-12-03').scale,0);
  assert.equal(c.totals.scale+c.totals.test,c.totals.total);
  assert.equal(c.totals.total,[...c.days.values()].reduce((sum,d)=>sum+d.total,0));
 }
});
test('CP/DS shared palette covers boundaries, exact 30%, zero and missing, agrees with 2-decimal display',()=>{
 for(const [ratio,tone] of [[0,'green'],[.2099,'green'],[.21,'yellow'],[.2599,'yellow'],[.26,'red'],[.2999,'red'],[.30,'purple'],[.3001,'purple'],[.999,'purple'],[.299999,'purple'],[null,'neutral'],[NaN,'neutral']])assert.equal(valleyRatioTone(ratio),tone,String(ratio));
});
