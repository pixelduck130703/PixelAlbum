/** Remove the V19.38 CSS import only. Existing Liquid Glass CSS remains untouched. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const app = path.join(root, 'src/App.jsx');
if (!fs.existsSync(app)) { console.error('[V19.38] Không tìm thấy src/App.jsx'); process.exit(1); }
const original = fs.readFileSync(app, 'utf8');
const next = original.replace(/^import\s+['"]\.\/features\/dashboard-shared\/LiquidGlassV1938Dropdowns\.css['"];?\s*\r?\n/gm, '');
if (next !== original) {
  fs.writeFileSync(app, next);
  console.log('[V19.38] Đã tắt CSS chỉnh dropdown. Các bản khác giữ nguyên.');
} else console.log('[V19.38] Đã tắt từ trước.');
