import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolveSystemWarehouseIds,systemWarehouseOptions,orderInScope,scopedTemporaryEmployeeId,SYSTEMS,VALLEY_SCOPE} from '../../dashboard-shared/systemScope.js';
import {loadScopedReportSet,scopedWeeklyRanks} from '../../sale/scopedSaleModel.js';
import {dailyRanksFromReport} from '../models/dailyRankFromReport.js';
import {convertSaleReport} from '../../sale/saleMarketingModel.js';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {MemoryRouter} from 'react-router-dom';
import {createServer} from 'vite';
const warehouses=[{id:'v',name:' VALLEY '},{id:'bb',name:'BIG BOOM'},{id:'f',name:'FELIX'}];
test('VALLEY is unambiguous fixed warehouse scope, not a third global system',()=>{
  assert.deepEqual(Object.keys(SYSTEMS),['NTN','VINNY']);
  assert.deepEqual(resolveSystemWarehouseIds(warehouses,VALLEY_SCOPE),['v']);
  assert.deepEqual(systemWarehouseOptions(warehouses,VALLEY_SCOPE),[warehouses[0]]);
  for(const entries of [[],warehouses.slice(1),[...warehouses,{id:'duplicate',name:'VALLEY'}],[...warehouses,{id:'v',name:'OTHER'}]])
    assert.equal(resolveSystemWarehouseIds(entries,VALLEY_SCOPE),null);
  assert.equal(orderInScope({warehouseId:'v'},['v']),true);
  assert.equal(orderInScope({warehouseId:'bb'},['v']),false);
  assert.equal(orderInScope({warehouseId:''},['v']),false);
  assert.notEqual(scopedTemporaryEmployeeId('hung',false,VALLEY_SCOPE),scopedTemporaryEmployeeId('hung',false,'all'));
  assert.equal(resolveSystemWarehouseIds(warehouses,'all'),undefined);
});
test('VALLEY-only reports never request or count a different warehouse',async()=>{
  const calls=[];
  const val=convertSaleReport({rows:[{employeeId:'hung',name:'HUNG',orders:2,salesThb:1250}],employeeDaily:[{employeeId:'hung',date:'2026-12-28',orders:2,salesThb:1250}],updatedAt:'2026-12-29T00:00:00Z'});
  const data=await loadScopedReportSet(resolveSystemWarehouseIds(warehouses,VALLEY_SCOPE),id=>{calls.push(id);return val;});
  assert.deepEqual(calls,['v']);assert.equal(data.rows[0].revenueThb,1250);
  assert.deepEqual(dailyRanksFromReport(data,'hung','marketing'),{'2026-12-28':1});
  assert.deepEqual(scopedWeeklyRanks(data,'hung','marketing'),{'2026-12-28':1});
  await assert.rejects(loadScopedReportSet(resolveSystemWarehouseIds([],VALLEY_SCOPE),()=>assert.fail('must not fall back')));
});
test('two real routes share personal dashboard; only MKT VALLEY hides rankings and locks filters and target link',async()=>{
  const server=await createServer({server:{middlewareMode:true,watch:null,ws:false},appType:'custom'});
  try{
    const {default:Sales}=await server.ssrLoadModule('/src/features/sales/SalesDashboard.jsx');
    const {default:Goals}=await server.ssrLoadModule('/src/features/goals/GoalsDashboard.jsx');
    const render=(Component,props,route)=>renderToStaticMarkup(React.createElement(MemoryRouter,{initialEntries:[route]},React.createElement(Component,props)));
    const all=render(Sales,{},'/sales-dashboard');
    const valley=render(Sales,{valleyOnly:true},'/mkt-valley');
    for(const markup of [all,valley]){
      assert.match(markup,/href="\/mkt-valley"/);
      for(const label of ['Tổng quan tháng','Doanh số từng ngày','Biểu đồ doanh số','Thống kê mục tiêu','Tiến độ hoàn thành mục tiêu'])assert.ok(markup.includes(label),label);
    }
    assert.match(all,/id="sd-ranking"/);assert.match(all,/Tất cả hệ thống/);
    assert.doesNotMatch(valley,/id="sd-ranking"|href="#sd-ranking"|Bảng xếp hạng Marketing|Tất cả các cơ sở|Tất cả hệ thống/);
    assert.match(valley,/aria-label="Hệ thống báo cáo cá nhân" disabled=""/);
    assert.match(valley,/<a[^>]*aria-current="page"[^>]*href="\/mkt-valley"/);
    assert.match(valley,/scope=valley/);assert.match(valley,/BÁO CÁO DOANH SỐ MKT VALLEY/);
    const goal=render(Goals,{},'/targets-dashboard?team=marketing&scope=valley');
    assert.match(goal,/Quản lý mục tiêu MKT VALLEY/);
    assert.match(goal,/aria-label="Hệ thống mục tiêu nhân viên" disabled=""/);
    assert.doesNotMatch(goal,/Tất cả các cơ sở|Tất cả hệ thống/);
    const regular=render(Goals,{},'/targets-dashboard?team=marketing');
    assert.match(regular,/Tất cả hệ thống/);
    const app=readFileSync('src/App.jsx','utf8');
    assert.match(app,/path="\/mkt-valley" element=\{<SalesDashboard key="marketing-valley" valleyOnly/);
    assert.match(app,/hasRevenueLoadingNotice[^\n]*mkt-valley/);
  }finally{await server.close();}
});
