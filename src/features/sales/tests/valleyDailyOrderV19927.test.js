import test from 'node:test';
import assert from 'node:assert/strict';
import {VALLEY_DAILY_CSV_HEADERS,valleyDailyCsvRow} from '../models/valleyAdCostModel.js';
test('CSV mirrors all ten visible columns and preserves auxiliary cost and fee fields',()=>{
 assert.deepEqual(VALLEY_DAILY_CSV_HEADERS,['Ngày','CP NHÂN gồm phí (VND)','CP TEST gồm phí (VND)','CPQC gồm phí (VND)','DATA','Số đơn','Doanh số THB','Doanh số VND','TLC (%)','CP/DS (%)','Chi phí Facebook VND','Phí quảng cáo VND']);
 const r={date:'2027-01-01',orders:14,revenueThb:12541,recorded:true};
 const a={scale:3755018,test:0,total:3755018,data:274,ratio:0.3992,base:3645648,fee:109370};
 assert.deepEqual(valleyDailyCsvRow(r,a,750),['2027-01-01',3755018,0,3755018,274,14,12541,9405750,'5.11','39.92',3645648,109370]);
 assert.deepEqual(valleyDailyCsvRow({date:'2027-01-02'},undefined,750),['2027-01-02','','','','','','','','','','','']);
 assert.deepEqual(valleyDailyCsvRow({date:'2027-01-01',orders:0,revenueThb:0,recorded:true},{scale:0,test:0,total:0,data:0,base:0,fee:0,ratio:null},750),['2027-01-01',0,0,0,0,0,0,0,'','',0,0]);
});
