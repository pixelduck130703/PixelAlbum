import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const ROOT=process.cwd();
const BACKUP=path.join(ROOT,'.pixelalbum-backups','v19-63');
const RECEIPT=path.join(BACKUP,'manifest.json');
const ALLOWED = [
  "src/App.jsx",
  "src/features/dashboard-shared/DashboardHeader.css",
  "src/features/dashboard-shared/DashboardHeader.jsx",
  "src/features/dashboard-shared/DashboardSystem.css",
  "src/features/dashboard-shared/DashboardSystem.jsx",
  "src/features/dashboard-shared/systemScope.js",
  "src/features/goals/GoalsDashboard.jsx",
  "src/features/sale/SaleTargetManager.jsx",
  "src/features/sale/saleMarketingAdapter.js",
  "src/features/sale/saleMarketingModel.js",
  "src/features/sale/scopedSaleModel.js",
  "src/features/sale/scopedSaleReport.js",
  "src/features/sale/tests/saleMarketingModel.test.js",
  "src/features/sales/SalesDashboard.css",
  "src/features/sales/SalesDashboard.jsx",
  "src/features/sales/components/DayOrdersDrawer.jsx",
  "src/features/sales/components/EmployeeOrdersDrawer.jsx",
  "src/features/sales/components/EmployeeSearch.jsx",
  "src/features/sales/components/EmployeeTargetManager.jsx",
  "src/features/sales/components/SalesRanking.jsx",
  "src/features/sales/models/employeeCoverage.js",
  "src/features/sales/realSalesAdapter.js",
  "src/features/sales/tests/employeeCoverage.test.js",
  "src/features/sales/tests/systemScope.test.js",
  "src/features/sales/weeklyRanksService.js",
  "src/features/warehouse/WarehouseDashboard.jsx"
];
const read=p=>fs.readFileSync(p);
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
function check(ok,msg){if(!ok)throw new Error(msg);}
function write(dest,data){
 const temp=dest+'.v1963-remove-'+crypto.randomUUID()+'.tmp';
 try{fs.writeFileSync(temp,data,{flag:'wx'});fs.renameSync(temp,dest)}
 finally{if(fs.existsSync(temp))fs.rmSync(temp)}
}
try{
 check(process.argv.slice(2).every(x=>x==='--check'),'Dùng --check hoặc không truyền tham số.');
 check(fs.existsSync(path.join(ROOT,'package.json')) && fs.existsSync(RECEIPT),'Chạy tại project birthday-search đã cài V19.63.');
 const m=JSON.parse(read(RECEIPT).toString('utf8'));
 check(m.version==='19.63' && m.entries.length===ALLOWED.length && ALLOWED.every(p=>m.entries.filter(e=>e.path===p).length===1),'Manifest rollback không hợp lệ.');
 const plan=m.entries.map(entry=>{
   const dest=path.join(ROOT,entry.path);
   check(fs.existsSync(dest),'Thiếu file: '+entry.path);
   const current=read(dest);
   check(sha(current)===entry.installedSha256,'File đã được chỉnh sau V19.63; dừng để không mất sửa đổi: '+entry.path);
   const before=entry.originalSha256===null?null:read(path.join(BACKUP,'before',entry.path));
   check(before===null||sha(before)===entry.originalSha256,'Backup sai checksum: '+entry.path);
   return {dest,current,before,path:entry.path};
 });
 if(process.argv.includes('--check')){console.log('PASS: đủ backup và an toàn để hoàn nguyên V19.63. Chưa sửa file nào.');process.exit(0);}
 const changed=[];
 try{
   for(const entry of plan){
     if(entry.before!==null)write(entry.dest,entry.before);else fs.rmSync(entry.dest);
     changed.push(entry);
   }
   for(const entry of plan)check(entry.before===null?!fs.existsSync(entry.dest):sha(read(entry.dest))===sha(entry.before),'Xác minh rollback thất bại: '+entry.path);
   fs.renameSync(BACKUP,BACKUP+'-restored-'+Date.now());
 }catch(error){
   for(const entry of changed.reverse())write(entry.dest,entry.current);
   throw error;
 }
 console.log('PASS: đã khôi phục chính xác trạng thái trước khi cài V19.63. Backup được lưu trong .pixelalbum-backups.');
 console.log('Hãy chạy npm run build rồi npm run dev để kiểm tra.');
}catch(error){console.error('LỖI: '+error.message);process.exitCode=1;}
