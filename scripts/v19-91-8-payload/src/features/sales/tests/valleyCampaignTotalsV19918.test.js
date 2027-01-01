import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {campaignMetrics,campaignTotals,campaignExcelTotal,campaignCoverageLabel,campaignStatusTotals} from '../models/valleyCampaignModel.js';
const row={id:'1',accountId:'11',name:'HUNG',currency:'VND',spend:100000,impressions:1000,clicks:50,messages:2,comments:3,purchases:1,results:[],budget:{type:'daily',amount:62000},kind:'scale',status:'ACTIVE'};
test('null measurements do not erase known totals or silently turn into zero; matched-weight ratios',()=>{
 const rows=campaignMetrics([row,{...row,id:'2',spend:200000,impressions:2000,clicks:10,messages:1,comments:0,purchases:2},{...row,id:'3',spend:200,impressions:100,clicks:null,messages:null,comments:null,purchases:null,budget:null,status:'PAUSED'},{...row,id:'4',spend:0,impressions:null,clicks:null,messages:null,comments:null,purchases:null,budget:null,status:null}],750,3);
 const t=campaignTotals(rows);
 assert.equal(t.base,300200);assert.equal(Math.round(t.cost),309206);
 assert.equal(t.data,6);assert.equal(t.purchases,3);assert.equal(t.priceData,309000/6);
 assert.equal(t.cpc,300000/60);assert.equal(t.ctr,60/3000);assert.equal(t.cpm,300200*1000/3100);
 assert.deepEqual(t.coverage.data,{known:2,total:4});assert.deepEqual(t.coverage.ctr,{known:2,total:4});assert.deepEqual(t.coverage.cpm,{known:3,total:4});
 assert.match(campaignCoverageLabel(t,'data'),/2\/4/);assert.equal(campaignCoverageLabel(t,'base'),'');
 assert.equal(t.budget.daily,124000);assert.equal(t.budgetVnd,124000);
 assert.deepEqual(campaignStatusTotals(t),['2 hoạt động','1 đã tắt','1 khác/chưa rõ']);
 const excel=campaignExcelTotal(t);assert.equal(excel.data,6);assert.equal(excel.purchases,3);assert.equal(excel.budget,124000);
 assert.equal(t.cpds,null);
});
test('all missing remains dash/null, true zeros are zero, empty filter returns zero count',()=>{
 const unknown=campaignMetrics([{...row,messages:null,comments:null,purchases:null,clicks:null,impressions:null,budget:null}],750,3);
 const t=campaignTotals(unknown);assert.equal(t.data,null);assert.equal(t.purchases,null);assert.equal(t.cpc,null);assert.equal(t.budgetVnd,null);
 assert.equal(t.coverage.data.known,0);
 const zero=campaignTotals(campaignMetrics([{...row,messages:0,comments:0,purchases:0,spend:0,clicks:0,impressions:0}],750,3));
 assert.equal(zero.data,0);assert.equal(zero.purchases,0);assert.equal(zero.priceData,null);assert.equal(campaignCoverageLabel(zero,'data'),'');
 assert.equal(campaignTotals([]).data,0);assert.equal(campaignTotals([]).cost,0);
});
test('daily and lifetime budget totals are separate with currency conversion, never combined',()=>{
 const rows=campaignMetrics([row,{...row,id:'2',currency:'THB',budget:{type:'lifetime',amount:100}}],750,3);
 const t=campaignTotals(rows);assert.deepEqual(t.budget,{daily:62000,lifetime:75000});assert.equal(t.budgetVnd,null);
 assert.equal(campaignExcelTotal(t).budget,'62.000 đ/ngày; 75.000 đ/trọn đời');
});
test('fullscreen portal preserves table component, fixed controls, coverage notes and escape handling',()=>{
 const component=fs.readFileSync(new URL('../components/ValleyCampaignDialog.jsx',import.meta.url),'utf8');
 const css=fs.readFileSync(new URL('../components/ValleyCampaignDialog.css',import.meta.url),'utf8');
 assert.ok(component.includes('createPortal(<div className="sd-root vcd-fullscreen-shell"'));
 assert.ok(component.includes("document.body.style.overflow='hidden'"));
 assert.ok(component.includes("e.key==='Escape'"));
 assert.ok(component.includes("campaignCoverageLabel(totals,key)"));
 assert.ok(component.includes('total.getCell(key).note'));
 assert.ok(css.includes('height:48px;min-height:48px;max-height:48px'));
});
