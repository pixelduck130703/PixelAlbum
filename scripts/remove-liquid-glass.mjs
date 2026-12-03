/**
 * Uninstall only the Liquid Glass import without changing dashboard business logic.
 * Run: node scripts/remove-liquid-glass.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const app = path.join(root, 'src', 'App.jsx');
if (!fs.existsSync(app)) {
  console.error('[Liquid Glass] Không tìm thấy src/App.jsx.');
  process.exitCode = 1;
} else {
  const before = fs.readFileSync(app, 'utf8');
  const after = before.replace(/^import\s+['"]\.\/features\/dashboard-shared\/LiquidGlass\.css['"]\s*;?\r?\n(?:\r?\n)?/m, '');
  if (before !== after) {
    fs.writeFileSync(app, after, 'utf8');
    console.log('[Liquid Glass] Đã tắt giao diện kính. CSS vẫn lưu trên máy để dùng lại nếu cần.');
  } else {
    console.log('[Liquid Glass] Theme chưa được bật trong src/App.jsx.');
  }
  console.log('Chạy npm run dev hoặc npm run build để xem giao diện cũ.');
}
