import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {MemoryRouter} from 'react-router-dom';
import {createServer} from 'vite';
import {calculateValleyAdCosts,validateValleyAdReport} from '../models/valleyAdCostModel.js';
const data={success:true,employeeId:'a',month:'2026-12',configured:true,feePercent:3,start:'2026-12-01',end:'2026-12-02',accountCount:2,matchedCampaigns:2,updatedAt:'2026-12-02T08:00:00Z',days:[{date:'2026-12-01',testVnd:100000,scaleVnd:150000,testThb:0,scaleThb:100},{date:'2026-12-02',testVnd:0,scaleVnd:0,testThb:0,scaleThb:0}]};
test('cost, fee, percent and mixed VND/THB use actual Pancake original revenue; monthly adds displayed days',()=>{
 const report=validateValleyAdReport(data,'a','2026-12','2026-12-02');
 const costs=calculateValleyAdCosts(report,750,[{date:'2026-12-01',recorded:true,revenueThb:2000},{date:'2026-12-02',recorded:false,revenueThb:null}],true);
 assert.deepEqual(costs.days.get('2026-12-01'),{base:325000,fee:9750,total:334750,test:100000,scale:225000,ratio:334750/1500000});
 assert.equal(costs.days.get('2026-12-02').total,0);assert.equal(costs.days.get('2026-12-02').ratio,null);
 assert.equal(costs.totals.total,334750);assert.equal(costs.totals.ratio,334750/1500000);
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
   for(const label of ['sd-daily-col-ad','sd-daily-col-ratio','sd-daily-col-scale','sd-daily-col-test','Chi phí quảng cáo','CPQC','CP NHÂN','CP TEST','CP/DS','Biểu đồ doanh số'])assert.ok(valley.includes(label),label);
   const daily=valley.slice(valley.indexOf('id="sd-daily"'),valley.indexOf('id="sd-summary"'));
   assert.doesNotMatch(daily,/sd-daily-col-rank|sd-week-rank|Xếp hạng/);assert.match(daily,/Tổng tuần THB \/ VND/);
   assert.ok(valley.indexOf('sd-completion')<valley.indexOf('sd-valley-ad-summary'));assert.ok(valley.indexOf('sd-rate-source')<valley.indexOf('sd-valley-ad-summary'));
   assert.doesNotMatch(daily,/sd-table-mobile/);
   const normal=render({},'/sales-dashboard');assert.doesNotMatch(normal,/sd-valley-report-grid|sd-valley-ad-summary|sd-daily-col-ad/);
   assert.match(normal,/id="sd-ranking"/);assert.doesNotMatch(valley,/id="sd-ranking"/);
 }finally{await server.close();}
});
