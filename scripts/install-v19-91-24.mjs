import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = process.cwd();
const PAYLOAD = path.join(path.dirname(fileURLToPath(import.meta.url)), 'v19-91-24-payload');
const BACKUP = path.join(ROOT, '.pixelalbum-backups', 'v19-91-24');
const RECEIPT = path.join(BACKUP, 'manifest.json');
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
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const normalized = bytes => Buffer.from(bytes.toString('utf8').replace(/\r\n/g,'\n'));
const normalizedSha = bytes => sha(normalized(bytes));
const read = p => fs.readFileSync(p);
const json = p => JSON.parse(read(p).toString('utf8'));
function check(ok, msg) { if (!ok) throw new Error(msg); }
function atomicWrite(dest, data) {
  fs.mkdirSync(path.dirname(dest), {recursive:true});
  const temp = dest + '.v19934-' + crypto.randomUUID() + '.tmp';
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
  check(manifest.version==='19.91.24' && manifest.entries.length===ALLOWED.length &&
    ALLOWED.every(rel=>manifest.entries.filter(item=>item.path===rel).length===1), 'Manifest payload không hợp lệ.');
  for(const entry of manifest.entries) {
    const target=path.join(PAYLOAD,entry.path);
    check(fs.existsSync(target) && normalizedSha(read(target))===entry.afterSha256,'Payload sai checksum: '+entry.path);
  }
  return manifest;
}
function verifyInstalled(manifest, test=true) {
  check(fs.existsSync(RECEIPT), 'Chưa cài V19.91.24 hoặc không tìm thấy manifest backup.');
  const installed=json(RECEIPT);
  check(installed.version==='19.91.24' && installed.entries.length===ALLOWED.length, 'Manifest backup không hợp lệ.');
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
    runNode(["--test", "--test-concurrency=2", "server/tests/valleySettingsSnapshotV19934.test.js", "src/features/sales/tests/valleyOfflineUIV19934.test.js", "src/features/sales/tests/valleyPublicControlV19933.test.js", "src/features/sales/tests/valleyClearSelectionV19932.test.js", "src/features/sales/tests/valleyBulkCampaignV19931.test.js", "src/features/sales/tests/valleyDailyRowV19930.test.js", "src/features/sales/tests/valleyCompactPanelsV19929.test.js", "src/features/sales/tests/valleyMergedSummaryV19928.test.js", "src/features/sales/tests/valleyDailyOrderV19927.test.js", "server/tests/valleyDailyDataV19926.test.js", "src/features/sales/tests/valleyDailyDataV19926.test.js", "server/tests/valleyCampaignControlV19925.test.js", "src/features/sales/tests/valleyCampaignControlV19925.test.js", "src/features/sales/tests/mobileHeaderCampaignFooterV19924.test.js", "src/features/sales/tests/valleyCampaignDualTotalsV19923.test.js", "server/tests/valleyCampaignIdRecoveryV19922.test.js", "server/tests/pancakeSales.test.js", "src/features/sales/tests/valleyCampaignPageTotalsV19921.test.js", "src/features/sales/tests/valleyCampaignMobileNotesV19920.test.js", "server/tests/valleyCampaignAdFallbackV19920.test.js", "src/features/sales/tests/valleyCampaignRevenueV19919.test.js", "server/tests/valleyCampaignRevenueV19919.test.js", "src/features/sales/tests/valleyCampaignTotalsV19918.test.js", "src/features/sales/tests/valleyCampaignColumnsV19917.test.js", "src/features/sales/tests/valleyCampaignDatesV19916.test.js", "server/tests/valleyCampaignDetailsV19915.test.js", "src/features/sales/tests/valleyCampaignModelV19915.test.js", "src/features/sales/tests/videoDashboardV19914.test.js", "src/features/sales/tests/valleyAdAccountSearchV19913.test.js", "src/features/sales/tests/valleyAdTokenEditV19912.test.js", "server/tests/valleyAdPrefetchV19911.test.js", "src/features/sales/tests/valleyAdSetupV19911.test.js", "server/tests/valleyAdConnectionV1991.test.js", "src/features/sales/tests/valleyAdConnectionV1991.test.js", "server/tests/valleyAdReportV1990.test.js", "src/features/sales/tests/valleyAdCostV1990.test.js", "server/tests/valleyAdSettingsV1989.test.js", "src/features/sales/tests/valleyAdSettingsV1989.test.js", "src/features/sales/tests/mktValleyV1988.test.js", "src/features/sales/tests/systemScope.test.js", "src/features/sales/tests/localSystemFilters.test.js", "src/features/sales/tests/uniformDashboardControls.test.js", "src/features/app-update/globalUpdateV1987.test.js", "src/features/app-update/layoutV1975.test.js", "src/features/sales/tests/hourlyOrderChartV1986.test.js", "src/features/sales/tests/dayOrdersPresentationV1985.test.js", "src/features/sales/tests/dashboardLoadingV1984.test.js", "src/features/sales/tests/neonOfflineFrontend.test.js", "src/features/sales/tests/visibleRefresh.test.js", "src/features/sales/tests/salesChartGuides.test.js", "src/features/sales/tests/salesChartWeeklyV1979.test.js", "src/features/sales/tests/salesDashboardModel.test.js", "src/features/sales/tests/salesTemporaryRevenue.test.js", "src/features/sales/tests/salesWeeklyCrossMonth.test.js", "src/features/sales/tests/dailyRankFromReport.test.js", "src/features/app-update/releaseVersion.test.js", "src/features/app-update/versionWatcher.test.js"]);
  }
  console.log('PASS: checksum, backup, kiểm tra cú pháp và test mô phỏng V19.91.24.');
  console.log(process.argv.includes('--check')
    ? 'TIẾP THEO: npm run build (bắt buộc), kiểm tra bản build rồi khởi động lại backend và frontend hoặc triển khai backend và Vercel theo README.'
    : 'TIẾP THEO: node scripts/install-v19-91-24.mjs --check, npm run build, khởi động lại backend và frontend. Không thêm thư viện.');
}
try{
  check(process.argv.slice(2).every(x=>x==='--check'), 'Tham số không hỗ trợ. Dùng --check để kiểm tra.');
  const manifest=getManifest();
  if(process.argv.includes('--check') || fs.existsSync(RECEIPT)){verifyInstalled(manifest);process.exit(0);}
  check(!fs.existsSync(BACKUP),'Đã có thư mục backup V19.91.24 chưa hoàn chỉnh. Dừng để bảo toàn dữ liệu.');
  const plan=manifest.entries.map(entry=>{
    const dest=path.join(ROOT,entry.path);
    const before=fs.existsSync(dest)?read(dest):null;
    check(entry.beforeSha256.includes(before===null?null:normalizedSha(before)),
      'SOURCE KHÁC V19.91.23 đã xác minh: '+entry.path+'. Chưa sửa file nào. Gửi file hiện tại để làm patch phù hợp.');
    const raw=normalized(read(path.join(PAYLOAD,entry.path)));
    const crlf=before && before.includes(Buffer.from('\r\n'));
    const after=crlf?Buffer.from(raw.toString('utf8').replace(/\n/g,'\r\n')):raw;
    return {...entry,dest,before,after,originalSha256:before?sha(before):null,installedSha256:sha(after)};
  });
  // All preconditions validated before touching source. Back up byte-for-byte.
  fs.mkdirSync(BACKUP,{recursive:true});
  const receipt={version:'19.91.24',basedOn:manifest.basedOn,installedAt:new Date().toISOString(),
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
  console.log('ĐÃ CÀI SOURCE V19.91.24 — MKT VALLEY: dự phòng DB và giảm thông báo tải. Cần khởi động lại backend và frontend.');
}catch(error){console.error('LỖI: '+error.message);process.exitCode=1}
