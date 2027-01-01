import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {campaignMetrics,campaignTotals,campaignExcelRow,campaignExcelTotal,sortCampaigns} from '../models/valleyCampaignModel.js';
import {valleyRatioTone} from '../models/valleyAdCostModel.js';
const row={id:'1',accountId:'11',name:'HUNG',currency:'VND',spend:100000,impressions:1000,clicks:20,messages:1,comments:1,purchases:10,results:[],budget:null,kind:'scale',status:'ACTIVE',pancakeRevenueThb:1000};
test('Pancake THB always converted by rate; fees included, zero or missing revenue never fabricated',()=>{
 const r=campaignMetrics([row,{...row,id:'2',currency:'THB',spend:100,pancakeRevenueThb:500},{...row,id:'3',spend:20000,pancakeRevenueThb:0},{...row,id:'4',pancakeRevenueThb:null}],750,3);
 assert.equal(r[0].cpds,103000/750000);assert.equal(r[1].cpds,77250/375000);
 assert.equal(r[2].cpds,null);assert.equal(r[3].cpds,null);
 const t=campaignTotals(r);
 assert.equal(t.cpds,(103000+77250+20600)/(750000+375000));
 assert.deepEqual(t.coverage.cpds,{known:3,total:4});
 assert.equal(campaignExcelRow(r[0]).cpds,r[0].cpds);assert.equal(campaignExcelTotal(t).cpds,t.cpds);
 assert.deepEqual(sortCampaigns(r,'cpds','desc').map(x=>x.id),['2','1','3','4']);
});
test('ratio colors match main table and date picker no trailing arrow',()=>{
 assert.deepEqual([.2099,.21,.26,.30].map(valleyRatioTone),['green','yellow','red','purple']);
 const s=fs.readFileSync(new URL('../components/ValleyCampaignDatePicker.jsx',import.meta.url),'utf8');
 assert.ok(!s.includes('⌄'));
 const dialog=fs.readFileSync(new URL('../components/ValleyCampaignDialog.jsx',import.meta.url),'utf8');
 assert.ok(dialog.includes("pancake:'1'"));assert.ok(dialog.includes("sheet.getColumn('cpds').numFmt='0.00%'"));
 assert.ok(dialog.includes('tiền hàng Pancake theo ID Camp'));
});
