/**
 * V19.45 — Thêm lịch chọn ngày và khoảng ngày cho các báo cáo có dropdown THỜI GIAN.
 * Chỉ thay những điểm JSX/model đã xác minh; không sửa logic API hoặc tháng mục tiêu.
 * Chạy từ thư mục gốc birthday-search: node .\\scripts\\install-v19-45.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.cwd();
const checkOnly = process.argv.includes('--check');
const sourceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sharedFiles = [
  'src/features/dashboard-shared/ReportPeriodPicker.jsx',
  'src/features/dashboard-shared/ReportPeriodPicker.css',
];
const editedFiles = [
  'src/features/sales/components/SalesRanking.jsx',
  'src/features/sales/models/salesRankingModel.js',
  'src/features/warehouse/WarehouseDashboard.jsx',
  'src/features/warehouse/models/warehouseModel.js',
];
const status = (label, good) => console.log(`${good ? 'PASS' : 'FAIL'}: ${label}`);
function fail(message) { console.error('LỖI:', message); process.exit(1); }
if (!fs.existsSync(path.join(root, 'package.json')) || !fs.existsSync(path.join(root, 'src', 'features'))) {
  fail('Mở Terminal tại thư mục gốc birthday-search (cạnh package.json), không chạy trong scripts.');
}

const pending = new Map();
for (const rel of editedFiles) {
  const full = path.join(root, ...rel.split('/'));
  if (!fs.existsSync(full)) fail(`Không tìm thấy ${rel}. Không sửa file nào.`);
  pending.set(rel, fs.readFileSync(full, 'utf8'));
}

function requireLineReplacement(rel, predicate, replacement, title) {
  const original = pending.get(rel);
  if (original.includes(replacement.trim())) return;
  const lines = original.split('\n');
  const matching = lines.flatMap((line, index) => predicate(line) ? [index] : []);
  if (matching.length !== 1) throw new Error(`${title}: tìm thấy ${matching.length} vị trí thay vì 1 trong ${rel}. Không ghi đè source khác phiên bản.`);
  const indent = lines[matching[0]].match(/^\s*/)[0];
  lines[matching[0]] = indent + replacement.trim();
  pending.set(rel, lines.join('\n'));
}
function replaceOnce(rel, before, after, title) {
  const source = pending.get(rel);
  if (source.includes(after)) return;
  if (!source.includes(before)) throw new Error(`Không tìm thấy ${title} trong ${rel}. Không ghi đè source khác phiên bản.`);
  pending.set(rel, source.replace(before, after));
}
try {
  const rankingModel = 'src/features/sales/models/salesRankingModel.js';
  requireLineReplacement(rankingModel,
    line => line.includes("['lastWeek', 'Tuần trước']") && line.includes("['custom', 'Tùy chỉnh']"),
    "['lastWeek', 'Tuần trước'], ['thisMonth', 'Tháng này'], ['lastMonth', 'Tháng trước'], ['single', 'Chọn ngày'], ['custom', 'Tùy chỉnh'],",
    'Danh sách thời gian bảng xếp hạng');
  replaceOnce(rankingModel,
    "case 'custom': return [customStart, customEnd];",
    "case 'single': return [customStart, customStart];\n    case 'custom': return [customStart, customEnd];",
    'Khoảng ngày bảng xếp hạng');

  const warehouseModel = 'src/features/warehouse/models/warehouseModel.js';
  requireLineReplacement(warehouseModel,
    line => line.includes("['custom','Tùy chọn ngày']") && !line.includes("['single'") || (line.includes("['custom','Tùy chỉnh']") && !line.includes("['single'")),
    "['single','Chọn ngày'], ['custom','Tùy chỉnh'],",
    'Danh sách thời gian Cơ sở');
  replaceOnce(warehouseModel,
    "case 'custom': return [start,end];",
    "case 'single': return [start,start];\n    case 'custom': return [start,end];",
    'Khoảng ngày Cơ sở');

  const ranking = 'src/features/sales/components/SalesRanking.jsx';
  replaceOnce(ranking,
    "import EmployeeSearch from './EmployeeSearch';",
    "import EmployeeSearch from './EmployeeSearch';\nimport ReportPeriodPicker from '../../dashboard-shared/ReportPeriodPicker';",
    'Import lịch bảng xếp hạng');
  requireLineReplacement(ranking,
    line => line.includes('<label className="sd-field"><span>THỜI GIAN</span><select value={period}') && line.includes('PERIODS.map'),
    '<ReportPeriodPicker value={period} onChange={setPeriod} start={customStart} end={customEnd} onDatesChange={(from, to) => { setCustomStart(from); setCustomEnd(to); }} today={today} options={PERIODS} fieldClass="sd-field"/>',
    'Dropdown thời gian bảng xếp hạng');
  requireLineReplacement(ranking,
    line => /\{period\s*===\s*'custom'\s*&&/.test(line) && line.includes('sd-ranking-dates'),
    '{/* Lịch một ngày và khoảng ngày đã chuyển sang ReportPeriodPicker. */}',
    'Ngày tùy chỉnh bảng xếp hạng');

  const warehouse = 'src/features/warehouse/WarehouseDashboard.jsx';
  replaceOnce(warehouse,
    "import DashboardHeader from '../dashboard-shared/DashboardHeader';",
    "import DashboardHeader from '../dashboard-shared/DashboardHeader';\nimport ReportPeriodPicker from '../dashboard-shared/ReportPeriodPicker';",
    'Import lịch Cơ sở');
  requireLineReplacement(warehouse,
    line => line.includes('<label className="wh-field"><span>THỜI GIAN</span><select value={period}') && line.includes('PERIODS.map'),
    '<ReportPeriodPicker value={period} onChange={setPeriod} start={start} end={end} onDatesChange={(from, to) => { setStart(from); setEnd(to); }} today={today} options={PERIODS} fieldClass="wh-field"/>',
    'Dropdown thời gian Cơ sở');
  requireLineReplacement(warehouse,
    line => /\{period\s*===\s*'custom'\s*&&/.test(line) && line.includes('type="date"'),
    '{/* Lịch một ngày và khoảng ngày đã chuyển sang ReportPeriodPicker. */}',
    'Ngày tùy chỉnh Cơ sở');
  const wareSource = pending.get(warehouse);
  const oldGrid = "className={`wh-filters${period==='custom'?' wh-filters-custom':''}`}";
  const newGrid = 'className="wh-filters"';
  if (wareSource.includes(oldGrid)) pending.set(warehouse, wareSource.replace(oldGrid, newGrid));
  else if (!wareSource.includes(newGrid)) throw new Error('Không xác định được layout bộ lọc Cơ sở; không thay đổi dữ liệu.');

} catch (error) { fail(error.message); }

for (const rel of sharedFiles) {
  const src = path.join(sourceRoot, ...rel.split('/'));
  if (!fs.existsSync(src)) fail(`Gói cài thiếu ${rel}; phải chép cả thư mục src và scripts từ ZIP.`);
}

const validators = [
  ['Marketing / Sale: bộ lọc dùng chung', pending.get(editedFiles[0]).includes('<ReportPeriodPicker value={period}')],
  ['Marketing / Sale: chọn một ngày', pending.get(editedFiles[1]).includes("case 'single': return [customStart, customStart]")],
  ['Cơ sở: bộ lọc dùng chung', pending.get(editedFiles[2]).includes('<ReportPeriodPicker value={period}')],
  ['Cơ sở: chọn một ngày', pending.get(editedFiles[3]).includes("case 'single': return [start,start]")],
  ['Không còn hai ô ngày cũ trong Ranking', !pending.get(editedFiles[0]).includes('className="sd-ranking-dates"')],
  ['Không còn hai ô ngày cũ trong Cơ sở', !pending.get(editedFiles[2]).includes("max={today} value={start} onChange={e=>setStart")],
];
for (const [title, good] of validators) status(title, good);
if (validators.some(([, good]) => !good)) fail('Chưa đủ điều kiện cập nhật, không ghi file.');
if (checkOnly) {
  for (const rel of sharedFiles) status(`Đã có ${rel}`, fs.existsSync(path.join(root, ...rel.split('/'))));
  console.log('CHECK hoàn tất. Không thay đổi file.');
  process.exit(sharedFiles.every((rel) => fs.existsSync(path.join(root, ...rel.split('/')))) ? 0 : 1);
}

const changed = editedFiles.filter(rel => fs.readFileSync(path.join(root, ...rel.split('/')), 'utf8') !== pending.get(rel));
const newShared = sharedFiles.filter(rel => !fs.existsSync(path.join(root, ...rel.split('/'))));
const updatedShared = sharedFiles.filter(rel => {
  const original = path.join(root, ...rel.split('/'));
  const packaged = path.join(sourceRoot, ...rel.split('/'));
  return fs.existsSync(original) && fs.readFileSync(original, 'utf8') !== fs.readFileSync(packaged, 'utf8');
});
if (!changed.length && !newShared.length && !updatedShared.length) {
  console.log('ĐÃ CÀI ĐỦ V19.45 — không cần chạy lại.');
  process.exit(0);
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const backupRel = `.pixelalbum-backups/v19-45-${stamp}`;
const backupRoot = path.join(root, backupRel);
const previous = [...changed, ...updatedShared];
for (const rel of previous) {
  const backup = path.join(backupRoot, ...rel.split('/'));
  fs.mkdirSync(path.dirname(backup), { recursive: true });
  fs.copyFileSync(path.join(root, ...rel.split('/')), backup);
}
for (const rel of changed) fs.writeFileSync(path.join(root, ...rel.split('/')), pending.get(rel), 'utf8');
for (const rel of sharedFiles) {
  const dest = path.join(root, ...rel.split('/'));
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(path.join(sourceRoot, ...rel.split('/')), dest);
}
fs.mkdirSync(path.join(root, '.pixelalbum-backups'), { recursive: true });
fs.writeFileSync(path.join(root, '.pixelalbum-backups', 'v19-45-latest.json'), JSON.stringify({backupRel, previous, newShared}, null, 2));
console.log('ĐÃ CÀI V19.45 vào Dashboard.');
console.log('File đã sửa:', changed.join(', ') || '(không có)');
console.log('Lịch dùng chung:', sharedFiles.join(', '));
console.log('Sao lưu:', backupRel);
console.log('Chạy tiếp: node .\\scripts\\install-v19-45.mjs --check && npm run build && npm run dev');
