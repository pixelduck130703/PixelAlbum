/**
 * PIXELALBUM V19.46 — Count-up animation (frontend only)
 * Apply to current local project without replacing V19.44 sales logic/V19.45 calendar.
 * Run at project root: node .\scripts\install-v19-46.mjs
 */
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const check = process.argv.includes('--check');
const files = [
  'src/features/sales/SalesDashboard.jsx',
  'src/features/sales/components/SalesRanking.jsx',
  'src/features/warehouse/WarehouseDashboard.jsx',
  'src/features/sale/SaleMonthlyPanel.jsx',
];
const shared = [
  'src/features/dashboard-shared/AnimatedNumber.jsx',
  'src/features/dashboard-shared/AnimatedNumber.css',
];
const fail = (msg) => { console.error('LỖI:', msg); process.exit(1); };
if (!fs.existsSync(path.join(root, 'package.json'))) fail('Mở Terminal tại thư mục gốc birthday-search, cạnh package.json.');
const input = new Map();
for (const rel of files) {
  const full = path.join(root, ...rel.split('/'));
  if (!fs.existsSync(full)) fail(`Không thấy ${rel}; kiểm tra đúng thư mục dự án.`);
  input.set(rel, fs.readFileSync(full, 'utf8'));
}
for (const rel of shared) {
  if (!fs.existsSync(path.join(root, ...rel.split('/')))) fail(`Thiếu ${rel}. Giải nén và chép cả thư mục src vào dự án trước khi chạy script.`);
}

function put(rel, before, after, title) {
  const old = input.get(rel);
  if (old.includes(after)) return; // idempotent
  const count = old.split(before).length - 1;
  if (count !== 1) throw Error(`${title}: không tìm thấy điểm sửa chính xác trong ${rel} (số vị trí: ${count}). Không ghi đè source.`);
  input.set(rel, old.replace(before, after));
}
function putAllIfFound(rel, before, after, title) {
  const old = input.get(rel);
  if (old.includes(after)) return;
  const count = old.split(before).length - 1;
  if (count > 0) input.set(rel, old.replaceAll(before, after));
  else console.log(`BỎ QUA (mẫu đã đổi): ${title}`);
}
function putIfFound(rel, before, after, title) {
  const old = input.get(rel);
  if (old.includes(after)) return;
  const count = old.split(before).length - 1;
  if (count === 1) input.set(rel, old.replace(before, after));
  else if (count > 1) throw Error(`${title}: có nhiều vị trí trong ${rel}, không tự sửa sai.`);
  else console.log(`BỎ QUA (mẫu đã đổi): ${title}`);
}

const s = files[0], rank = files[1], wh = files[2], sale = files[3];
try {
  put(s,
    "import DashboardHeader from '../dashboard-shared/DashboardHeader';",
    "import DashboardHeader from '../dashboard-shared/DashboardHeader';\nimport AnimatedNumber, { AnimatedProgressFill, useRevealOnView } from '../dashboard-shared/AnimatedNumber';",
    'Import animation Marketing/Sale');
  put(s,
    '<strong className="sd-metric-value">{value}</strong>{note && <span className="sd-metric-note">{note}</span>}',
    '<strong className="sd-metric-value"><AnimatedNumber value={value}/></strong>{note && <span className="sd-metric-note"><AnimatedNumber value={note} duration={1000}/></span>}',
    'KPI theo tab Marketing/Sale');
  put(s,
    '<span className="sd-stats-label">{title}</span><strong className="sd-stats-thb">{left}</strong><strong className="sd-stats-vnd">{right}</strong>',
    '<span className="sd-stats-label">{title}</span><strong className="sd-stats-thb"><AnimatedNumber value={left} duration={900}/></strong><strong className="sd-stats-vnd"><AnimatedNumber value={right} duration={950}/></strong>',
    'Thống kê mục tiêu');
  put(s,
    '  const chartGuides = useMemo(',
    '  const [chartRef, chartVisible] = useRevealOnView(`${team}:${month}:${employee}`);\n  const chartGuides = useMemo(',
    'Kích hoạt biểu đồ khi cuộn tới');
  putIfFound(s,
    '<div className="sd-progress-fill" style={{ width: `${fillWidth}%`, background: color }}/>',
    '<AnimatedProgressFill value={fillWidth} color={color}/>',
    'Thanh tiến độ mục tiêu');
  // Count percentages in both progress track and goal completion card.
  {
    let source = input.get(s);
    if (!source.includes('<AnimatedNumber value={percent(summary.ratio)} duration={1200}/>')) {
      const before = '<strong>{percent(summary.ratio)}</strong>';
      const count = source.split(before).length - 1;
      if (count !== 2) throw Error(`Phần trăm tiến độ: cần 2 vị trí, thực tế ${count}.`);
      source = source.replaceAll(before, '<strong><AnimatedNumber value={percent(summary.ratio)} duration={1200}/></strong>');
      input.set(s, source);
    }
  }
  putIfFound(s,
    '<span>Đã đạt <b>{vnd(summary.revenueVnd)}</b></span><span>Còn thiếu <b>{vnd(summary.remainingVnd)}</b></span>',
    '<span>Đã đạt <b><AnimatedNumber value={vnd(summary.revenueVnd)} duration={1000}/></b></span><span>Còn thiếu <b><AnimatedNumber value={vnd(summary.remainingVnd)} duration={1000}/></b></span>',
    'Chi tiết tiến độ');
  put(s,
    '<div className="sd-chart" aria-label="Biểu đồ doanh số theo ngày, mỗi tuần một màu, có đường trung bình và mục tiêu mỗi ngày">',
    '<div ref={chartRef} className={`sd-chart${chartVisible ? \' sd-countup-chart-visible\' : \'\'}`} aria-label="Biểu đồ doanh số theo ngày, mỗi tuần một màu, có đường trung bình và mục tiêu mỗi ngày">',
    'Vùng biểu đồ');
  {
    let source = input.get(s);
    const before = 'style={{ height: `${r.recorded && r.revenueThb > 0 ? Math.max(2, chartHeight(r.revenueThb)) : 0}%` }}>';
    const after = "style={{ '--sd-column-order': r.day - 1, height: `${r.recorded && r.revenueThb > 0 ? Math.max(2, chartHeight(r.revenueThb)) : 0}%` }}>";
    if (!source.includes(after)) {
      if (!source.includes(before)) throw Error('Cột biểu đồ đã khác bản hỗ trợ; không sửa nhầm logic doanh số.');
      source = source.replace(before,after);
      input.set(s,source);
    }
  }
  putIfFound(s,
    '<span className="sd-bar-label">{formatChartRevenue(r.revenueThb)}</span>',
    '<span className="sd-bar-label"><AnimatedNumber value={formatChartRevenue(r.revenueThb)} duration={1000}/></span>',
    'Số doanh số trên cột');
  putIfFound(s,
    '<div><span>Tiền hàng (780)</span><strong>{vnd(summary.revenue780)}</strong>',
    '<div><span>Tiền hàng (780)</span><strong><AnimatedNumber value={vnd(summary.revenue780)} duration={1000}/></strong>',
    'Quy đổi 780 (bản cũ)');
  putIfFound(s,
    '<div><span>Doanh số (780)</span><strong>{vnd(summary.revenue780)}</strong>',
    '<div><span>Doanh số (780)</span><strong><AnimatedNumber value={vnd(summary.revenue780)} duration={1000}/></strong>',
    'Quy đổi 780 (bản mới)');

  put(rank,
    "import EmployeeAvatar from './EmployeeAvatar';",
    "import EmployeeAvatar from './EmployeeAvatar';\nimport AnimatedNumber, { useRevealOnView } from '../../dashboard-shared/AnimatedNumber';",
    'Import animation bảng xếp hạng');
  put(rank,
    '  const [start, end] = rankingRange(period, today, customStart, customEnd);',
    '  const [start, end] = rankingRange(period, today, customStart, customEnd);\n  const [rankingRevealRef, rankingVisible] = useRevealOnView(`${team}:${start}:${end}:${warehouseId}`);',
    'Kích hoạt bảng xếp hạng khi cuộn tới');
  put(rank,
    '<div id="sd-ranking-visualization" className="sd-ranking-visualization">',
    '<div id="sd-ranking-visualization" ref={rankingRevealRef} className={`sd-ranking-visualization${rankingVisible ? \' sd-countup-ranking-visible\' : \'\'}`}>',
    'Vùng danh sách và biểu đồ xếp hạng');
  putIfFound(rank,
    '<td>{format.format(row.orders)}</td>',
    '<td>{index < 10 ? <AnimatedNumber value={format.format(row.orders)} duration={800}/> : format.format(row.orders)}</td>',
    'Số đơn trong Top 10');
  putIfFound(rank,
    '<strong className="sd-ranking-revenue">฿{format.format(row.revenueThb)}</strong>',
    '<strong className="sd-ranking-revenue">{index < 10 ? <AnimatedNumber value={`฿${format.format(row.revenueThb)}`} duration={900}/> : `฿${format.format(row.revenueThb)}`}</strong>',
    'Doanh số THB trong Top 10');
  putIfFound(rank,
    '<strong className="sd-ranking-revenue-vnd">{money.format(row.revenueThb * rate)} ₫</strong>',
    '<strong className="sd-ranking-revenue-vnd">{index < 10 ? <AnimatedNumber value={`${money.format(row.revenueThb * rate)} ₫`} duration={900}/> : `${money.format(row.revenueThb * rate)} ₫`}</strong>',
    'Doanh số VND trong Top 10');
  putIfFound(rank,
    '<strong className="sd-mobile-rank-number">{format.format(row.orders)}</strong>',
    '<strong className="sd-mobile-rank-number">{index < 10 ? <AnimatedNumber value={format.format(row.orders)} duration={800}/> : format.format(row.orders)}</strong>',
    'Mobile Top 10 số đơn');
  putIfFound(rank,
    '<strong className="sd-mobile-rank-amount">฿{format.format(row.revenueThb)}</strong>',
    '<strong className="sd-mobile-rank-amount">{index < 10 ? <AnimatedNumber value={`฿${format.format(row.revenueThb)}`} duration={900}/> : `฿${format.format(row.revenueThb)}`}</strong>',
    'Mobile Top 10 doanh số');
  putIfFound(rank,
    '<strong className="sd-ranking-chart-value">฿{format.format(row.revenueThb)}</strong>',
    '<strong className="sd-ranking-chart-value">{index < 10 ? <AnimatedNumber value={`฿${format.format(row.revenueThb)}`} duration={900}/> : `฿${format.format(row.revenueThb)}`}</strong>',
    'Giá trị Top 10 biểu đồ xếp hạng');
  putIfFound(rank,
    '<td className="sd-ranking-money">฿{format.format(totalRevenue)}</td>',
    '<td className="sd-ranking-money"><AnimatedNumber value={`฿${format.format(totalRevenue)}`} duration={1000}/></td>',
    'Tổng doanh số THB bảng xếp hạng');
  putIfFound(rank,
    '<td className="sd-ranking-money">{money.format(totalRevenue * rate)} ₫</td>',
    '<td className="sd-ranking-money"><AnimatedNumber value={`${money.format(totalRevenue * rate)} ₫`} duration={1000}/></td>',
    'Tổng doanh số VND bảng xếp hạng');

  put(wh,
    "import DashboardHeader from '../dashboard-shared/DashboardHeader';",
    "import DashboardHeader from '../dashboard-shared/DashboardHeader';\nimport AnimatedNumber from '../dashboard-shared/AnimatedNumber';",
    'Import animation Cơ sở');
  for (const [before, after, title] of [
    ["<strong>{ready?number(totals.activeCount):'—'}</strong>", "<strong><AnimatedNumber value={ready?number(totals.activeCount):'—'}/></strong>", 'Số cơ sở'],
    ["<strong>{ready?number(totals.orders):'—'}</strong>", "<strong><AnimatedNumber value={ready?number(totals.orders):'—'}/></strong>", 'Số đơn Cơ sở'],
    ["<strong>{ready?thb(totals.salesThb):'—'}</strong>", "<strong><AnimatedNumber value={ready?thb(totals.salesThb):'—'}/></strong>", 'Doanh số Cơ sở'],
    ["<strong>{ready&&totals.revenueThb!==null?vnd(Math.round(totals.revenueThb*rate)):'—'}</strong>", "<strong><AnimatedNumber value={ready&&totals.revenueThb!==null?vnd(Math.round(totals.revenueThb*rate)):'—'}/></strong>", 'Doanh thu Cơ sở'],
  ]) put(wh,before,after,title);

  // Legacy, independent Sale monthly view (may not be routed in current UI).
  putIfFound(sale,
    "import { useEffect, useMemo, useState } from 'react';",
    "import { useEffect, useMemo, useState } from 'react';\nimport AnimatedNumber from '../dashboard-shared/AnimatedNumber';",
    'Import animation trang Sale cũ');
  for (const [before,after,title] of [
    ['<strong>{money(summary.revenueThb)}</strong>', '<strong><AnimatedNumber value={money(summary.revenueThb)}/></strong>', 'Sale tổng THB'],
    ["<strong>{money(summary.revenueVnd,'đ')}</strong>", "<strong><AnimatedNumber value={money(summary.revenueVnd,'đ')}/></strong>", 'Sale tổng VND'],
    ['<strong>{showPercent(summary.ratio)}</strong>', '<strong><AnimatedNumber value={showPercent(summary.ratio)}/></strong>', 'Sale phần trăm mục tiêu'],
  ]) putAllIfFound(sale,before,after,title);
} catch (error) { fail(error.message); }

const tests = [
  ['KPI Marketing & Sale', input.get(s).includes('<AnimatedNumber value={value}/>')],
  ['Thống kê mục tiêu', input.get(s).includes('<AnimatedNumber value={left}')],
  ['Thanh tiến độ', input.get(s).includes('<AnimatedProgressFill value={fillWidth}')],
  ['Biểu đồ khi cuộn tới', input.get(s).includes('sd-countup-chart-visible')],
  ['Số doanh số trên cột', input.get(s).includes('value={formatChartRevenue(r.revenueThb)}')],
  ['Bảng xếp hạng top 10', input.get(rank).includes('sd-countup-ranking-visible')],
  ['KPI Cơ sở', input.get(wh).includes('value={ready?thb(totals.salesThb)')],
];
for (const [name, okay] of tests) console.log(`${okay ? 'PASS' : 'FAIL'}: ${name}`);
if (tests.some(([, okay])=>!okay)) fail('Kiểm tra thiếu thành phần. Chưa ghi đè file.');
if (check) {console.log('V19.46 ĐÃ CÀI ĐỦ – kiểm tra hoàn tất (không ghi file).');process.exit(0);}

const changed = files.filter(rel => input.get(rel) !== fs.readFileSync(path.join(root, ...rel.split('/')), 'utf8'));
if (!changed.length) {console.log('V19.46 đã cài đủ, không có file JSX cần sửa.');process.exit(0);}
const backupRel = `.pixelalbum-backups/v19-46-${new Date().toISOString().replace(/[:.]/g,'-')}`;
for (const rel of changed) {
  const from = path.join(root,...rel.split('/'));
  const backup = path.join(root, backupRel,...rel.split('/'));
  fs.mkdirSync(path.dirname(backup), {recursive:true});
  fs.copyFileSync(from,backup);
}
for (const rel of changed) fs.writeFileSync(path.join(root,...rel.split('/')),input.get(rel),'utf8');
fs.mkdirSync(path.join(root,'.pixelalbum-backups'),{recursive:true});
fs.writeFileSync(path.join(root,'.pixelalbum-backups','v19-46-latest.json'),JSON.stringify({backupRel,files:changed},null,2));
console.log(`ĐÃ CÀI V19.46 (${changed.length} file JSX).`);
console.log(`Sao lưu: ${backupRel}`);
console.log('Kiểm tra: node .\\scripts\\install-v19-46.mjs --check');
console.log('Build: npm run build');
