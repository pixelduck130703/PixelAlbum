import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {calculateValleyAdCosts,validateValleyAdReport,VALLEY_DAILY_CSV_HEADERS,valleyDailyCsvRow} from '../models/valleyAdCostModel.js';
const report={success:true,employeeId:'a',month:'2027-01',configured:true,feePercent:3,start:'2027-01-01',end:'2027-01-02',accountCount:2,matchedCampaigns:2,updatedAt:'2027-01-02T08:00:00Z',days:[{date:'2027-01-01',testVnd:100,scaleVnd:200,testThb:0,scaleThb:0,data:15},{date:'2027-01-02',testVnd:0,scaleVnd:0,testThb:10,scaleThb:0,data:0}]};
test('DATA daily/monthly is a count not multiplied by exchange rate or fee; future absent',()=>{
 const validated=validateValleyAdReport(report,'a','2027-01','2027-01-02');
 const a=calculateValleyAdCosts(validated,750,[],false),b=calculateValleyAdCosts(validated,780,[],false);
 assert.deepEqual([...a.days.values()].map(d=>d.data),[15,0]);assert.equal(a.totals.data,15);assert.equal(b.totals.data,15);assert.equal(a.days.get('2027-01-03'),undefined);
 const missing={...report,days:[report.days[0],{...report.days[1],data:null}]};
 assert.equal(calculateValleyAdCosts(missing,750,[],false).totals.data,null);
 assert.throws(()=>validateValleyAdReport({...report,days:[{...report.days[0],data:-1},report.days[1]]},'a','2027-01','2027-01-02'));
});
test('DATA is in the daily CSV; activate immediately only, with guarded request and confirmed metadata; remove activation confirmation',()=>{
 const source=readFileSync(new URL('../SalesDashboard.jsx',import.meta.url),'utf8'),camp=readFileSync(new URL('../components/ValleyCampaignDialog.jsx',import.meta.url),'utf8'),dialog=readFileSync(new URL('../components/ValleyCampaignEditDialog.jsx',import.meta.url),'utf8');
 assert.equal(VALLEY_DAILY_CSV_HEADERS[4],'DATA');assert.equal(valleyDailyCsvRow({date:'2027-01-01'},{data:15},750)[4],15);assert.ok(source.includes('valleyDailyCsvRow(r,adsCosts?.days.get(r.date),rate)'));
 assert.match(camp,/action==='status'&&row.configuredStatus==='PAUSED'/);
 assert.match(camp,/saveEdit\(campaignCommand\(selected\),selected\)/);
 assert.match(camp,/confirmedMetadata\(data,selected.row\)/);
 assert.doesNotMatch(dialog,/Xác nhận bật/);assert.match(dialog,/Xác nhận tắt/);assert.match(dialog,/Lưu ngân sách/);
});
