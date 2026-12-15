import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';

// V19.57: only front-end. Preflight ALL transformations before writing.
const root = process.cwd();
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const checkMode = process.argv.includes('--check');
const copies = [
  'src/features/sales/models/dailyRankFromReport.js',
  'src/features/sales/tests/dailyRankFromReport.test.js',
  'src/features/sales/V19_57_WeeklyColors_OrderRank.css',
];
const edited = [
  'src/features/sales/SalesDashboard.jsx',
  'src/features/sales/realSalesAdapter.js',
  'src/features/sale/saleMarketingAdapter.js',
];
const payload = path.join(scriptDir, 'v19-57-payload');
function file(rel) { return path.join(root, ...rel.split('/')); }
function fatal(message) { console.error('LỖI V19.57:', message); process.exit(1); }
function sha(content) { return crypto.createHash('sha256').update(content).digest('hex'); }
function print(message) { console.log(message); }
function uniqueReplace(source, needle, replacement, label) {
  if (!source.includes(needle)) throw new Error(`Không tìm thấy điểm sửa ${label}; source trên máy khác bản hỗ trợ.`);
  if (source.indexOf(needle) !== source.lastIndexOf(needle)) throw new Error(`Điểm sửa ${label} xuất hiện nhiều lần, không dám ghi đè.`);
  return source.replace(needle, replacement);
}
function oneRegex(source, regex, replacement, label) {
  const all = [...source.matchAll(new RegExp(regex.source, regex.flags.includes('g') ? regex.flags : regex.flags + 'g'))];
  if (all.length !== 1) throw new Error(`Cần 1 điểm sửa ${label} nhưng tìm thấy ${all.length}.`);
  return source.replace(regex, replacement);
}
function patchSalesCorrect(source) {
  // Patch using the exact HTML-attribute form in repository source, not JS template expression.
  const colorMatch = /const WEEK_CHART_COLORS = \[[^;\n]+\];/;
  source = oneRegex(source, colorMatch,
    "const WEEK_CHART_COLORS = ['#4979AC', '#198F85', '#7565B4', '#AA702A', '#A65D7A', '#276B94'];", 'màu theo tuần');
  source = oneRegex(source, /import '\.\/V19_44_RealSales\.css';\r?\n/, m => `${m}import './V19_57_WeeklyColors_OrderRank.css';\n`, 'import CSS');
  source = oneRegex(source, /^import \{ fetchDailyRanks \} from '\.\/dailyRanksService';\r?\n/m, '', 'bỏ import ranks cũ');
  source = oneRegex(source, /^\s*const \[dailyRanksState, setDailyRanksState\] = useState\(\{ key: '', ranks: \{\}, error: '' \}\);\r?\n/m, '', 'bỏ state ranks cũ');
  const from = source.indexOf('  // Thứ hạng của người được chọn theo DOANH SỐ GỐC từng ngày');
  const to = source.indexOf('  // Xếp hạng tuần dùng số Doanh số GỐC', from);
  if (from < 0 || to < 0 || to < from || !source.slice(from,to).includes('fetchDailyRanks(')) throw new Error('Không tìm thấy effect API xếp hạng ngày cũ, không thay đổi code.');
  source = source.slice(0, from) + `  // V19.57: hạng ngày đồng bộ trực tiếp từ dữ liệu sale-report của biểu đồ.\n\n` + source.slice(to);
  source = uniqueReplace(source, `rows: result.rows, error: '', updatedAt: result.updatedAt`, `rows: result.rows, dailyRanks: result.dailyRanks || {}, error: '', updatedAt: result.updatedAt`, 'lưu rank từ báo cáo');
  source = uniqueReplace(source, `const dailyRanks = dailyRanksState.key === requestKey ? dailyRanksState.ranks : {};`, `const dailyRanks = salesState.requestKey === requestKey ? (salesState.dailyRanks || {}) : {};`, 'rank từ salesState');
  source = uniqueReplace(source, `const dailyRanksError = dailyRanksState.key === requestKey ? dailyRanksState.error : '';`, `const dailyRanksError = ''; // V19.57: Không còn lỗi API rank riêng.`, 'bỏ lỗi ranks cũ');
  const labelAnchor = `{r.recorded && <span className="sd-bar-label"><AnimatedNumber value={formatChartRevenue(r.revenueThb)} duration={1000}/></span>}`;
  source = uniqueReplace(source, labelAnchor,
    `${labelAnchor}\n                    {r.recorded && r.revenueThb > 0 && <span className="sd-bar-stats-v1957" aria-hidden="true">\n                      <span className="sd-bar-orders-v1957" title={\`Số đơn: \${r.orders ?? 'Chưa có'}\`}>{Number.isSafeInteger(r.orders) ? r.orders : '—'}</span>\n                      <span className="sd-bar-rank-v1957" title="Hạng ngày theo doanh số gốc Pancake">{rankLabel(r.date)}</span>\n                    </span>}`, 'nội dung trong cột');
  source = uniqueReplace(source, `aria-label="Biểu đồ doanh số theo ngày, mỗi tuần một màu, có đường trung bình và mục tiêu mỗi ngày"`,
    `aria-label="Biểu đồ doanh số theo ngày: mỗi tuần một màu, số đơn ở trên và xếp hạng ở dưới trong cột"`, 'nhãn chart');
  return source;
}
function patchMarketing(source) {
  source = `import { dailyRanksFromReport } from './models/dailyRankFromReport';\n` + source;
  source = uniqueReplace(source,
    `rows: data.employeeDaily.filter((row) => row.employeeId === employeeId),`,
    `rows: data.employeeDaily.filter((row) => row.employeeId === employeeId),\n    dailyRanks: dailyRanksFromReport(data, employeeId, 'marketing'),`,
    'marketing daily ranks');
  return source;
}
function patchSale(source) {
  source = `import { dailyRanksFromReport } from '../sales/models/dailyRankFromReport';\n` + source;
  source = uniqueReplace(source,
    `rows: converted.employeeDaily.filter((row) => row.employeeId === employeeId),`,
    `rows: converted.employeeDaily.filter((row) => row.employeeId === employeeId),\n    dailyRanks: dailyRanksFromReport(converted, employeeId, 'sale'),`,
    'sale daily ranks');
  return source;
}

function isInstalled() {
  return fs.existsSync(file(copies[0])) && fs.existsSync(file(copies[2])) && edited.every((rel)=> {
    if (!fs.existsSync(file(rel))) return false;
    const data=fs.readFileSync(file(rel),'utf8');
    return rel.endsWith('SalesDashboard.jsx') ? data.includes('sd-bar-stats-v1957') && data.includes('V19_57_WeeklyColors_OrderRank.css') && !data.includes('fetchDailyRanks(')
      : data.includes('dailyRanksFromReport(');
  });
}
if (!fs.existsSync(file('package.json'))) fatal('Hãy chạy tại thư mục birthday-search chứa package.json.');
for(const rel of edited) if(!fs.existsSync(file(rel))) fatal(`Không tìm thấy ${rel}.`);
if (checkMode) {
  const c = {
    'Biểu đồ có số đơn và hạng trong cột': fs.readFileSync(file(edited[0]),'utf8').includes('sd-bar-stats-v1957'),
    'CSS biểu đồ tải sau các bản cũ': fs.readFileSync(file(edited[0]),'utf8').includes('V19_57_WeeklyColors_OrderRank.css'),
    'Không gọi API rank ngày khác nguồn': !fs.readFileSync(file(edited[0]),'utf8').includes('fetchDailyRanks('),
    'Marketing dùng rank cùng doanh số': fs.readFileSync(file(edited[1]),'utf8').includes('dailyRanksFromReport(data'),
    'Sale dùng rank cùng doanh số': fs.readFileSync(file(edited[2]),'utf8').includes('dailyRanksFromReport(converted'),
    'Đã cài model và stylesheet': fs.existsSync(file(copies[0])) && fs.existsSync(file(copies[2])),
  };
  for (const [name, ok] of Object.entries(c)) print(`${ok ? 'PASS' : 'FAIL'}: ${name}`);
  if (Object.values(c).every(Boolean)) { print('ĐÃ CÀI ĐỦ V19.57'); process.exit(0); }
  fatal('V19.57 chưa cài đủ. Hãy chạy node .\\scripts\\install-v19-57.mjs');
}
if (isInstalled()) { print('V19.57 đã cài sẵn. Không ghi file lần nữa.'); process.exit(0); }
for(const rel of copies) if(!fs.existsSync(path.join(payload,...rel.split('/')))) fatal(`ZIP thiếu file ${rel}`);
for(const rel of copies) if(fs.existsSync(file(rel))) fatal(`Đã có file ${rel} nhưng V19.57 chưa cài đủ; không dám ghi đè.`);
// PREPARE, no writes until ALL markers validated.
let patches;
try {
  patches = [
    patchSalesCorrect(fs.readFileSync(file(edited[0]), 'utf8')),
    patchMarketing(fs.readFileSync(file(edited[1]), 'utf8')),
    patchSale(fs.readFileSync(file(edited[2]), 'utf8')),
  ];
} catch(error) { fatal(error.message); }
const backup = path.join(root, '.pixelalbum-backups', `v19-57-${new Date().toISOString().replace(/[:.]/g,'-')}`);
const manifest = { version: 'V19.57', edited: [], created: copies };
try {
  for (let i=0;i<edited.length;i++) {
    const rel=edited[i], original=fs.readFileSync(file(rel),'utf8');
    const dest=path.join(backup,...rel.split('/'));
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    fs.writeFileSync(dest,original,'utf8');
    manifest.edited.push({ path:rel, beforeSha:sha(original), afterSha:sha(patches[i]) });
  }
  fs.writeFileSync(path.join(backup, 'manifest.json'), JSON.stringify(manifest,null,2),'utf8');
  const changed=[];
  try {
    for(let i=0;i<edited.length;i++) {fs.writeFileSync(file(edited[i]),patches[i],'utf8');changed.push(edited[i]);}
    for(const rel of copies) {fs.mkdirSync(path.dirname(file(rel)),{recursive:true});fs.copyFileSync(path.join(payload,...rel.split('/')),file(rel));changed.push(rel);}
  } catch(err) {
    for(const rel of changed) {
      if (edited.includes(rel)) fs.copyFileSync(path.join(backup,...rel.split('/')),file(rel));
      else fs.rmSync(file(rel),{force:true});
    }
    throw err;
  }
  print('ĐÃ CÀI ĐỦ V19.57. Sao lưu tại ' + path.relative(root,backup));
  print('Đã sửa: Marketing, Sale, biểu đồ (số đơn + hạng), màu tuần. KHÔNG thay đổi backend.');
  print('Bước tiếp theo: node .\\scripts\\install-v19-57.mjs --check');
} catch(err) { fatal('Không cài được: ' + err.message); }
