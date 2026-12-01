#!/usr/bin/env node
'use strict';
/**
 * PixelAlbum V19.14 — thay chỉ số chính Tiền hàng (price) thành Doanh thu (revenue)
 * Pancake analytics/sale. Giữ nguyên các endpoint, role, status, date, warehouse,
 * quyền và xử lý chi tiết đơn hàng. Không gọi API và không chỉnh dữ liệu gốc.
 *
 * node scripts/upgrade-revenue-v19-14.cjs --dry-run
 * node scripts/upgrade-revenue-v19-14.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const root = process.cwd();
const dryRun = process.argv.includes('--dry-run');
const REL = {
  pancake: 'server/services/pancakeSales.js',
  sale: 'server/services/saleReport.js',
  model: 'src/features/sale/saleMarketingModel.js',
  dashboard: 'src/features/sales/SalesDashboard.jsx',
  ranking: 'src/features/sales/components/SalesRanking.jsx',
};
const fail = message => { console.error('V19.14 — DỪNG AN TOÀN: ' + message); process.exit(1); };
const originals = {};
for (const [name, rel] of Object.entries(REL)) {
  const full = path.join(root, rel);
  if (!fs.existsSync(full)) fail(`Không tìm thấy ${rel}. Chạy lệnh tại gốc dự án birthday-search sau V19.13.2.`);
  originals[name] = fs.readFileSync(full, 'utf8');
}
function subBlock(source, begin, end, operation) {
  const a = source.indexOf(begin);
  if (a < 0) fail(`Không nhận diện được đoạn ${begin} trong backend; không thay đổi file.`);
  const b = end ? source.indexOf(end, a + begin.length) : source.length;
  if (b < 0) fail(`Không tìm thấy ranh giới sau ${begin}; không thay đổi file.`);
  return source.slice(0, a) + operation(source.slice(a,b)) + source.slice(b);
}
function requireReplace(source, original, replacement, what) {
  if (!source.includes(original)) fail(`Cấu trúc ${what} đã khác phiên bản hỗ trợ; không tự ghi đè.`);
  return source.replace(original, replacement);
}
function replaceAll(source, original, replacement, what) {
  if (!source.includes(original)) fail(`Không tìm thấy ${what}; không tự sửa file.`);
  return source.split(original).join(replacement);
}
function upgradePancake(original) {
  let src = original;
  src = subBlock(src, 'function normalizeDailySales(', '\nasync function getDailySales(', block => {
    if (block.includes('row.success?.revenue') && block.includes('prev.revenue += revenue')) return block;
    block = requireReplace(block, 'const price = row.success?.price;', 'const revenue = row.success?.revenue;', 'dữ liệu ngày');
    block = requireReplace(block, '!Number.isFinite(price)', '!Number.isFinite(revenue)', 'kiểm tra doanh thu ngày');
    block = requireReplace(block, '{ date, orders: 0, price: 0 }', '{ date, orders: 0, revenue: 0 }', 'tổng ngày');
    block = requireReplace(block, 'prev.price += price;', 'prev.revenue += revenue;', 'cộng doanh thu ngày');
    block = requireReplace(block, '({ date, orders, price }) => ({ date, orders, revenueThb: price / 100 })', '({ date, orders, revenue }) => ({ date, orders, revenueThb: revenue / 100 })', 'quy đổi doanh thu ngày');
    return block.replace('price là đơn vị 1/100 THB', 'revenue là đơn vị 1/100 THB');
  });
  src = subBlock(src, 'async function getDailySales(', '\nfunction validateRankingRange(', block => {
    if (block.includes("['select_fields[]', 'revenue']")) return block;
    return requireReplace(block, "['select_fields[]', 'price']", "['select_fields[]', 'revenue']", 'truy vấn doanh thu Marketing/ngày');
  });
  src = subBlock(src, 'function normalizeRanking(', '\nasync function getRanking(', block => {
    if (block.includes('total.revenue += revenue') && block.includes('revenueThb: revenue / 100')) return block;
    block = requireReplace(block, 'orders: 0, price: 0', 'orders: 0, revenue: 0', 'tổng xếp hạng');
    block = requireReplace(block, 'const { price, order_count: orders } = row.success || {};', 'const { revenue, order_count: orders } = row.success || {};', 'đọc doanh thu xếp hạng');
    block = requireReplace(block, 'Number.isFinite(price)', 'Number.isFinite(revenue)', 'xác thực doanh thu xếp hạng');
    block = requireReplace(block, 'total.price += price;', 'total.revenue += revenue;', 'cộng doanh thu xếp hạng');
    block = requireReplace(block, 'Number.isFinite(total.price)', 'Number.isFinite(total.revenue)', 'kiểm tra tổng doanh thu');
    block = requireReplace(block, '({ price, ...row }) => ({ ...row, revenueThb: price / 100 })', '({ revenue, ...row }) => ({ ...row, revenueThb: revenue / 100 })', 'quy đổi doanh thu xếp hạng');
    return block;
  });
  src = subBlock(src, 'async function getRanking(', '\n// V19.6:', block => {
    if (block.includes("['select_fields[]', 'revenue']")) return block;
    return requireReplace(block, "['select_fields[]', 'price']", "['select_fields[]', 'revenue']", 'truy vấn xếp hạng Marketing');
  });
  src = subBlock(src, 'async function getSaleReport(', '\nmodule.exports', block => {
    if (block.includes("['select_fields[]','revenue']") || block.includes("['select_fields[]', 'revenue']")) return block;
    const compact = "['select_fields[]','price']";
    const spaced = "['select_fields[]', 'price']";
    if (block.includes(compact)) return block.replace(compact, `${compact}, ['select_fields[]','revenue']`);
    if (block.includes(spaced)) return block.replace(spaced, `${spaced}, ['select_fields[]', 'revenue']`);
    fail('Không tìm được select_fields[] trong getSaleReport.');
  });
  return src;
}
function upgradeSale(original) {
  let src = original;
  if (src.includes('person.revenueCents += success.revenue;') && src.includes('revenueThb: revenueCents / 100')) return src;
  src = requireReplace(src, 'orders: 0, priceCents: 0,', 'orders: 0, priceCents: 0, revenueCents: 0,', 'khởi tạo nhân viên Sale');
  src = requireReplace(src, 'person.priceCents += success.price;', 'person.priceCents += success.price;\n  person.revenueCents += success.revenue;', 'cộng doanh thu Sale');
  src = requireReplace(src, 'orders, priceCents, metricMissing', 'orders, priceCents, revenueCents, metricMissing', 'chuẩn bị doanh thu Sale');
  src = requireReplace(src, 'name, orders, revenueThb: priceCents / 100,', 'name, orders, revenueThb: revenueCents / 100,', 'tổng doanh thu nhân viên Sale');
  src = src.replace(/\/\/ revenueThb là trường PRICE \(= Tiền hàng\), giữ tên cũ để tương thích V19\.7\./, '// revenueThb lấy trực tiếp từ trường revenue (= Doanh thu) của Pancake.');
  src = requireReplace(src, "typeof success.price !== 'number' || !Number.isFinite(success.price) || Math.abs(success.price) > 1e14)", "typeof success.price !== 'number' || !Number.isFinite(success.price) || Math.abs(success.price) > 1e14 ||\n      typeof success.revenue !== 'number' || !Number.isFinite(success.revenue) || Math.abs(success.revenue) > 1e14)", 'xác thực revenue từ Pancake');
  src = requireReplace(src, 'orders: 0, priceCents: 0, shippingCents: 0, shippingComplete: true', 'orders: 0, priceCents: 0, revenueCents: 0, shippingCents: 0, shippingComplete: true', 'ngày Sale');
  src = requireReplace(src, 'daily.orders += success.order_count; daily.priceCents += success.price;', 'daily.orders += success.order_count; daily.priceCents += success.price; daily.revenueCents += success.revenue;', 'doanh thu tổng ngày Sale');
  src = requireReplace(src, 'orders:0, priceCents:0, shippingCents:0, shippingComplete:true', 'orders:0, priceCents:0, revenueCents:0, shippingCents:0, shippingComplete:true', 'nhân viên/ngày Sale');
  src = requireReplace(src, 'staffDay.priceCents += success.price;', 'staffDay.priceCents += success.price;\n    staffDay.revenueCents += success.revenue;', 'doanh thu nhân viên/ngày');
  src = requireReplace(src, '...rest, revenueThb: priceCents / 100,', '...rest, revenueThb: revenueCents / 100,', 'quy đổi doanh thu Sale theo ngày');
  src = requireReplace(src, '...rest, revenueThb:priceCents/100,', '...rest, revenueThb:revenueCents/100,', 'quy đổi doanh thu Sale theo nhân viên/ngày');
  src = replaceAll(src, '({ priceCents, shippingCents, shippingComplete, ...rest })', '({ priceCents, revenueCents, shippingCents, shippingComplete, ...rest })', 'destructure dữ liệu tổng ngày');
  src = requireReplace(src, '({priceCents,shippingCents,shippingComplete,...rest})', '({priceCents,revenueCents,shippingCents,shippingComplete,...rest})', 'destructure nhân viên/ngày');
  src = src.replace("!Number.isFinite(staffDay.priceCents) || Math.abs(staffDay.priceCents)>1e14", "!Number.isFinite(staffDay.priceCents) || Math.abs(staffDay.priceCents)>1e14 || !Number.isFinite(staffDay.revenueCents) || Math.abs(staffDay.revenueCents)>1e14");
  src = src.replace("!Number.isFinite(person.priceCents) || Math.abs(person.priceCents) > 1e14 ||", "!Number.isFinite(person.priceCents) || Math.abs(person.priceCents) > 1e14 || !Number.isFinite(person.revenueCents) || Math.abs(person.revenueCents) > 1e14 ||");
  src = src.replace("!Number.isFinite(daily.priceCents) || Math.abs(daily.priceCents) > 1e14", "!Number.isFinite(daily.priceCents) || Math.abs(daily.priceCents) > 1e14 || !Number.isFinite(daily.revenueCents) || Math.abs(daily.revenueCents) > 1e14");
  src = requireReplace(src, 'person.orders !== 0 || person.priceCents !== 0', 'person.orders !== 0 || person.revenueCents !== 0', 'lọc nhân viên phát sinh doanh thu');
  return src;
}
function upgradeModel(original) {
  if (original.includes("const measureLabel = 'Doanh thu';") && original.includes('revenueThb: row.revenueThb')) return original;
  const start = original.indexOf('export function convertSaleReport(');
  const end = original.indexOf('\nexport function saleEmployeesFromReport(', start);
  if (start<0 || end<0) fail('Không nhận diện được hàm convertSaleReport ở tab Sale.');
  const updated = `export function convertSaleReport(report) {
  if (!report || !Array.isArray(report.rows) || !Array.isArray(report.employeeDaily)) {
    throw new Error('Backend Sale chưa trả dữ liệu nhân viên theo ngày. Hãy cập nhật backend từ V19.9.');
  }
  // Khong suy ra Doanh thu tu price, salesThb hay shipping_fee.
  // Backend V19.14 tra revenueThb truc tiep tu truong revenue cua Pancake.
  const rows = report.rows.map((row) => ({
    employeeId: row.employeeId, name: row.name, orders: row.orders,
    revenueThb: row.revenueThb,
  }));
  const employeeDaily = report.employeeDaily.map((row) => ({
    date: row.date, employeeId: row.employeeId, orders: row.orders,
    revenueThb: row.revenueThb,
  }));
  if ([...rows, ...employeeDaily].some((row) =>
    typeof row.revenueThb !== 'number' || !Number.isFinite(row.revenueThb))) {
    throw new Error('Pancake không trả đủ trường Doanh thu (revenue); không tự thay bằng Tiền hàng.');
  }
  const measureLabel = 'Doanh thu';
  return { rows, employeeDaily, measureLabel, updatedAt: report.updatedAt };
}
`;
  return original.slice(0, start) + updated + original.slice(end);
}
function upgradeDashboard(original) {
  let src=original;
  const pairs = [
    ["measureLabel: 'Doanh số'", "measureLabel: 'Doanh thu'"],
    ["result.measureLabel || 'Doanh số'", "result.measureLabel || 'Doanh thu'"],
    ["const metric = isSale && salesState.measureLabel === 'Tiền hàng' ? 'Tiền hàng' : 'Doanh số';", "const metric = 'Doanh thu';"],
    ["isSale && salesState.measureLabel === 'Tiền hàng' ? 'Tổng tiền hàng' : 'Tổng doanh số'", "'Tổng doanh thu'"],
    ["isSale && salesState.measureLabel === 'Tiền hàng' ? 'Tiền hàng từng ngày' : 'Doanh số từng ngày'", "'Doanh thu từng ngày'"],
    ["isSale && salesState.measureLabel === 'Tiền hàng' ? 'Biểu đồ tiền hàng' : 'Biểu đồ doanh số'", "'Biểu đồ doanh thu'"],
  ];
  for (const [a,b] of pairs) if (src.includes(a)) src=src.replaceAll(a,b);
  // Xóa thông báo Tiền hàng cũ: doanh thu nay lấy từ trường gốc Pancake.
  src=src.replace(/\{isSale && salesState\.measureLabel === 'Tiền hàng' && hasCurrentData && <div className="sd-alert sd-alert-neutral" role="status">[^\n]*<\/div>\}/g,'');
  for (const [a,b] of [
    ['Doanh số THB','Doanh thu THB'],['Doanh số VND','Doanh thu VND'],
    ['Doanh số (780)','Doanh thu (780)'],['Doanh số (trực tuyến)','Doanh thu (trực tuyến)'],
    ['Trung bình doanh số/ngày','Trung bình doanh thu/ngày'],
    ['DOANH SỐ SALE','DOANH THU SALE'], ['BÁO CÁO DOANH SỐ','BÁO CÁO DOANH THU'],
    ['Doanh số từng ngày trên điện thoại','Doanh thu từng ngày trên điện thoại'],
    ['Biểu đồ doanh số theo ngày','Biểu đồ doanh thu theo ngày'],
    ['Doanh số đã chỉnh tạm','Doanh thu đã chỉnh tạm'],
  ]) src=src.replaceAll(a,b);
  // Chuỗi hiển thị và accessibility; giữ nguyên tên biến JS, class CSS, id DOM.
  return src;
}
function upgradeRanking(original) {
  let src=original;
  src=src.replace("const measureLabel = isSale ? (data?.measureLabel || 'Doanh số') : 'Doanh số';", "const measureLabel = 'Doanh thu';");
  return src;
}
const changed = {
  pancake: upgradePancake(originals.pancake),
  sale: upgradeSale(originals.sale),
  model: upgradeModel(originals.model),
  dashboard: upgradeDashboard(originals.dashboard),
  ranking: upgradeRanking(originals.ranking),
};
const pending=Object.keys(REL).filter(key=>changed[key]!==originals[key]);
console.log(dryRun?'V19.14: KIỂM TRA TRƯỚC (không ghi file)':'V19.14: CHUYỂN VỀ DOANH THU PANCAKE');
if (!pending.length) { console.log('Không có thay đổi mới — đã cài bản vá.'); process.exit(0); }
for (const key of pending) console.log(' -',REL[key]);
console.log(' - Lấy success.revenue trực tiếp từ Pancake, không tự cộng/trừ phí');
console.log(' - Đơn hàng chi tiết, Kho hàng, mục tiêu và dữ liệu PostgreSQL không thay đổi');
if (dryRun) process.exit(0);
const backupRoot=path.join(root,'.pixelalbum-backups','v19-14-revenue-'+new Date().toISOString().replace(/[:.]/g,'-'));
try {
  for (const key of pending) {
    const dest=path.join(backupRoot,REL[key]);
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    fs.writeFileSync(dest,originals[key]);
  }
  for (const key of pending) fs.writeFileSync(path.join(root,REL[key]),changed[key]);
} catch(error) {
  for (const key of pending) try {fs.writeFileSync(path.join(root,REL[key]),originals[key]);} catch{}
  fail('Cập nhật thất bại, đã thử khôi phục: '+error.message);
}
console.log('Đã xong. Sao lưu trong:',path.relative(root,backupRoot));
console.log('Hãy test, build và deploy LẠI backend + frontend.');
