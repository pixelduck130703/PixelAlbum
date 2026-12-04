/**
 * V19.37 installer: run at repository root with node .\scripts\install-v19-37.mjs
 * Patches only App.jsx + two goal routes. Keeps existing LiquidGlass.css untouched.
 * Does not change any .env or deploy to GitHub.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rels = [
  'src/App.jsx',
  'server/routes/salesTargets.js',
  'server/routes/saleTargets.js',
];
const css = 'src/features/dashboard-shared/LiquidGlassV1937Fix.css';
const middleware = 'server/middleware/goalsPublicWrite.js';
const originalTheme = 'src/features/dashboard-shared/LiquidGlass.css';
function fail(message) { console.error(`\n[V19.37] ${message}`); process.exit(1); }
function abs(rel) { return path.join(root, ...rel.split('/')); }
function count(s, sub) { return s.split(sub).length - 1; }

if (!fs.existsSync(abs('package.json')) || !fs.existsSync(abs('src/App.jsx'))) fail('Hãy giải nén ZIP vào thư mục GỐC PixelAlbum (chứa package.json).');
for (const file of [css, middleware, originalTheme, ...rels]) {
  if (!fs.existsSync(abs(file))) fail(`Thiếu ${file}. Chưa sửa file nào.`);
}
const old = Object.fromEntries(rels.map(rel => [rel, fs.readFileSync(abs(rel), 'utf8')]));
const changed = {};

function updateApp(input) {
  const statement = "import './features/dashboard-shared/LiquidGlassV1937Fix.css';";
  if (input.includes(statement)) return input;
  const rg = /import\s+['"]\.\/features\/dashboard-shared\/LiquidGlass\.css['"]\s*;?/;
  const result = input.replace(rg, match => match + '\n' + statement);
  if (result === input) fail('App.jsx chưa import LiquidGlass.css. Hãy cài theme V19.35 trước.');
  return result;
}
function updateGoalRoute(input, endpoint) {
  if (input.includes("require('../middleware/goalsPublicWrite')")) return input;
  const authImport = "const verifyAdminToken = require('../middleware/auth');";
  if (count(input, authImport) !== 1) fail(`Không nhận ra middleware admin ở ${endpoint}; chưa sửa file nào.`);
  const lines = input.includes('\r\n') ? '\r\n' : '\n';
  let out = input.replace(authImport, "const { verifyGoalsWrite, canEditGoals } = require('../middleware/goalsPublicWrite');");
  out = out.replace(/^const jwt = require\('jsonwebtoken'\);\r?\n/m, '');
  const fn = /function canEdit\(req\)\s*\{[\s\S]*?\r?\n\}/;
  if ((out.match(fn) || []).length !== 1) fail(`Không nhận ra hàm canEdit ở ${endpoint}.`);
  out = out.replace(fn, 'const canEdit = canEditGoals;');
  const before = `router.put('${endpoint}', verifyAdminToken,`;
  if (count(out, before) !== 1) fail(`Không tìm thấy route ghi mục tiêu ${endpoint}.`);
  out = out.replace(before, `router.put('${endpoint}', verifyGoalsWrite,`);
  out = out.replace(/\/\/ Không sử dụng salesReadAccess cho ghi, kể cả khi bật SALES_PUBLIC_READ\./g,
    '// Quyền ghi admin theo mặc định; có thể bật public qua SALES_PUBLIC_TARGETS_WRITE.');
  out = out.replace(/\/\/ GET có thể công khai khi SALES_PUBLIC_READ, nhưng PUT luôn yêu cầu quyền admin\./g,
    '// PUT dùng admin theo mặc định; chế độ public cần bật hai biến môi trường.');
  return out;
}

changed['src/App.jsx'] = updateApp(old['src/App.jsx']);
changed['server/routes/salesTargets.js'] = updateGoalRoute(old['server/routes/salesTargets.js'], '/api/sales/targets');
changed['server/routes/saleTargets.js'] = updateGoalRoute(old['server/routes/saleTargets.js'], '/api/sales/sale-targets');
const need = rels.filter(rel => changed[rel] !== old[rel]);
if (!need.length) { console.log('[V19.37] Đã được cài trước đó, không sửa gì thêm.'); process.exit(0); }

// Backups OUTSIDE repository to avoid polluting `git status`.
const backupRoot = path.resolve(root, '..', 'PixelAlbum_V19_37_Backups');
fs.mkdirSync(backupRoot, { recursive: true });
const folder = path.join(backupRoot, new Date().toISOString().replace(/[:.]/g, '-'));
fs.mkdirSync(folder);
for (const rel of need) {
  const target = path.join(folder, ...rel.split('/'));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, old[rel], 'utf8');
}
fs.writeFileSync(path.join(folder, 'manifest.json'), JSON.stringify({ root, files: need }, null, 2));
for (const rel of need) fs.writeFileSync(abs(rel), changed[rel], 'utf8');
console.log(`[V19.37] Đã cập nhật ${need.length} file; thêm CSS/menu và middleware.`);
console.log(`[V19.37] Sao lưu: ${folder}`);
console.log('[V19.37] Bật SALES_PUBLIC_READ=true + SALES_PUBLIC_TARGETS_WRITE=true trên backend nếu muốn sửa mục tiêu không cần admin.');
console.log('Kiểm tra: node --check server/routes/salesTargets.js && node --check server/routes/saleTargets.js');
console.log('Chạy lại cả frontend và backend sau khi bật cấu hình.');
