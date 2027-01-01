import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {MemoryRouter} from 'react-router-dom';
import {createServer} from 'vite';
test('actual JSX: connection is in top panel, missing-token notice and modal; no duplicate or other tab',async()=>{
 const server=await createServer({server:{middlewareMode:true,watch:null,ws:false},appType:'custom'});
 try{
   const {default:Sales}=await server.ssrLoadModule('/src/features/sales/SalesDashboard.jsx');
   const {default:Connection,ValleyAdSetupProgress:Progress}=await server.ssrLoadModule('/src/features/sales/components/ValleyAdConnection.jsx');
   const render=(props,route)=>renderToStaticMarkup(React.createElement(MemoryRouter,{initialEntries:[route]},React.createElement(Sales,props)));
   const valley=render({valleyOnly:true},'/mkt-valley');
   const start=valley.indexOf('sd-valley-setup-panel'),end=valley.indexOf('sd-metrics');
   const panel=valley.slice(start,end);
   assert.ok(start>=0&&end>start);
   assert.match(panel,/Tên nhận diện camp/);assert.match(panel,/Thiết lập Facebook Ads/);assert.match(panel,/Chưa thiết lập Facebook Ads/);assert.match(panel,/Thiết lập sau/);
   assert.equal((valley.match(/class="sd-secondary sd-valley-connection-button/g)||[]).length,1);
   assert.doesNotMatch(render({},'/sales-dashboard'),/sd-valley-setup-panel|sd-valley-connection-button/);
   const configured=renderToStaticMarkup(React.createElement(Connection,{connection:{token:'mock-token',selection:'all'}}));
   assert.doesNotMatch(configured,/<dialog|mock-token|is-missing/);
   const progress=state=>renderToStaticMarkup(React.createElement(Progress,{state}));
   assert.match(progress({status:'loading',progress:{completed:3,total:18}}),/3\/18 tài khoản/);
   assert.match(progress({status:'loading',progress:{completed:3,total:18}}),/<progress max="18" value="3"/);
   assert.doesNotMatch(progress({status:'loading'}),/\d+\/\d+ tài khoản/);
   for(const state of [{status:'ready',report:{accountCount:18}},{status:'warmed',accountCount:18}])assert.match(progress(state),/18\/18 tài khoản/);
   assert.match(progress({status:'error',error:'Lỗi Meta'}),/Lỗi Meta/);
   assert.doesNotMatch(progress({status:'error',error:'Lỗi Meta'}),/18\/18/);
 }finally{await server.close();}
});
