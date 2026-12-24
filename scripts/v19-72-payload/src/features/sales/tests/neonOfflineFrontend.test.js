import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../../../../', import.meta.url));

test('actual revenue adapters request Pancake reports only, independent of unreachable goal endpoint', async () => {
  const server = await createServer({root,server:{middlewareMode:true,watch:null,ws:false},appType:'custom'});
  const storage = globalThis.localStorage;
  try {
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>null}});
    const { default: api } = await server.ssrLoadModule('/src/services/api.js');
    const calls = [];
    api.defaults.adapter = async config => {
      calls.push(config.url);
      assert.equal(config.url,'/sales/sale-report','Neon target reads must be independent');
      const {start,end,role,warehouseId,successStatus,successRecord}=config.params;
      const row={employeeId:'a',name:'A',orders:2,revenueThb:1234,salesThb:1239};
      return {status:200,statusText:'OK',headers:{},config,data:{success:true,start,end,role,warehouseId,successStatus,successRecord,rows:[row],daily:[{...row,date:start}],employeeDaily:[{...row,date:start}],totals:{orders:2,revenueThb:1234},updatedAt:'2025-01-01T03:00:00Z'}};
    };
    const { fetchMarketingRealSalesRanking }=await server.ssrLoadModule('/src/features/sales/realSalesAdapter.js');
    const { fetchSaleMarketingRanking }=await server.ssrLoadModule('/src/features/sale/saleMarketingAdapter.js');
    for(const fetcher of [fetchMarketingRealSalesRanking,fetchSaleMarketingRanking]){
      const report=await fetcher('2025-01-01','2025-01-01',undefined,'');
      assert.equal(report.rows[0].revenueThb,1239);
      assert.equal(report.rows[0].orders,2);
      assert.equal(report.rows[0].targetVnd,null);
    }
    assert.deepEqual(calls,['/sales/sale-report','/sales/sale-report']);
    const {default: Notice}=await server.ssrLoadModule('/src/features/sales/components/TargetOfflineNotice.jsx');
    const html=renderToStaticMarkup(React.createElement(Notice,{cached:true}));
    assert.match(html,/role="status"/);
    assert.match(html,/dữ liệu mục tiêu đã tải trước đó/);
    assert.match(html,/Doanh số Pancake vẫn đồng bộ độc lập/);
    assert.doesNotMatch(html,/aria-modal|role="dialog"/);
    const missing=renderToStaticMarkup(React.createElement(Notice,{cached:false}));
    assert.match(missing,/Dữ liệu sẽ tự cập nhật khi kết nối sẵn sàng/);
    assert.doesNotMatch(missing,/không lấy được|role="alert"|aria-modal/);
  } finally {
    await server.close();
    if(storage===undefined)delete globalThis.localStorage;
    else Object.defineProperty(globalThis,'localStorage',{configurable:true,value:storage});
  }
});

test('actual dashboard only sends revenue/warehouse etc. errors to blocking dialog, not target errors',()=>{
  const sales=fs.readFileSync(root+'src/features/sales/SalesDashboard.jsx','utf8');
  const ranking=fs.readFileSync(root+'src/features/sales/components/SalesRanking.jsx','utf8');
  const errors=sales.match(/const dashboardConnectionErrors = \[([\s\S]*?)\]\.filter/)[1];
  assert.doesNotMatch(errors,/targetError/);
  assert.match(errors,/error &&/);
  assert.match(errors,/warehouseState\.error/);
  const rankError=ranking.match(/onErrorChange\(warehousesReady[^\n]+/)[0];
  assert.doesNotMatch(rankError,/targetError/);
  assert.match(sales,/<TargetOfflineNotice cached=\{monthTargets !== null\}/);
  assert.match(ranking,/<TargetOfflineNotice cached=\{data.targetCached\}/);
});
