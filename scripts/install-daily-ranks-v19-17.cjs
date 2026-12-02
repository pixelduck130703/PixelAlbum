#!/usr/bin/env node
'use strict';
/** PixelAlbum V19.17 - đăng ký API xếp hạng tiền hàng mỗi ngày. */
const fs = require('node:fs');
const path = require('node:path');
const root = process.cwd();
const dry = process.argv.includes('--dry-run');
function fail(message) { console.error('[V19.17] Không cập nhật:', message); process.exit(1); }
const relSvc = 'server/services/pancakeSales.js';
const relRoute = 'server/routes/sales.js';
for (const rel of [relSvc, relRoute, 'server/routes/dailyEmployeeRanks.js', 'server/services/dailyEmployeeRanks.js', 'src/features/sales/dailyRanksService.js']) {
  if (!fs.existsSync(path.join(root, rel))) fail(`Thiếu ${rel}. Copy thư mục src, server, scripts từ ZIP vào đúng gốc project trước.`);
}
const beforeService = fs.readFileSync(path.join(root,relSvc),'utf8');
const beforeRoute = fs.readFileSync(path.join(root,relRoute),'utf8');
let nextService = beforeService;
let nextRoute = beforeRoute;
if (!nextService.includes('requestPancakeAnalytics: requestPancake')) {
  if (!nextService.includes('async function requestPancake(') || !nextService.includes('module.exports')) fail('pancakeSales.js có cấu trúc khác dự kiến. Cần kiểm tra thủ công.');
  nextService += '\n// V19.17: hàm truy vấn nội bộ, không phải endpoint công khai.\nObject.assign(module.exports, { requestPancakeAnalytics: requestPancake });\n';
}
if (!nextRoute.includes('createDailyEmployeeRanksRouter')) {
  const anchor = 'router.use(createSalesTargetsRouter(salesReadAccess));';
  if (!nextRoute.includes(anchor) || !nextRoute.includes('function salesReadAccess(')) fail('Không tìm thấy điểm đăng ký route trong server/routes/sales.js');
  nextRoute = "const { createDailyEmployeeRanksRouter } = require('./dailyEmployeeRanks');\n" + nextRoute;
  nextRoute = nextRoute.replace(anchor, `router.use(createDailyEmployeeRanksRouter(salesReadAccess));\n${anchor}`);
}
const changes = [[relSvc,beforeService,nextService],[relRoute,beforeRoute,nextRoute]].filter(([,a,b])=>a!==b);
console.log(`[V19.17] ${dry ? 'XEM TRƯỚC' : 'ĐĂNG KÝ API'} xếp hạng Tiền hàng/ngày`);
if (!changes.length) { console.log('Đã cài đặt API, không cần thay đổi.'); process.exit(0); }
for (const [rel] of changes) console.log('  -',rel);
if (dry) process.exit(0);
const dir = path.join(root,'.pixelalbum-backups','v19-17-'+new Date().toISOString().replace(/[:.]/g,'-'));
try {
  for(const [rel,before] of changes){
    const dest=path.join(dir,rel);
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    fs.writeFileSync(dest,before);
  }
  for(const [rel,,next] of changes)fs.writeFileSync(path.join(root,rel),next);
}catch(error){
  for(const [rel,before] of changes){try{fs.writeFileSync(path.join(root,rel),before);}catch{}}
  fail(error.message);
}
console.log('Đã cài đặt. Sao lưu tại:',path.relative(root,dir));
console.log('Cần deploy lại backend và frontend.');
