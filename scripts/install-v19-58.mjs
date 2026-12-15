import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

// V19.58: patch an installed V19.57. Validate before writing anything.
const root = process.cwd();
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const checkOnly = process.argv.includes('--check');
const sourceRel = 'src/features/sales/SalesDashboard.jsx';
const cssRel = 'src/features/sales/V19_58_Chart_Weekly_Fix.css';
const cssPayload = path.join(scriptDir, 'v19-58-payload', ...cssRel.split('/'));
const sourcePath = path.join(root, ...sourceRel.split('/'));
const cssPath = path.join(root, ...cssRel.split('/'));
const marker = 'V19_58_Chart_Weekly_Fix.css';
const oldColors = /const WEEK_CHART_COLORS\s*=\s*\[[^\]\r\n]*\];/g;
const newColors = "const WEEK_CHART_COLORS = ['#396BA5', '#0F8279', '#7154A6', '#AF672C', '#A34A6A', '#306C85'];";
const oldStats = ['sd-bar-stats-v1957', 'sd-bar-orders-v1957', 'sd-bar-rank-v1957'];
const newStats = ['sd-bar-stats-v1958', 'sd-bar-orders-v1958', 'sd-bar-rank-v1958'];
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
function fail(message) { console.error('LỖI V19.58:', message); process.exit(1); }
function assertOne(source, token, name) {
  const at = source.indexOf(token);
  if (at < 0 || source.indexOf(token, at + token.length) >= 0) throw new Error(`Cần đúng 1 vị trí ${name}, nhưng source khác bản hỗ trợ.`);
  return at;
}
function check(src) {
  return {
    'Đã nạp CSS V19.58 sau các bản cũ': src.includes(`import './${marker}';`),
    'Đã xóa thuộc tính tạo hạng lặp': !src.includes('data-daily-rank='),
    'Số đơn riêng ở trên': src.includes('sd-bar-orders-v1958'),
    'Xếp hạng riêng ở dưới': src.includes('sd-bar-rank-v1958'),
    'Số đơn và hạng không còn dùng thẻ cũ': !src.includes('sd-bar-stats-v1957'),
    'Màu tuần có sáu mức riêng': src.includes(newColors),
    'Bảng màu và nhãn CSS đã có': fs.existsSync(cssPath) && fs.readFileSync(cssPath, 'utf8').includes('sd-bar-stats-v1958'),
  };
}
if (!fs.existsSync(path.join(root, 'package.json'))) fail('Hãy chạy tại thư mục gốc birthday-search (có package.json).');
if (!fs.existsSync(sourcePath)) fail(`Không tìm thấy ${sourceRel}.`);
const before = fs.readFileSync(sourcePath, 'utf8');
if (checkOnly) {
  const found = check(before);
  for (const [name, okay] of Object.entries(found)) console.log(`${okay ? 'PASS' : 'FAIL'}: ${name}`);
  if (Object.values(found).every(Boolean)) { console.log('ĐÃ CÀI ĐỦ V19.58'); process.exit(0); }
  fail('Chưa cài đủ V19.58.');
}
if (Object.values(check(before)).every(Boolean)) {
  console.log('V19.58 đã cài sẵn; không sửa trùng.'); process.exit(0);
}
if (!before.includes("import './V19_57_WeeklyColors_OrderRank.css';") || !before.includes('sd-bar-stats-v1957')) {
  fail('Cần cài V19.57 trước; không thấy nhãn biểu đồ V19.57. Không sửa bất kỳ file nào.');
}
if (before.includes(`import './${marker}';`) || fs.existsSync(cssPath)) {
  fail('Phát hiện V19.58 cài dở hoặc file CSS trùng tên. Hãy sao lưu và kiểm tra source trước khi cài lại.');
}
if (!fs.existsSync(cssPayload)) fail(`Gói ZIP thiếu file ${cssRel}. Hãy chép toàn bộ thư mục scripts từ ZIP.`);
let after = before;
try {
  // Keep line ending type unchanged, incl. CRLF (Windows).
  const eol = before.includes('\r\n') ? '\r\n' : '\n';
  const importOld = "import './V19_57_WeeklyColors_OrderRank.css';";
  assertOne(after, importOld, 'import CSS V19.57');
  after = after.replace(importOld, `${importOld}${eol}import './${marker}';`);
  const colorMatches = [...after.matchAll(oldColors)];
  if (colorMatches.length !== 1) throw new Error('Không tìm được duy nhất khai báo WEEK_CHART_COLORS.');
  after = after.replace(oldColors, newColors);
  // V19.57 uses one JSX attribute holding a nested template literal.
  // Remove the *whole attribute*, not CSS-only hiding; this prevents legacy
  // ::after badges from being emitted by any older CSS import or late style.
  const attribute = 'data-daily-rank=';
  const begin = assertOne(after, attribute, 'thuộc tính rank cũ');
  const end = after.indexOf(' className={`sd-bar ', begin);
  if (end <= begin || end - begin > 550) throw new Error('Không xác định được cuối thuộc tính rank cũ; không ghi file.');
  const removed = after.slice(begin, end);
  if (!removed.includes('dailyRanks[r.date]') || !removed.includes(' ? `#')) throw new Error('Định dạng thuộc tính rank cũ khác mẫu V19.57.');
  after = after.slice(0,begin) + after.slice(end + 1);
  for (let i = 0; i < oldStats.length; i++) {
    assertOne(after, oldStats[i], oldStats[i]);
    after = after.replace(oldStats[i], newStats[i]);
  }
  // Add a local copy of the color to the bar itself so it cannot lose the
  // weekly color through CSS inheritance, and mark the week for debugging.
  const oldStyle = "style={{ '--sd-column-order': r.day - 1, height:";
  const newStyle = "style={{ '--sd-chart-week-color': WEEK_CHART_COLORS[weekIndex % WEEK_CHART_COLORS.length], '--sd-column-order': r.day - 1, height:";
  assertOne(after, oldStyle, 'style màu trong cột');
  after = after.replace(oldStyle, newStyle);
  const sourceClass = "className={`sd-bar-col ${dayIndex === 0 && weekIndex > 0 ? 'sd-bar-col-week-start' : ''}`}";
  assertOne(after, sourceClass, 'cột biểu đồ');
  after = after.replace(sourceClass, `data-week-number={weekIndex + 1}${eol}                ${sourceClass}`);
  // Pre-write checks must pass except CSS not yet on disk.
  const tentative = check(after);
  for (const [name, ok] of Object.entries(tentative)) {
    if (name !== 'Bảng màu và nhãn CSS đã có' && !ok) throw new Error(`Kiểm tra trước ghi thất bại: ${name}`);
  }
} catch (err) { fail(err.message); }

const backup = path.join(root, '.pixelalbum-backups', `v19-58-${new Date().toISOString().replace(/[:.]/g, '-')}`);
const backupSource = path.join(backup, ...sourceRel.split('/'));
const manifest = {version:'V19.58',source:sourceRel,created:cssRel,originalSha:sha(before),updatedSha:sha(after)};
try {
  fs.mkdirSync(path.dirname(backupSource), {recursive:true});
  fs.writeFileSync(backupSource, before, 'utf8');
  fs.writeFileSync(path.join(backup,'manifest.json'), JSON.stringify(manifest,null,2),'utf8');
  let cssCopied = false;
  try {
    fs.mkdirSync(path.dirname(cssPath), {recursive:true});
    fs.copyFileSync(cssPayload, cssPath); cssCopied = true;
    fs.writeFileSync(sourcePath, after,'utf8');
  } catch(err) {
    fs.writeFileSync(sourcePath, before,'utf8');
    if (cssCopied) fs.rmSync(cssPath,{force:true});
    throw err;
  }
  const done = check(fs.readFileSync(sourcePath,'utf8'));
  if (!Object.values(done).every(Boolean)) throw new Error('Kiểm tra sau ghi thất bại; có thể hoàn nguyên bằng script remove-v19-58.mjs.');
  for (const name of Object.keys(done)) console.log(`PASS: ${name}`);
  console.log('ĐÃ CÀI ĐỦ V19.58');
  console.log(`Backup: ${path.relative(root,backup)}`);
} catch(err) { fail('Không hoàn tất cài đặt: '+err.message); }
