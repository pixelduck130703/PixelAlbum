import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeEmployeeRoster, eligibleEmployees, rankingRowsForEmployees } from '../models/employeeCoverage.js';
import { dailyRanksFromReport } from '../models/dailyRankFromReport.js';
import { scopedWeeklyRanks, combineConvertedReports } from '../../sale/scopedSaleModel.js';
import { createServer } from 'vite';
import { readFileSync } from 'node:fs';
import postcss from 'postcss';
const oldName='Nhân viên ngoài danh sách (missing)';
test('unknown report ID remains eligible and ranked; declared inactive marketers visible; warehouse scope stays isolated',()=>{
 const people=[{id:'declared',name:'Marketing zero',isMarketing:true},{id:'sale',name:'Sale person'}];
 const report={rows:[{employeeId:'missing',name:oldName,orders:2,revenueThb:120},{employeeId:'__unassigned__',name:'Chưa phân công',orders:3,revenueThb:999}],employeeDaily:[{employeeId:'missing',date:'2025-01-01',orders:2,revenueThb:120}],updatedAt:'2025-01-03'};
 const merged=mergeEmployeeRoster(people,report.rows);
 const eligible=eligibleEmployees(merged,report.rows,[],[],true);
 assert.deepEqual(new Set(eligible.map(p=>p.id)),new Set(['declared','missing']));
 assert.equal(rankingRowsForEmployees(report,eligible)[0].revenueThb,120);
 assert.equal(rankingRowsForEmployees(null,eligible).length,0);
 assert.equal(dailyRanksFromReport(report,'missing')['2025-01-01'],1);
 assert.equal(scopedWeeklyRanks(report,'missing','marketing')['2024-12-30'],1);
 const resolved={...report,rows:[{...report.rows[0],name:'THAO MKT BBG'}]};
 const scoped=combineConvertedReports([resolved,{...report,rows:[report.rows[0]]}]);
 assert.equal(scoped.rows[0].name,'THAO MKT BBG');
 assert.equal(scoped.rows[0].revenueThb,240);
 const scopedPeople=mergeEmployeeRoster([{id:'missing',name:oldName}],resolved.rows.concat({employeeId:'foreign',name:'Other'}),false);
 assert.deepEqual(scopedPeople.map(p=>[p.id,p.name]),[['missing','THAO MKT BBG']]);
});
test('actual frontend adapters keep full monthly marketer roster and real rows for all, scoped systems, goals and daily views',async()=>{
 const server=await createServer({server:{middlewareMode:true,watch:null,ws:false},appType:'custom'});
 const storage=globalThis.localStorage;
 try {
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>null}});
  const {default:api}=await server.ssrLoadModule('/src/services/api.js');
  const calls=[];
  api.defaults.adapter=async config=>{
   calls.push(config.url);
   const {start,end,role,warehouseId,successStatus,successRecord}=config.params;
   let data;
   if(config.url==='/sales/employees')data={success:true,warehouseId:'',filterBy:'all',employees:[{id:'declared',name:'Declared',isMarketing:true},{id:'other',name:'Other'}]};
   else {
    assert.equal(config.url,'/sales/sale-report');assert.equal(role,'marketer');
    const row={employeeId:'report-only',name:'THAO MKT BBG',orders:2,revenueThb:100,salesThb:115};
    const rows=warehouseId==='other-warehouse'?[]:[row];
    data={success:true,start,end,role,warehouseId,successStatus,successRecord,rows,daily:rows.map(x=>({...x,date:start})),employeeDaily:rows.map(x=>({...x,date:start})),totals:{orders:rows.length*2,revenueThb:rows.length*100},updatedAt:'2025-01-02T00:00:00Z'};
   }
   return {status:200,statusText:'OK',headers:{},config,data};
  };
  const {fetchMarketingGoalEmployees,fetchMarketingRealSalesEmployees,fetchMarketingRealSalesRanking,fetchMarketingRealSalesDaily}=await server.ssrLoadModule('/src/features/sales/realSalesAdapter.js');
  const all=await fetchMarketingRealSalesEmployees('','2025-01');
  assert.ok(all.some(x=>x.id==='report-only'&&x.isMarketing));assert.ok(all.some(x=>x.id==='declared'&&x.isMarketing));
  const goals=await fetchMarketingGoalEmployees('','2025-01');assert.ok(goals.items.some(x=>x.id==='report-only'));assert.equal(goals.reportIncomplete,false);
  const scoped=await fetchMarketingRealSalesEmployees(['bbg','other-warehouse'],'2025-01');
  assert.deepEqual(scoped.map(p=>p.id),['report-only']);
  const ranking=await fetchMarketingRealSalesRanking('2025-01-01','2025-01-31',undefined,'');
  assert.equal(ranking.rows[0].revenueThb,115);
  const daily=await fetchMarketingRealSalesDaily('2025-01','report-only');
  assert.equal(daily.rows[0].revenueThb,115);
  assert.equal(daily.dailyRanks['2025-01-01'],1);
  assert.equal(calls.filter(x=>x==='/sales/sale-report').length,3,'one all-shop report plus two scoped warehouses, cached');
 }finally{
  await server.close();
  if(storage===undefined)delete globalThis.localStorage;
  else Object.defineProperty(globalThis,'localStorage',{configurable:true,value:storage});
 }
});
test('larger high contrast popup stays centered and mobile responsive',()=>{
 const css=postcss.parse(readFileSync('src/features/app-update/AppUpdateNotice.css','utf8'));
 const decl=(root,selector,prop)=>root.nodes.find(x=>x.selector===selector).nodes.find(x=>x.prop===prop).value;
 assert.match(decl(css,'.pa-update-card','width'),/600px/);
 assert.equal(decl(css,'.pa-update-card','transform'),'translate(-50%, -50%)');
 assert.match(decl(css,'.pa-update-card','border'),/#f59e0b/);
 assert.match(decl(css,'.pa-update-header','background'),/#ffb52e/);
 assert.equal(decl(css,'.pa-update-header strong','font-size'),'26px');
 assert.equal(decl(css,'.pa-update-actions button','min-height'),'54px');
 const mobile=css.nodes.find(x=>x.params==='(max-width: 600px)');
 assert.match(decl(mobile,'.pa-update-card','width'),/100vw - 24px/);
 assert.equal(decl(mobile,'.pa-update-header strong','font-size'),'22px');
});
