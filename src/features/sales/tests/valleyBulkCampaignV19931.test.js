import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
import {campaignSelectionKey,selectableCampaignKeys,selectCampaignRange,bulkStatusPlan,executeCampaignStatusBatch} from '../models/valleyCampaignBulkModel.js';
const row=(id,status,accountId='11',effective=status)=>({id,accountId,name:'Camp '+id,configuredStatus:status,status:effective,currency:'VND'});
const rows=[row('1','ACTIVE'),row('2','PAUSED'),row('3','ARCHIVED'),row('4','PAUSED'),row('5','ACTIVE'),row('1','PAUSED','22'),row('6','ACTIVE','11','DELETED')];
test('page selection uses account+campaign identity; Shift inclusive both directions; skip invalid; deselect',()=>{
 assert.deepEqual(selectableCampaignKeys(rows),['11:1','11:2','11:4','11:5','22:1']);
 const a=selectCampaignRange(rows,[],null,'11:2',true);
 assert.deepEqual(a.ids,['11:2']);
 const b=selectCampaignRange(rows,a.ids,a.anchor,'22:1',true,true);
 assert.deepEqual(b.ids,['11:2','11:4','11:5','22:1']);
 const c=selectCampaignRange(rows,b.ids,b.anchor,'11:4',false,true);
 assert.deepEqual(c.ids,['11:2']);
 const d=selectCampaignRange(rows,c.ids,'missing','11:1',true,true);
 assert.deepEqual(d.ids,['11:1','11:2']);
 assert.deepEqual(selectCampaignRange(rows,['unseen'],null,'11:3',true).ids,[]);
});
test('bulk sends only explicit target status for selected editable rows, with expected current state',()=>{
 const ids=['11:1','11:2','11:3','11:4','22:1','11:6','unseen'];
 assert.deepEqual(bulkStatusPlan(rows,ids,'ACTIVE').map(campaignSelectionKey),['11:2','11:4','22:1']);
 assert.deepEqual(bulkStatusPlan(rows,ids,'PAUSED').map(campaignSelectionKey),['11:1']);
 assert.deepEqual(bulkStatusPlan(rows,ids,'DELETE'),[]);
});
test('batch executes sequentially, respects pacing and stops at first unconfirmed result without retry',async()=>{
 let clock=0,active=0;const calls=[],progress=[],waits=[];
 const result=await executeCampaignStatusBatch({rows,nextStatus:'ACTIVE',employeeId:'a',now:()=>clock,wait:async ms=>{clock+=ms;waits.push(ms);},shouldContinue:()=>true,
   onProgress:p=>progress.push(p),send:async(command,r)=>{
    assert.equal(++active,1);calls.push(command);clock+=100;active--;
    if(r.id==='4')throw Error('Unconfirmed');
   }});
 assert.deepEqual(calls.map(c=>[c.campaignId,c.expectedStatus,c.nextStatus]),[['2','PAUSED','ACTIVE'],['4','PAUSED','ACTIVE']]);
 assert.deepEqual(waits,[2000]);assert.equal(result.confirmed,1);assert.equal(result.total,3);assert.equal(result.notSent,1);assert.equal(result.failure.row.id,'4');
 assert.equal(progress.at(-1).activeKey,'11:4');
});
test('cancellation or changed session stops before the next write',async()=>{
 let valid=true,commands=0;
 const result=await executeCampaignStatusBatch({rows,nextStatus:'ACTIVE',employeeId:'a',spacingMs:0,shouldContinue:()=>valid,onProgress:()=>{},send:async()=>{commands++;valid=false;}});
 assert.equal(commands,1);assert.equal(result.confirmed,1);assert.equal(result.notSent,2);assert.equal(result.stopped,true);assert.equal(result.failure,null);
});
test('Valley chart has no daily or weekly ranks, including tooltip and accessibility label, while other charts retain rank',async()=>{
 const server=await createServer({server:{middlewareMode:true,watch:null,ws:false},appType:'custom'});
 try{
   const {default:Chart}=await server.ssrLoadModule('/src/features/sales/components/SalesRevenueChart.jsx');
   const day={date:'2027-01-01',day:1,weekday:5,orders:7,revenueThb:1000,recorded:true};
   const props={weekGroups:[{rows:[day],startDate:day.date,endDate:day.date}],chartGuides:{scale:2000,averageThb:null,neededThb:null,neededLineThb:null},rankLabel:()=> '#17',weeklyRankLabel:()=> '#29',weeklyThb:()=>1000,adCosts:{days:new Map([[day.date,{ratio:.25}]])}};
   const valley=renderToStaticMarkup(React.createElement(Chart,{...props,valleyOnly:true,rankLabel:()=>{throw Error('Must not calculate rank');},weeklyRankLabel:()=>{throw Error('Must not calculate rank');}}));
   assert.doesNotMatch(valley,/sd-bar-rank-v1958|sd-chart-week-rank|Hạng:|#17|#29/);
   assert.match(valley,/sd-bar-orders-v1958/);assert.match(valley,/25,00%/);assert.match(valley,/Tuần 1/);
   const normal=renderToStaticMarkup(React.createElement(Chart,props));
   assert.match(normal,/sd-bar-rank-v1958/);assert.match(normal,/sd-chart-week-rank/);
 }finally{await server.close();}
});
test('mobile hides Excel and admin selection has accessible names and a real status action',()=>{
 const jsx=readFileSync(new URL('../components/ValleyCampaignDialog.jsx',import.meta.url),'utf8');
 const css=readFileSync(new URL('../components/ValleyCampaignDialog.css',import.meta.url),'utf8');
 assert.match(jsx,/aria-label="Chọn tất cả Camp có thể chỉnh sửa trên trang này"/);
 assert.match(jsx,/Boolean\(event.nativeEvent.shiftKey\)/);
 assert.match(jsx,/onClick=\{\(\)=>requestBulk\('ACTIVE'\)\}/);
 assert.match(jsx,/onClick=\{\(\)=>requestBulk\('PAUSED'\)\}/);
 assert.match(css,/@media\(max-width:767px\)\{\s*[^}]*vcd-export-excel\{display:none!important\}/);
});
