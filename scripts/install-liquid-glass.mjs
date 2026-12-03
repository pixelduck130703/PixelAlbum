/**
 * PixelAlbum V19.34 — installer for the standalone Liquid Glass stylesheet.
 * Run from the project root: node scripts/install-liquid-glass.mjs
 * Only edits src/App.jsx by adding ONE stylesheet import. Makes a backup first.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const appPath = path.join(root, 'src', 'App.jsx');
const cssPath = path.join(root, 'src', 'features', 'dashboard-shared', 'LiquidGlass.css');
const backupPath = `${appPath}.bak-liquid-glass`;
const statement = "import './features/dashboard-shared/LiquidGlass.css';";

function fail(reason) {
  console.error(`\n[Liquid Glass V19.34] ${reason}`);
  process.exitCode = 1;
}

if (!fs.existsSync(path.join(root, 'package.json')) || !fs.existsSync(appPath)) {
  fail('Chưa đúng thư mục dự án PixelAlbum. Hãy giải nén vào birthday-search (nơi có package.json và src/App.jsx).');
} else if (!fs.existsSync(cssPath)) {
  fail('Thiếu src/features/dashboard-shared/LiquidGlass.css. Hãy giải nén toàn bộ ZIP vào thư mục dự án.');
} else {
  let app = fs.readFileSync(appPath, 'utf8');
  const existing = app.match(/import\s+['"]\.\/features\/dashboard-shared\/LiquidGlass\.css['"]\s*;?/);
  if (existing) {
    console.log('[Liquid Glass V19.34] Đã cài trước đó. Không cần sửa lại.');
  } else {
    const anchor = /^function\s+App\s*\(/m;
    if (!anchor.test(app)) {
      fail('Không tìm thấy function App(... trong src/App.jsx. Chưa ghi đè file; cần thêm import thủ công.');
    } else {
      if (!fs.existsSync(backupPath)) fs.copyFileSync(appPath, backupPath);
      const eol = app.includes('\r\n') ? '\r\n' : '\n';
      app = app.replace(anchor, `${statement}${eol}${eol}function App(`);
      fs.writeFileSync(appPath, app, 'utf8');
      console.log('[Liquid Glass V19.34] Đã cài theme cho Marketing, Sale, Kho hàng, Mục tiêu.');
      console.log(`[Liquid Glass V19.34] Bản sao lưu App.jsx: ${path.relative(root, backupPath)}`);
    }
  }
  if (!process.exitCode) {
    console.log('Chạy: npm run dev');
    console.log('Kiểm tra build: npm run build');
  }
}
