import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
import {campaignMetrics,campaignTotals} from '../models/valleyCampaignModel.js';

const mainSource=()=>readFileSync(new URL('../components/ValleyCampaignDialog.jsx',import.meta.url),'utf8');

test('mobile cards use the same filtered campaign rows, edit controls and total as the full table',()=>{
  const main=readFileSync(new URL('../components/ValleyCampaignDialog.jsx',import.meta.url),'utf8');
  const css=readFileSync(new URL('../components/ValleyCampaignMobile.css',import.meta.url),'utf8');
  assert.match(main,/compactMobile=mobile&&!expanded/);
  assert.match(main,/MobileCampaignList rows=\{visibleRows\} selectedSet=\{selectedSet\}/);
  assert.match(main,/MobileCampaignTotal count=\{filtered.length\} renderTotal=\{key=>totalCell\(dayTotals,key,filtered.length\)\}/);
  assert.match(main,/const dayTotals=useMemo\(\(\)=>campaignTotals\(filtered\),\[filtered\]\)/);
  assert.match(main,/openEdit\(r,'status'\)/);
  assert.match(main,/onBudget=\{canControl&&!controlLocked\?row=>openEdit\(row,'budget'\)/);
  assert.match(main,/showMobileBulk&&createPortal\(<div className="vcd-mobile-bulk-bar"/);
  assert.match(main,/inert=\{bulkBusy\|\|undefined\}/);
  assert.match(css,/@media\(max-width:767px\)/);
  assert.match(css,/\.vcd-mobile-bulk-bar\{position:fixed/);
  assert.match(css,/\.vcd-mobile-metrics\{[^}]*repeat\(3,minmax\(0,1fr\)\)/);
});

test('mobile render shows six primary metrics and all secondary metrics, respects unknown and selected data, keeps a single day total',async()=>{
  const server=await createServer({server:{middlewareMode:true,watch:null,ws:false},appType:'custom'});
  try{
    const {MobileCampaignList,MobileCampaignTotal}=await server.ssrLoadModule('/src/features/sales/components/ValleyCampaignMobile.jsx');
    const rows=campaignMetrics([
      {id:'1',accountId:'11',name:'HUNG TEST',kind:'scale',status:'ACTIVE',configuredStatus:'ACTIVE',currency:'VND',spend:100000,messages:2,comments:3,purchases:1,impressions:100,clicks:10,budget:{type:'daily',amount:62000},pancakeRevenueThb:1000,results:[]},
      {id:'2',accountId:'11',name:'HUNG UNKNOWN',kind:'scale',status:'PAUSED',configuredStatus:'PAUSED',currency:'VND',spend:0,messages:null,comments:null,purchases:null,impressions:null,clicks:null,budget:null,pancakeRevenueThb:null,results:[]}
    ],750,3);
    const renderCell=(row,k)=>k==='name'?row.name:k==='status'?row.distribution.label:k==='budget'?row.budgetVnd??'—':row[k]??'—';
    const markup=renderToStaticMarkup(React.createElement(MobileCampaignList,{rows,selectedSet:new Set(['11:1']),accountMap:new Map([['11',{name:'VALLEY'}]]),renderCell,renderSelect:r=>React.createElement('input',{type:'checkbox',defaultChecked:r.id==='1'}),renderSelectAll:()=>React.createElement('input',{type:'checkbox'}),renderSwitch:r=>React.createElement('button',{role:'switch','aria-checked':r.configuredStatus==='ACTIVE'},'Status'),canControl:true}));
    assert.match(markup,/data-campaign-key="11:1" class="vcd-mobile-camp is-selected"/);
    assert.match(markup,/data-campaign-key="11:2" class="vcd-mobile-camp"/);
    const primary=markup.slice(markup.indexOf('vcd-mobile-metrics'),markup.indexOf('vcd-mobile-extra'));
    assert.deepEqual([...primary.matchAll(/data-metric="([^"]+)"/g)].map(m=>m[1]),['cost','budget','data','priceData','purchases','cpds']);
    for(const k of ['base','cpc','ctr','cpm'])assert.match(markup,new RegExp('data-metric="'+k+'"'));
    assert.match(markup,/Camp ID: 2/);
    assert.match(markup,/data-metric="data"><dt>DATA<\/dt><dd>—<\/dd>/);
    const totals=campaignTotals(rows);
    const totalMarkup=renderToStaticMarkup(React.createElement(MobileCampaignTotal,{count:rows.length,renderTotal:k=>k==='budget'?totals.budgetVnd??'—':totals[k]??'—',statusLines:['1 hoạt động','1 đã tắt'],}));
    assert.equal((totalMarkup.match(/TỔNG NGÀY/g)||[]).length,1);
    assert.match(totalMarkup,/2 Camp/);
    const totalPrimary=totalMarkup.slice(totalMarkup.indexOf('vcd-mobile-metrics'),totalMarkup.indexOf('vcd-mobile-extra'));
    assert.deepEqual([...totalPrimary.matchAll(/data-metric="([^"]+)"/g)].map(m=>m[1]),['cost','purchases','cpds']);
    assert.match(totalMarkup.slice(totalMarkup.indexOf('vcd-mobile-extra')), /data-metric="data"/);
    assert.doesNotMatch(totalMarkup.slice(totalMarkup.indexOf('vcd-mobile-extra')), /data-metric="purchases"/);
    assert.doesNotMatch(totalMarkup,/Chỉ cộng|Số liệu hiện có/);
    assert.match(mainSource(),/hideDailyBudgetLabel=\{mobile\}/);
    assert.match(mainSource(),/!hideDailyBudgetLabel\|\|r.budget.type!=='daily'/);
    assert.match(mainSource(),/campaignCoverageLabel\(t,k\)/);
    assert.match(totalMarkup,/data-metric="cost"><dt>TCT \+ P<\/dt><dd>103000<\/dd>/);
  }finally{await server.close();}
});
