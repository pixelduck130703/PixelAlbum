import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = process.cwd();
const PAYLOAD = path.join(path.dirname(fileURLToPath(import.meta.url)), 'v19-77-payload');
const BACKUP = path.join(ROOT, '.pixelalbum-backups', 'v19-77');
const RECEIPT = path.join(BACKUP, 'manifest.json');
const ALLOWED = [
  "server/routes/salesTargets.js",
  "server/scripts/audit-marketing-v19-77.js",
  "server/services/marketingIdentity.js",
  "server/services/pancakeSales.js",
  "server/services/saleReport.js",
  "server/tests/marketingCoverageV1977.test.js",
  "server/tests/pancakeSales.test.js",
  "server/tests/salesRanking.test.js",
  "src/features/app-update/AppUpdateNotice.css",
  "src/features/app-update/releaseVersion.js",
  "src/features/goals/GoalsDashboard.jsx",
  "src/features/sale/scopedSaleModel.js",
  "src/features/sale/scopedSaleReport.js",
  "src/features/sales/SalesDashboard.jsx",
  "src/features/sales/components/EmployeeSearch.jsx",
  "src/features/sales/components/EmployeeTargetManager.jsx",
  "src/features/sales/components/SalesRanking.jsx",
  "src/features/sales/models/dailyRankFromReport.js",
  "src/features/sales/models/employeeCoverage.js",
  "src/features/sales/realSalesAdapter.js",
  "src/features/sales/tests/dailyRankFromReport.test.js",
  "src/features/sales/tests/employeeCoverage.test.js",
  "src/features/sales/tests/marketingCoverageV1977.test.js"
];
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const normalized = bytes => Buffer.from(bytes.toString('utf8').replace(/\r\n/g,'\n'));
const normalizedSha = bytes => sha(normalized(bytes));
const read = p => fs.readFileSync(p);
const json = p => JSON.parse(read(p).toString('utf8'));
function check(ok, msg) { if (!ok) throw new Error(msg); }
function atomicWrite(dest, data) {
  fs.mkdirSync(path.dirname(dest), {recursive:true});
  const temp = dest + '.v1977-' + crypto.randomUUID() + '.tmp';
  try { fs.writeFileSync(temp, data, {flag:'wx'}); fs.renameSync(temp, dest); }
  finally { if (fs.existsSync(temp)) fs.rmSync(temp); }
}
function runNode(args) {
  const result=spawnSync(process.execPath,args,{cwd:ROOT,stdio:'inherit',env:process.env});
  check(!result.error && result.status===0,'Kiểm tra Node thất bại: '+args.join(' '));
}
function getManifest() {
  check(fs.existsSync(path.join(ROOT,'package.json')), 'Hãy chạy ở thư mục gốc birthday-search.');
  const pkg=json(path.join(ROOT,'package.json'));
  check(pkg.name==='birthday-search' && pkg.scripts?.build, 'Không đúng project React/Vite PixelAlbum.');
  const manifest=json(path.join(PAYLOAD,'manifest.json'));
  check(manifest.version==='19.77' && manifest.entries.length===ALLOWED.length &&
    ALLOWED.every(rel=>manifest.entries.filter(item=>item.path===rel).length===1), 'Manifest payload không hợp lệ.');
  for(const entry of manifest.entries) {
    const target=path.join(PAYLOAD,entry.path);
    check(fs.existsSync(target) && normalizedSha(read(target))===entry.afterSha256,'Payload sai checksum: '+entry.path);
  }
  return manifest;
}
function verifyInstalled(manifest, test=true) {
  check(fs.existsSync(RECEIPT), 'Chưa cài V19.77 hoặc không tìm thấy manifest backup.');
  const installed=json(RECEIPT);
  check(installed.version==='19.77' && installed.entries.length===ALLOWED.length, 'Manifest backup không hợp lệ.');
  for(const entry of manifest.entries){
    const saved=installed.entries.find(item=>item.path===entry.path);
    const dest=path.join(ROOT,entry.path);
    check(saved && fs.existsSync(dest) && sha(read(dest))===saved.installedSha256 &&
      normalizedSha(read(dest))===entry.afterSha256,'File đã thay đổi hoặc thiếu: '+entry.path);
    if(saved.originalSha256!==null){
      const before=path.join(BACKUP,'before',entry.path);
      check(fs.existsSync(before) && sha(read(before))===saved.originalSha256 &&
        entry.beforeSha256.includes(normalizedSha(read(before))),'Backup không hợp lệ: '+entry.path);
    } else check(entry.beforeSha256.includes(null),'Backup thiếu source gốc: '+entry.path);
    console.log('PASS: '+entry.path);
  }
  if(test) {
    for(const rel of ALLOWED.filter(x=>/\.(js|mjs)$/.test(x))) runNode(['--check',rel]);
    runNode(["--test", "--test-concurrency=4", "server/tests/marketingCoverageV1977.test.js", "server/tests/saleReport.test.js", "server/tests/salesTargets.test.js", "server/tests/pancakeSales.test.js", "server/tests/neonOfflineIntegration.test.js", "server/tests/salesRanking.test.js"]);
    runNode(["--test", "--test-concurrency=4", "src/features/sales/tests/marketingCoverageV1977.test.js", "src/features/sales/tests/employeeCoverage.test.js", "src/features/sales/tests/dailyRankFromReport.test.js", "src/features/sales/tests/systemScope.test.js", "src/features/sales/tests/neonOfflineFrontend.test.js", "src/features/sales/tests/localSystemFilters.test.js", "src/features/sales/tests/filterLayoutV1976.test.js", "src/features/sales/tests/uniformDashboardControls.test.js", "src/features/app-update/layoutV1975.test.js", "src/features/app-update/releaseVersion.test.js", "src/features/app-update/versionWatcher.test.js"]);
  }
  console.log('PASS: checksum, backup, kiểm tra cú pháp và test mô phỏng V19.77.');
  console.log(process.argv.includes('--check')
    ? 'TIẾP THEO: npm run build (bắt buộc), kiểm tra bản build rồi deploy Render và Vercel theo README.'
    : 'TIẾP THEO: node scripts/install-v19-77.mjs --check, npm run build, deploy Render và frontend Vercel. Không thêm thư viện.');
}
try{
  check(process.argv.slice(2).every(x=>x==='--check'), 'Tham số không hỗ trợ. Dùng --check để kiểm tra.');
  const manifest=getManifest();
  if(process.argv.includes('--check') || fs.existsSync(RECEIPT)){verifyInstalled(manifest);process.exit(0);}
  check(!fs.existsSync(BACKUP),'Đã có thư mục backup V19.77 chưa hoàn chỉnh. Dừng để bảo toàn dữ liệu.');
  const plan=manifest.entries.map(entry=>{
    const dest=path.join(ROOT,entry.path);
    const before=fs.existsSync(dest)?read(dest):null;
    check(entry.beforeSha256.includes(before===null?null:normalizedSha(before)),
      'SOURCE KHÁC commit GitHub 1df2799 đã xác minh: '+entry.path+'. Chưa sửa file nào. Gửi file hiện tại để làm patch phù hợp.');
    const raw=normalized(read(path.join(PAYLOAD,entry.path)));
    const crlf=before && before.includes(Buffer.from('\r\n'));
    const after=crlf?Buffer.from(raw.toString('utf8').replace(/\n/g,'\r\n')):raw;
    return {...entry,dest,before,after,originalSha256:before?sha(before):null,installedSha256:sha(after)};
  });
  // All preconditions validated before touching source. Back up byte-for-byte.
  fs.mkdirSync(BACKUP,{recursive:true});
  const receipt={version:'19.77',basedOn:manifest.basedOn,installedAt:new Date().toISOString(),
    entries:plan.map(({path,originalSha256,installedSha256})=>({path,originalSha256,installedSha256}))};
  try{
    for(const entry of plan)if(entry.before)atomicWrite(path.join(BACKUP,'before',entry.path),entry.before);
    atomicWrite(RECEIPT,Buffer.from(JSON.stringify(receipt,null,2)+'\n'));
  }catch(error){
    console.error('Backup chưa hoàn tất, chưa ghi source. Giữ backup để kiểm tra.');throw error;
  }
  const changed=[];
  try{
    for(const entry of plan){atomicWrite(entry.dest,entry.after);changed.push(entry)}
    verifyInstalled(manifest);
  }catch(error){
    console.error('Cài đặt không đạt, đang phục hồi các file đã ghi.');
    for(const entry of changed.reverse()){
      if(entry.before)atomicWrite(entry.dest,entry.before);else fs.rmSync(entry.dest,{force:true});
    }
    const archive=BACKUP+'-install-failed-'+Date.now();
    fs.renameSync(BACKUP,archive);
    throw error;
  }
  console.log('ĐÃ CÀI SOURCE V19.77 — rà soát và giữ đủ ID Marketing, popup cập nhật lớn. Có thay đổi backend, không thay đổi database.');
}catch(error){console.error('LỖI: '+error.message);process.exitCode=1}
