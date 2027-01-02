import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {MemoryRouter} from 'react-router-dom';
import {createServer} from 'vite';

test('Valley date header and square date badges are centered at every breakpoint',()=>{
 const css=readFileSync(new URL('../components/ValleyAdCost.css',import.meta.url),'utf8');
 assert.match(css,/\.sd-valley-table :is\(thead,tbody,tfoot\) :is\(th,td\)\s*\{text-align:center;vertical-align:middle;\}/);
 assert.match(css,/\.sd-valley-table \.sd-date\s*\{gap:4px;justify-content:center;\}/);
 assert.match(css,/\.sd-valley-table \.sd-date>b\s*\{width:27px;height:27px;border-radius:3px;/);
 assert.doesNotMatch(css,/\.sd-valley-table \.sd-date\s*\{[^}]*justify-content:flex-start/);
 assert.match(css,/thead th \{height:32px;padding-block:7px;font-size:11px/);
 assert.match(css,/tbody td \{height:37px;padding-block:4px/);
 assert.match(css,/tfoot td \{height:34px;padding:5px 4px/);
 assert.match(css,/\.sd-valley-ratio-badge\.sd-valley-tone-neutral \{background:none/);
 assert.match(css,/\.sd-valley-day-clickable\s*\{cursor:pointer;\}/);
});
test('Valley date labels are abbreviated, current day is identified accessibly, normal Marketing remains unchanged',async()=>{
 const server=await createServer({server:{middlewareMode:true,watch:null,ws:false},appType:'custom'});
 try {
   const {default:Sales}=await server.ssrLoadModule('/src/features/sales/SalesDashboard.jsx');
   const render=(valleyOnly)=>renderToStaticMarkup(React.createElement(MemoryRouter,{initialEntries:[valleyOnly?'/mkt-valley':'/sales-dashboard']},React.createElement(Sales,{valleyOnly})));
   const daily=html=>html.slice(html.indexOf('id="sd-daily"'),html.indexOf('id="sd-summary"'));
   const valley=daily(render(true));
   const normal=daily(render(false));
   for (const label of ['CN','T2','T3','T4','T5','T6','T7']) assert.ok(valley.includes('>'+label+'</span>'),label);
   assert.doesNotMatch(valley,/>Hôm nay<|Vuốt ngang để xem đủ cột/);
   assert.match(valley,/aria-current="date"/);
   assert.match(valley,/Nhấn vào <strong>dòng ngày<\/strong>/);
   assert.match(valley,/class="sd-day-details-btn" disabled=""/); // no selected employee
   assert.doesNotMatch(valley,/sd-valley-day-clickable/);
   assert.match(normal,/>Thứ Hai/);
   assert.match(normal,/>Hôm nay</);
   assert.doesNotMatch(normal,/aria-current="date"|sd-valley-day-clickable/);
 } finally {await server.close();}
});
