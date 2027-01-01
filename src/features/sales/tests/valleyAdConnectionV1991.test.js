import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
import {readValleyConnection,saveValleyConnection,clearValleyConnection,valleyConnectionHeaders,VALLEY_CONNECTION_KEY} from '../models/valleyAdConnectionModel.js';
test('token is stored only in browser localStorage, exact account scope, removable; no default token',()=>{
 const map=new Map(),storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
 assert.equal(readValleyConnection(storage),null);
 const saved=saveValleyConnection({token:'mock-token',selection:['22','11','11']},storage);
 assert.deepEqual(saved,{token:'mock-token',selection:['11','22']});
 assert.deepEqual(readValleyConnection(storage),saved);
 assert.deepEqual(valleyConnectionHeaders(saved.token,saved.selection),{'X-PixelAlbum-Facebook-Token':'mock-token','X-PixelAlbum-Facebook-Accounts':'11,22'});
 assert.equal(map.size,1);assert.ok(map.has(VALLEY_CONNECTION_KEY));
 clearValleyConnection(storage);assert.equal(readValleyConnection(storage),null);
 assert.throws(()=>saveValleyConnection({token:'bad',selection:'all'},storage));
});
test('Valley chart shows the same daily ratios, weekly total but no week rank; other charts unchanged',async()=>{
 const server=await createServer({server:{middlewareMode:true,watch:null,ws:false},appType:'custom'});
 try{
  const {default:Chart}=await server.ssrLoadModule('/src/features/sales/components/SalesRevenueChart.jsx');
  const rows=[{date:'2026-12-01',day:1,weekday:2,orders:5,revenueThb:1200,recorded:true},{date:'2026-12-02',day:2,weekday:3,orders:2,revenueThb:300,recorded:true},{date:'2026-12-03',day:3,weekday:4,orders:null,revenueThb:null,recorded:false}];
  const props={weekGroups:[{rows,startDate:'2026-11-30',endDate:'2026-12-06'}],chartGuides:{scale:2000,averageThb:null,neededThb:null,neededLineThb:null},rankLabel:()=> '#2',weeklyRankLabel:()=> '#3',weeklyThb:()=>1500,adCosts:{days:new Map([[rows[0].date,{ratio:.2412}],[rows[1].date,{ratio:.32}]])}};
  const valley=renderToStaticMarkup(React.createElement(Chart,{...props,valleyOnly:true}));
  assert.doesNotMatch(valley,/sd-chart-week-rank/);assert.match(valley,/฿1\.500/);assert.match(valley,/sd-valley-chart-ratio sd-valley-tone-yellow" title="CP\/DS: 24,12%"/);assert.match(valley,/sd-valley-chart-ratio sd-valley-tone-purple" title="CP\/DS: 32,00%"/);assert.match(valley,/sd-valley-chart-ratio sd-valley-tone-neutral" title="CP\/DS: —"/);
  const normal=renderToStaticMarkup(React.createElement(Chart,props));assert.match(normal,/sd-chart-week-rank/);assert.doesNotMatch(normal,/sd-valley-chart-ratio/);
 }finally{await server.close();}
});
