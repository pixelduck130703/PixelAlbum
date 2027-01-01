import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {MemoryRouter} from 'react-router-dom';
import {createServer} from 'vite';

test('Valley panels use the same heading style and compact summary determines desktop row height',()=>{
 const css=readFileSync(new URL('../components/ValleyAdCost.css',import.meta.url),'utf8');
 assert.match(css,/\.sd-valley-report-grid :is\(\.sd-table-panel,\.sd-valley-summary-merged\)>\.sd-section-heading h2\s*\{[^}]*font-size:clamp\(16px,1.15vw,18px\)/);
 assert.match(css,/@media\(min-width:1301px\)\{\s*[^}]*\}\s*\.sd-root \.sd-valley-report-grid \.sd-table-wrap\s*\{contain:size;flex:1 1 0;min-height:220px;max-height:none;\}/);
 assert.match(css,/\.sd-valley-conversion-time\s*\{font-size:9px;/);
 assert.doesNotMatch(css,/max-height:890px/);
});

test('timestamp is placed in conversion header, localized and preserves old data label; Marketing unchanged',async()=>{
 const server=await createServer({server:{middlewareMode:true,watch:null,ws:false},appType:'custom'});
 try{
   const {default:Sales,ValleyConversionTimestamp}=await server.ssrLoadModule('/src/features/sales/SalesDashboard.jsx');
   const render=(C,props)=>renderToStaticMarkup(React.createElement(C,props));
   const exchange={rate:764.06,updatedAt:'2027-01-01T00:02:31Z',stale:false};
   const timestamp=render(ValleyConversionTimestamp,{exchange});
   assert.match(timestamp,/class="sd-valley-conversion-time"/);
   assert.match(timestamp,/dateTime="2027-01-01T00:02:31.000Z"/i);
   assert.match(timestamp,/>07:02:31<br\/>01\/01\/2027<\/time>/);
   assert.match(render(ValleyConversionTimestamp,{exchange:{...exchange,stale:true}}),/Dữ liệu cũ/);
   assert.equal(render(ValleyConversionTimestamp,{exchange:null}),'');
   assert.equal(render(ValleyConversionTimestamp,{exchange:{...exchange,updatedAt:'invalid'}}),'');
   const page=(valleyOnly)=>renderToStaticMarkup(React.createElement(MemoryRouter,{initialEntries:[valleyOnly?'/mkt-valley':'/sales-dashboard']},React.createElement(Sales,{valleyOnly})));
   assert.equal((page(true).match(/class="sd-valley-conversion-head"/g)||[]).length,2);
   assert.doesNotMatch(page(false),/sd-valley-conversion-head/);
 }finally{await server.close();}
});
