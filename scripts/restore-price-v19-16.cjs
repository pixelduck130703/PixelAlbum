#!/usr/bin/env node
'use strict';
/**
 * PixelAlbum V19.16: Chỉ số chính là TIỀN HÀNG (Pancake success.price),
 * đảo phần chuyển đổi sang success.revenue của V19.14, giữ nguyên V19.15.
 * Chạy từ thư mục gốc birthday-search.
 *   node scripts/restore-price-v19-16.cjs --dry-run
 *   node scripts/restore-price-v19-16.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const root = process.cwd();
const dryRun = process.argv.includes('--dry-run');
const FILES = {
  marketingApi: 'server/services/pancakeSales.js',
  saleApi: 'server/services/saleReport.js',
  saleModel: 'src/features/sale/saleMarketingModel.js',
  dashboard: 'src/features/sales/SalesDashboard.jsx',
  ranking: 'src/features/sales/components/SalesRanking.jsx',
  dayDrawer: 'src/features/sales/components/DayOrdersDrawer.jsx',
};
function stop(message) { console.error('V19.16 — DỪNG AN TOÀN:', message); process.exit(1); }
function replaceOne(s, before, after, what) {
  if (!s.includes(before)) stop(`Không tìm thấy ${what}; code đã thay đổi. Không ghi đè file.`);
  return s.replace(before, after);
}
function changeBlock(source, begin, end, fn) {
  const start=source.indexOf(begin);
  if (start < 0) stop(`Không tìm được ${begin}`);
  const finish=end ? source.indexOf(end,start+begin.length) : source.length;
  if (finish < 0) stop(`Không tìm được đoạn kết của ${begin}`);
  return source.slice(0,start)+fn(source.slice(start,finish))+source.slice(finish);
}
function changeQuery(source, begin, end) {
  return changeBlock(source,begin,end,block => {
    if (block.includes("['select_fields[]', 'revenue']"))
      return block.replace("['select_fields[]', 'revenue']", "['select_fields[]', 'price']");
    if (block.includes("['select_fields[]', 'price']")) return block;
    stop(`Không thấy select_fields price/revenue trong ${begin}`);
  });
}
function marketing(source) {
  let s=changeBlock(source,'function normalizeDailySales(', '\nasync function getDailySales(', b => {
    if (b.includes('const price = row.success?.price;') && b.includes('prev.price += price;')) return b;
    b=replaceOne(b,'const revenue = row.success?.revenue;','const price = row.success?.price;','price theo ngày');
    b=replaceOne(b,'!Number.isFinite(revenue)','!Number.isFinite(price)','kiểm tra số tiền ngày');
    b=replaceOne(b,'{ date, orders: 0, revenue: 0 }','{ date, orders: 0, price: 0 }','khởi tạo ngày');
    b=replaceOne(b,'prev.revenue += revenue;','prev.price += price;','cộng tiền hàng ngày');
    b=replaceOne(b,'({ date, orders, revenue }) => ({ date, orders, revenueThb: revenue / 100 })','({ date, orders, price }) => ({ date, orders, revenueThb: price / 100 })','đổi tiền hàng ngày THB');
    return b.replace('revenue là đơn vị 1/100 THB', 'price (Tiền hàng) là đơn vị 1/100 THB');
  });
  s=changeQuery(s,'async function getDailySales(', '\nfunction validateRankingRange(');
  s=changeBlock(s,'function normalizeRanking(', '\nasync function getRanking(', b => {
    if (b.includes('total.price += price;') && b.includes('revenueThb: price / 100')) return b;
    b=replaceOne(b,'orders: 0, revenue: 0','orders: 0, price: 0','khởi tạo xếp hạng');
    b=replaceOne(b,'const { revenue, order_count: orders } = row.success || {};','const { price, order_count: orders } = row.success || {};','trường price xếp hạng');
    b=b.replaceAll('Number.isFinite(revenue)','Number.isFinite(price)');
    b=replaceOne(b,'total.revenue += revenue;','total.price += price;','cộng price xếp hạng');
    b=replaceOne(b,'Number.isFinite(total.revenue)','Number.isFinite(total.price)','kiểm tra tổng price');
    b=replaceOne(b,'({ revenue, ...row }) => ({ ...row, revenueThb: revenue / 100 })','({ price, ...row }) => ({ ...row, revenueThb: price / 100 })','đổi price xếp hạng THB');
    return b;
  });
  s=changeQuery(s,'async function getRanking(', '\n// V19.6:');
  s=changeBlock(s,'async function getSaleReport(', '\nmodule.exports', b => {
    if (!b.includes("['select_fields[]','price']") && !b.includes("['select_fields[]', 'price']")) stop('Sale API không còn select_fields price.');
    return b.replace(/,\s*\['select_fields\[\]'\s*,\s*'revenue'\]/g,'');
  });
  return s;
}
function restoreSale(source) {
  let s=source;
  if (!s.includes('revenueCents')) {
    if (s.includes('revenueThb: priceCents / 100')) return s;
    stop('Không tìm được cấu trúc Sale để kiểm tra Tiền hàng.');
  }
  // V19.14 thêm các phép cộng revenueCents; đảo riêng những chỗ này.
  s=s.replace(/,\s*revenueCents\s*:\s*0/g, '');
  s=s.replace(/\s*person\.revenueCents \+= success\.revenue;/g, '');
  s=s.replace(/; daily\.revenueCents \+= success\.revenue;/g, ';');
  s=s.replace(/\s*staffDay\.revenueCents \+= success\.revenue;/g, '');
  s=s.replaceAll(', revenueCents, metricMissing', ', metricMissing');
  s=s.replaceAll('revenueThb: revenueCents / 100', 'revenueThb: priceCents / 100');
  s=s.replaceAll('revenueThb:revenueCents/100', 'revenueThb:priceCents/100');
  s=s.replaceAll('({ priceCents, revenueCents, shippingCents, shippingComplete, ...rest })', '({ priceCents, shippingCents, shippingComplete, ...rest })');
  s=s.replaceAll('({priceCents,revenueCents,shippingCents,shippingComplete,...rest})', '({priceCents,shippingCents,shippingComplete,...rest})');
  s=s.replaceAll(' ||\n      typeof success.revenue !== \'number\' || !Number.isFinite(success.revenue) || Math.abs(success.revenue) > 1e14','');
  s=s.replaceAll(' || !Number.isFinite(staffDay.revenueCents) || Math.abs(staffDay.revenueCents)>1e14','');
  s=s.replaceAll(' || !Number.isFinite(person.revenueCents) || Math.abs(person.revenueCents) > 1e14','');
  s=s.replaceAll(' || !Number.isFinite(daily.revenueCents) || Math.abs(daily.revenueCents) > 1e14','');
  s=s.replaceAll('person.orders !== 0 || person.revenueCents !== 0','person.orders !== 0 || person.priceCents !== 0');
  s=s.replace('// revenueThb lấy trực tiếp từ trường revenue (= Doanh thu) của Pancake.','// revenueThb giữ tên API cũ để tương thích; giá trị là success.price (= Tiền hàng).');
  if (s.includes('revenueCents') || s.includes('success.revenue')) stop('Còn tham chiếu revenueCents trong Sale API; không tự động ghi file.');
  return s;
}
function restoreModel(source) {
  if (!source.includes('export function convertSaleReport(')) stop('Thiếu convertSaleReport Sale.');
  return source.replace("const measureLabel = 'Doanh thu';", "const measureLabel = 'Tiền hàng';");
}
function restoreDashboard(source) {
  let s=source;
  // Chỉ thay nhãn trong component dùng chung Marketing/Sale; tên biến và API không đổi.
  s=s.replaceAll("measureLabel: 'Doanh thu'", "measureLabel: 'Tiền hàng'");
  s=s.replaceAll("result.measureLabel || 'Doanh thu'", "result.measureLabel || 'Tiền hàng'");
  s=s.replaceAll("const metric = 'Doanh thu';", "const metric = 'Tiền hàng';");
  s=s.replaceAll("'Tổng doanh thu'", "'Tổng tiền hàng'");
  s=s.replaceAll("'Doanh thu từng ngày'", "'Tiền hàng từng ngày'");
  s=s.replaceAll("'Biểu đồ doanh thu'", "'Biểu đồ tiền hàng'");
  const labels=[
    ['Doanh thu THB','Tiền hàng THB'], ['Doanh thu VND','Tiền hàng VND'],
    ['Doanh thu (780)','Tiền hàng (780)'], ['Doanh thu (trực tuyến)','Tiền hàng (trực tuyến)'],
    ['Tổng doanh thu','Tổng tiền hàng'], ['Doanh thu từng ngày','Tiền hàng từng ngày'],
    ['Biểu đồ doanh thu','Biểu đồ tiền hàng'], ['Trung bình doanh thu/ngày','Trung bình tiền hàng/ngày'],
    ['DOANH THU SALE','TIỀN HÀNG SALE'], ['BÁO CÁO DOANH THU','BÁO CÁO TIỀN HÀNG'],
    ['Doanh thu đã chỉnh tạm','Tiền hàng đã chỉnh tạm'],['Doanh thu đang được điều chỉnh tạm','Tiền hàng đang được điều chỉnh tạm'],
    ['Doanh thu','Tiền hàng'], ['doanh thu','tiền hàng'],
  ];
  for (const [a,b] of labels) s=s.replaceAll(a,b);
  // Thêm nhãn để tránh hiểu sai tên trường nội bộ revenueThb (giữ tương thích).
  return s;
}
function restoreRanking(source) {
  return source.replace("const measureLabel = 'Doanh thu';", "const measureLabel = 'Tiền hàng';");
}
function restoreDayDrawer(source) {
  return source.replaceAll('Doanh số bảng ngày','Tiền hàng bảng ngày')
    .replaceAll('báo cáo doanh số','báo cáo tiền hàng')
    .replaceAll('số đơn doanh số','số đơn báo cáo');
}
const original={};
for (const [key,rel] of Object.entries(FILES)) {
  const full=path.join(root,rel);
  if (!fs.existsSync(full)) { if (key==='dayDrawer') continue; stop(`Không tìm thấy ${rel}. Phải chạy tại gốc project birthday-search.`); }
  original[key]=fs.readFileSync(full,'utf8');
}
const next={
  marketingApi:marketing(original.marketingApi),
  saleApi:restoreSale(original.saleApi),
  saleModel:restoreModel(original.saleModel),
  dashboard:restoreDashboard(original.dashboard),
  ranking:restoreRanking(original.ranking),
  ...(original.dayDrawer ? {dayDrawer:restoreDayDrawer(original.dayDrawer)} : {}),
};
if (!next.saleModel.includes("measureLabel = 'Tiền hàng'")) stop('Chưa đặt đúng nhãn chỉ số Sale.');
if (!next.ranking.includes("measureLabel = 'Tiền hàng'")) stop('Chưa đặt đúng nhãn bảng xếp hạng.');
if (!next.dashboard.includes('Tiền hàng từng ngày')) stop('Chưa đặt đúng nhãn bảng ngày.');
const changed=Object.keys(original).filter(k=>next[k]!==original[k]);
console.log(dryRun ? 'V19.16 — XEM TRƯỚC (chưa ghi file)' : 'V19.16 — TIỀN HÀNG LÀ CHỈ SỐ CHÍNH');
if (!changed.length) {console.log('Đã cài đặt V19.16; không có gì cần thay.');process.exit(0);}
for (const key of changed) console.log(' -',FILES[key]);
console.log('Giữ nguyên V19.15, bảng Kho hàng và dữ liệu gốc Pancake.');
if (dryRun) process.exit(0);
const backupDir=path.join(root,'.pixelalbum-backups','v19-16-price-'+new Date().toISOString().replace(/[:.]/g,'-'));
try {
  for (const key of changed) {
    const file=path.join(backupDir,FILES[key]);
    fs.mkdirSync(path.dirname(file),{recursive:true}); fs.writeFileSync(file,original[key]);
  }
  for (const key of changed) fs.writeFileSync(path.join(root,FILES[key]),next[key]);
} catch (error) {
  for (const key of changed) try{fs.writeFileSync(path.join(root,FILES[key]),original[key]);}catch{}
  stop('Gặp lỗi khi ghi; đã thử khôi phục bản cũ: '+error.message);
}
console.log('Đã xong. Sao lưu tại:',path.relative(root,backupDir));
console.log('Hãy chạy kiểm thử, build frontend và triển khai cả backend lẫn frontend.');
