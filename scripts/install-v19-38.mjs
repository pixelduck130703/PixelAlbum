/** V19.38 — Install the unified dropdown/search stylesheet after the Liquid Glass theme. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const app = path.join(root, 'src/App.jsx');
const theme = path.join(root, 'src/features/dashboard-shared/LiquidGlass.css');
const styles = path.join(root, 'src/features/dashboard-shared/LiquidGlassV1938Dropdowns.css');
const statement = "import './features/dashboard-shared/LiquidGlassV1938Dropdowns.css';";
function fail(message) { console.error('[V19.38] ' + message); process.exit(1); }
if (!fs.existsSync(path.join(root, 'package.json')) || !fs.existsSync(app)) fail('Chạy từ thư mục gốc birthday-search, chứa package.json.');
if (!fs.existsSync(theme)) fail('Chưa có LiquidGlass.css — hãy giữ bản V19.35/V19.36 đang dùng.');
if (!fs.existsSync(styles)) fail('Thiếu LiquidGlassV1938Dropdowns.css. Hãy giải nén ZIP với đủ cấu trúc src/scripts.');
const before = fs.readFileSync(app, 'utf8');
if (before.includes(statement)) {
  console.log('[V19.38] Đã được cài trước đó — không chèn trùng.');
  process.exit(0);
}
const previous = /^import\s+['"]\.\/features\/dashboard-shared\/LiquidGlassV1937Fix\.css['"];?\s*$/m;
const base = /^import\s+['"]\.\/features\/dashboard-shared\/LiquidGlass\.css['"];?\s*$/m;
let match = before.match(previous) || before.match(base);
if (!match) fail('Không tìm thấy dòng import LiquidGlass.css trong src/App.jsx — chưa sửa gì.');
const after = before.replace(match[0], match[0] + '\n' + statement);
const backup = path.resolve(root, '..', 'PixelAlbum_V19_38_Backups');
fs.mkdirSync(backup, { recursive: true });
const file = path.join(backup, 'App-' + new Date().toISOString().replace(/[:.]/g, '-') + '.jsx');
fs.writeFileSync(file, before, 'utf8');
fs.writeFileSync(app, after, 'utf8');
console.log('[V19.38] Đã thêm 1 dòng import CSS vào src/App.jsx.');
console.log('[V19.38] Backup App.jsx: ' + file);
console.log('[V19.38] Không sửa API/JSX/báo cáo/Quản lý mục tiêu.');
