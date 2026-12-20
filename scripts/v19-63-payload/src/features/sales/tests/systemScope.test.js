import test from 'node:test';
import assert from 'node:assert/strict';
import {SYSTEMS,resolveSystemWarehouseIds,systemWarehouseOptions,systemWarehouseChoice,orderInScope,scopedTemporaryEmployeeId} from '../../dashboard-shared/systemScope.js';
import {combineConvertedReports,scopedWeeklyRanks,loadScopedReportSet} from '../../sale/scopedSaleModel.js';
import {convertSaleReport,saleRankingWithTargets} from '../../sale/saleMarketingModel.js';
import {dailyRanksFromReport} from '../models/dailyRankFromReport.js';
const warehouses=Object.values(SYSTEMS).flat().map((name,i)=>({name,id:'warehouse-'+i}));
test('11 unique confirmed warehouse names; NTN 6 and VINNY 5',()=>{
 assert.equal(warehouses.length,11);assert.equal(new Set(warehouses.map(w=>w.name)).size,11);
 assert.equal(systemWarehouseOptions(warehouses,'NTN').length,6);
 assert.equal(systemWarehouseOptions(warehouses,'VINNY').length,5);
 assert.equal(systemWarehouseOptions(warehouses,'all').length,11);
 assert.equal(resolveSystemWarehouseIds(warehouses,'all'),undefined);
 assert.equal(resolveSystemWarehouseIds(warehouses,'VINNY').length,5);
 assert.equal(resolveSystemWarehouseIds(warehouses,'NTN').length,6);
 assert.equal(systemWarehouseChoice(warehouses[0].id,systemWarehouseOptions(warehouses,'VINNY')),'');
});
test('unknown, missing, duplicate warehouse mapping fails closed',()=>{
 assert.equal(resolveSystemWarehouseIds(warehouses.slice(1),'NTN'),null);
 assert.equal(resolveSystemWarehouseIds([...warehouses,{name:'FELIX',id:'duplicate'}],'NTN'),null);
 assert.equal(resolveSystemWarehouseIds(warehouses,'bad'),null);
});
const report=(rows,day='2026-12-07')=>convertSaleReport({rows:rows.map(([employeeId,name,orders,salesThb])=>({employeeId,name,orders,salesThb})),employeeDaily:rows.map(([employeeId,name,orders,salesThb])=>({employeeId,date:day,orders,salesThb})),updatedAt:'2026-12-20T00:00:00.000Z'});
test('same employee across warehouses sums only real sales and counts once by ID/day',()=>{
 const a=report([['a','THAO MKT BBG',2,123.45],['b','B',4,700]]);
 const b=report([['a','THAO MKT BBG',3,876.55],['c','C',1,500]]);
 const merged=combineConvertedReports([a,b]);
 assert.equal(merged.rows.length,3);
 assert.equal(merged.rows[0].employeeId,'a');
 assert.equal(merged.rows[0].revenueThb,1000);
 assert.equal(merged.rows[0].orders,5);
 assert.equal(merged.employeeDaily.find(r=>r.employeeId==='a').revenueThb,1000);
 assert.deepEqual(dailyRanksFromReport(merged,'a'),{'2026-12-07':1});
 assert.deepEqual(scopedWeeklyRanks(merged,'a','marketing'),{'2026-12-07':1});
 const target=saleRankingWithTargets(merged,{'a:2026-12':7000000},'2026-12');
 assert.equal(target[0].targetVnd,7000000);
});
test('same week across dates uses original actual sales, not daily rank or targets',()=>{
 const a=report([['a','A',1,100],['b','B',1,90]]);
 const b=report([['a','A',1,-50],['b','B',1,300]],'2026-12-13');
 assert.deepEqual(scopedWeeklyRanks(combineConvertedReports([a,b]),'b','marketing'),{'2026-12-07':1});
});
test('invalid and incomplete reports fail rather than generate zero',()=>{
 assert.throws(()=>combineConvertedReports([]));
 assert.throws(()=>report([['a','A',1,null]]));
});
test('order scope excludes unknown and other warehouse, all keeps them; temporary revenue stays distinct',()=>{
 const ids=resolveSystemWarehouseIds(warehouses,'NTN');
 assert.equal(orderInScope({warehouseId:warehouses[0].id},ids),true);
 assert.equal(orderInScope({warehouseId:warehouses.at(-1).id},ids),false);
 assert.equal(orderInScope({warehouseId:''},ids),false);
 assert.equal(orderInScope({warehouseId:''},undefined),true);
 assert.equal(scopedTemporaryEmployeeId('id',false,'all'),'id');
 assert.equal(scopedTemporaryEmployeeId('id',true,'all'),'sale-assign-id');
 assert.notEqual(scopedTemporaryEmployeeId('id',true,'NTN'),scopedTemporaryEmployeeId('id',true,'VINNY'));
});

test('scope loads each exact ID once, never falls back to whole shop, rejects any failing warehouse',async()=>{
 const ids=['ntn-a','ntn-b','ntn-a'];const requests=[];
 const result=await loadScopedReportSet(ids,id=>{requests.push(id);return Promise.resolve(report([['a','A',1,100]]));});
 assert.deepEqual(requests,['ntn-a','ntn-b']);
 assert.equal(result.rows[0].revenueThb,200);
 await assert.rejects(loadScopedReportSet([],()=>assert.fail('Must not query')));
 await assert.rejects(loadScopedReportSet(ids,id=>id==='ntn-b'?Promise.reject(new Error('API failed')):Promise.resolve(report([['a','A',1,100]]))),/API failed/);
});
