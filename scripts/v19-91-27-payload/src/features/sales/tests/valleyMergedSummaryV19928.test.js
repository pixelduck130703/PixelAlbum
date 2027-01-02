import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
import {readFileSync} from 'node:fs';
test('ten Valley columns use proportional widths and paired metrics have equal tracks',()=>{
 const css=readFileSync(new URL('../components/ValleyAdCost.css',import.meta.url),'utf8');
 const widths=Object.fromEntries([...css.matchAll(/\.sd-valley-table \.sd-daily-col-([a-z-]+) \{width:([0-9.]+)%;\}/g)].map(m=>[m[1],Number(m[2])]));
 assert.equal(Object.keys(widths).length,10);
 assert.ok(Math.abs(Object.values(widths).reduce((a,b)=>a+b,0)-100)<.001);
 for(const key of ['data','orders','tlc'])assert.ok(widths[key]<widths.scale&&widths[key]<widths.vnd);
 assert.match(css,/\.sd-valley-summary-ratios\s*\{[^}]*grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
});
test('merged status, cost row and ratio keep real display, progress, error, and retry controls',async()=>{
 const server=await createServer({server:{middlewareMode:true,watch:null,ws:false},appType:'custom'});
 try{
  const {ValleyAdCostSync,ValleyAdCostStatus,ValleyAdCostSummaryRow,ValleyAdCostRatio}=await server.ssrLoadModule('/src/features/sales/components/ValleyAdCost.jsx');
  const render=(Component,props)=>renderToStaticMarkup(React.createElement(Component,props));
  const costs={totals:{total:3755018,ratio:.3992},updatedAt:'2027-01-01T08:00:00Z',accountCount:18,matchedCampaigns:41};
  assert.match(render(ValleyAdCostSummaryRow,{costs,rate:750}),/3\.755\.018 đ/);
  assert.match(render(ValleyAdCostSummaryRow,{costs,rate:750}),/฿5\.007/);
  assert.match(render(ValleyAdCostRatio,{costs}),/sd-valley-tone-purple/);
  assert.match(render(ValleyAdCostRatio,{costs}),/39,92%/);
  assert.match(render(ValleyAdCostRatio,{costs:null}),/sd-valley-tone-neutral/);
  const loading={status:'loading',progress:{completed:3,total:18}};
  assert.match(render(ValleyAdCostSync,{state:loading}),/disabled/);
  const progress=render(ValleyAdCostStatus,{state:loading,costs});
  assert.match(progress,/3\/18 tài khoản/);assert.match(progress,/max="18" value="3"/);
  const error={status:'error',error:'Facebook chưa trả dữ liệu.'};
  assert.match(render(ValleyAdCostStatus,{state:error,costs}),/Đang hiển thị số liệu cũ/);
  assert.match(render(ValleyAdCostSync,{state:error}),/Thử lại/);
  assert.doesNotMatch(render(ValleyAdCostSync,{state:error}),/disabled/);
 }finally{await server.close();}
});
