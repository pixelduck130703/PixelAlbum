import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const ROOT=process.cwd();
const BACKUP=path.join(ROOT,'.pixelalbum-backups','v19-91-24');
const RECEIPT=path.join(BACKUP,'manifest.json');
const ALLOWED = [
  "server/services/valleySettingsSnapshot.js",
  "server/services/valleyAdSettings.js",
  "server/services/valleyAdReport.js",
  "server/services/valleyCampaignDetails.js",
  "server/services/valleyAdConnection.js",
  "server/services/valleyCampaignControl.js",
  "server/routes/valleyAdSettings.js",
  "server/tests/valleySettingsSnapshotV19934.test.js",
  "src/features/sales/models/valleySettingsBackup.js",
  "src/features/sales/hooks/useValleyAdReport.js",
  "src/features/sales/components/ValleyAdCost.jsx",
  "src/features/sales/components/ValleyAdSettings.jsx",
  "src/features/sales/components/ValleyCampaignDialog.jsx",
  "src/features/dashboard-shared/DashboardLoadingNotice.jsx",
  "src/features/dashboard-shared/DashboardLoadingNotice.css",
  "src/features/sales/SalesDashboard.jsx",
  "src/features/sales/components/SalesRanking.jsx",
  "src/features/warehouse/WarehouseDashboard.jsx",
  "src/features/sales/tests/dashboardLoadingV1984.test.js",
  "src/features/sales/tests/valleyPublicControlV19933.test.js",
  "src/features/sales/tests/valleyOfflineUIV19934.test.js",
  "src/features/app-update/releaseVersion.js"
];
const read=p=>fs.readFileSync(p);
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
function check(ok,msg){if(!ok)throw new Error(msg);}
function write(dest,data){
 const temp=dest+'.v19934-remove-'+crypto.randomUUID()+'.tmp';
 try{fs.writeFileSync(temp,data,{flag:'wx'});fs.renameSync(temp,dest)}
 finally{if(fs.existsSync(temp))fs.rmSync(temp)}
}
try{
 check(process.argv.slice(2).every(x=>x==='--check'),'Dùng --check hoặc không truyền tham số.');
 check(fs.existsSync(path.join(ROOT,'package.json')) && fs.existsSync(RECEIPT),'Chạy tại project birthday-search đã cài V19.91.24.');
 const m=JSON.parse(read(RECEIPT).toString('utf8'));
 check(m.version==='19.91.24' && m.entries.length===ALLOWED.length && ALLOWED.every(p=>m.entries.filter(e=>e.path===p).length===1),'Manifest rollback không hợp lệ.');
 const plan=m.entries.map(entry=>{
   const dest=path.join(ROOT,entry.path);
   check(fs.existsSync(dest),'Thiếu file: '+entry.path);
   const current=read(dest);
   check(sha(current)===entry.installedSha256,'File đã được chỉnh sau V19.91.24; dừng để không mất sửa đổi: '+entry.path);
   const before=entry.originalSha256===null?null:read(path.join(BACKUP,'before',entry.path));
   check(before===null||sha(before)===entry.originalSha256,'Backup sai checksum: '+entry.path);
   return {dest,current,before,path:entry.path};
 });
 if(process.argv.includes('--check')){console.log('PASS: đủ backup và an toàn để hoàn nguyên V19.91.24. Chưa sửa file nào.');process.exit(0);}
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
 console.log('PASS: đã khôi phục chính xác trạng thái trước khi cài V19.91.24. Backup được lưu trong .pixelalbum-backups.');
 console.log('Hãy chạy npm run build, khởi động lại backend và frontend (hoặc deploy lại cả hai). Không xóa bảng hay thiết lập đã lưu trong Supabase.');
}catch(error){console.error('LỖI: '+error.message);process.exitCode=1;}
