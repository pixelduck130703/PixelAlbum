import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {MemoryRouter} from 'react-router-dom';
import {createServer} from 'vite';
test('Video replaces Sale in shared navigation, old URLs redirect, existing editor retained and draft links preserve editor',async()=>{
 const server=await createServer({server:{middlewareMode:true,watch:null,ws:false},appType:'custom'});
 try{
  const {default:Header}=await server.ssrLoadModule('/src/features/dashboard-shared/DashboardHeader.jsx');
  const render=(url,props)=>renderToStaticMarkup(React.createElement(MemoryRouter,{initialEntries:[url]},React.createElement(Header,props)));
  for(const url of ['/sales-dashboard','/mkt-valley','/warehouse-dashboard','/targets-dashboard','/video-dashboard']){
   const html=render(url,{active:'video'});
   assert.match(html,/href="\/video-dashboard"[^>]*><span[^>]*>▶<\/span> Video/);
   assert.doesNotMatch(html,/href="\/sale-dashboard"|href="\/create-video"|> Sale</);
   assert.equal((html.match(/class="sd-dashboard-tab(?: |")/g)||[]).length,5);
  }
  const video=render('/video-dashboard',{active:'video',preserveVideo:true});
  assert.match(video,/<a[^>]*aria-current="page"[^>]*href="\/video-dashboard"/);
  assert.match(video,/<a[^>]*href="\/sales-dashboard"[^>]*target="_blank"/);
  assert.doesNotMatch(render('/video-dashboard',{}),/target="_blank"/);
  const app=readFileSync('src/App.jsx','utf8');
  assert.match(app,/path="\/video-dashboard" element=\{<VideoDashboard guard=\{videoUpdateGuard\} onUpdateGuardChange=\{setVideoUpdateGuard\}/);
  assert.match(app,/path="\/sale-dashboard" element=\{<Navigate replace to="\/sales-dashboard"/);
  assert.match(app,/path="\/create-video"\s+element=\{<Navigate replace to="\/video-dashboard"/);
  assert.match(readFileSync('src/features/dashboard-shared/VideoDashboard.jsx','utf8'),/<VideoCreator onUpdateGuardChange=\{onUpdateGuardChange\}/);
 }finally{await server.close();}
});
test('only CP/DS legend removed; daily colors, ratios, week totals, sales guides stay',async()=>{
 const server=await createServer({server:{middlewareMode:true,watch:null,ws:false},appType:'custom'});
 try{
  const {default:Chart}=await server.ssrLoadModule('/src/features/sales/components/SalesRevenueChart.jsx');
  const row={date:'2026-12-01',day:1,weekday:2,orders:5,revenueThb:1200,recorded:true};
  const html=renderToStaticMarkup(React.createElement(Chart,{valleyOnly:true,weekGroups:[{rows:[row],startDate:'2026-11-30',endDate:'2026-12-06'}],chartGuides:{scale:2000,averageThb:1200,neededThb:null,neededLineThb:null},rankLabel:()=> '#2',weeklyRankLabel:()=> '#3',weeklyThb:()=>1200,adCosts:{days:new Map([[row.date,{ratio:.2412}]])}}));
  assert.doesNotMatch(html,/sd-valley-chart-legend/);
  assert.match(html,/sd-valley-chart-ratio sd-valley-tone-yellow" title="CP\/DS: 24,12%"/);
  assert.match(html,/Trung bình doanh số\/ngày/);
  assert.match(html,/Tuần 1/);
 }finally{await server.close();}
});
