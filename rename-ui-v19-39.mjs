/**
 * PixelAlbum V19.39 — Chỉ đổi chữ HIỂN THỊ trên Dashboard.
 * Không sửa API, tên field warehouse, dữ liệu, phép tính hay Liquid Glass.
 *
 * Đặt file này ở thư mục gốc birthday-search (cùng package.json):
 *   node .\rename-ui-v19-39.mjs --dry-run
 *   node .\rename-ui-v19-39.mjs
 */
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const dryRun = process.argv.includes('--dry-run');

if (!fs.existsSync(path.join(root, 'package.json')) ||
    !fs.existsSync(path.join(root, 'src', 'features'))) {
  console.error('LỖI: Mở Terminal tại thư mục gốc birthday-search (cạnh package.json) rồi chạy lại.');
  process.exit(1);
}

const targets = [
  'src/features/dashboard-shared/DashboardHeader.jsx',
  'src/features/sales/SalesDashboard.jsx',
  'src/features/sales/components/SalesRanking.jsx',
  'src/features/sales/components/EmployeeTargetManager.jsx',
  'src/features/sales/components/DayOrdersDrawer.jsx',
  'src/features/warehouse/WarehouseDashboard.jsx',
  'src/features/warehouse/models/warehouseInsights.js',
  'src/features/goals/GoalsDashboard.jsx',
  'src/features/sale/SaleTargetManager.jsx',
  'src/features/sale/SaleMonthlyPanel.jsx',
];

// Thay "kho" trong chữ hiển thị nhưng không phá "Khoảng",
// "warehouseId", tên API, selector CSS, hoặc tên file.
const standaloneKho = /(?<![\p{L}\p{N}_])(KHO|Kho|kho)(?![\p{L}\p{N}_])/gu;
const wordMap = { KHO: 'CƠ SỞ', Kho: 'Cơ sở', kho: 'cơ sở' };

function translateUi(source, relativePath) {
  let text = source;

  if (relativePath.endsWith('/SalesRanking.jsx')) {
    const oldTitle = "Bảng xếp hạng nhân viên{isSale ? ' Sale' : ''}";
    const newTitle = "{isSale ? 'Bảng xếp hạng Sale' : 'Bảng xếp hạng Marketing'}";
    if (!text.includes(oldTitle) && !text.includes(newTitle)) {
      throw new Error(
        'Không tìm thấy tiêu đề Bảng xếp hạng trong SalesRanking.jsx. ' +
        'File trên máy có thể khác bản V19.33; không ghi đè để tránh lỗi.'
      );
    }
    text = text.replace(oldTitle, newTitle);
    text = text.replace(
      'aria-label="Bảng xếp hạng nhân viên"',
      "aria-label={isSale ? 'Bảng xếp hạng Sale' : 'Bảng xếp hạng Marketing'}"
    );
    text = text.replace(
      'aria-label="Bảng xếp hạng nhân viên trên điện thoại"',
      "aria-label={isSale ? 'Bảng xếp hạng Sale trên điện thoại' : 'Bảng xếp hạng Marketing trên điện thoại'}"
    );
  }

  if (relativePath.endsWith('/SalesDashboard.jsx')) {
    text = text.replace(
      'Dữ liệu Pancake và bảng xếp hạng nhân viên không thay đổi.',
      'Dữ liệu Pancake và bảng xếp hạng không thay đổi.'
    );
  }

  return text.split('\n').map((line) => {
    // Giữ nguyên regex phân loại kho đã bị xóa khỏi Pancake.
    // Đây là logic xử lý dữ liệu, không phải nhãn hiển thị.
    if (line.includes('if (!/^Kho không còn trong danh sách')) return line;
    // Không cần chỉnh comment, route, hoặc tên file CSV.
    if (/^\s*\/\//.test(line)) return line;
    if (line.includes('downloadCsv(`bao-cao-kho-')) return line;

    return line
      .replaceAll('KHO HÀNG', 'CƠ SỞ')
      .replaceAll('Kho hàng', 'Cơ sở')
      .replaceAll('kho hàng', 'cơ sở')
      .replace(standaloneKho, (match) => wordMap[match]);
  }).join('\n');
}

// Tính trước mọi thay đổi; nếu có lỗi thì không sửa nửa chừng.
const changes = [];
for (const relativePath of targets) {
  const fullPath = path.join(root, ...relativePath.split('/'));
  if (!fs.existsSync(fullPath)) {
    if (relativePath.endsWith('/SalesRanking.jsx')) {
      throw new Error('Không tìm thấy: ' + relativePath);
    }
    console.warn('Bỏ qua (không có trên bản này):', relativePath);
    continue;
  }
  const before = fs.readFileSync(fullPath, 'utf8');
  const after = translateUi(before, relativePath);
  if (before !== after) changes.push({ relativePath, fullPath, before, after });
}

if (changes.length === 0) {
  console.log('Không còn nhãn cũ cần đổi. Có thể đã cài V19.39 rồi.');
  process.exit(0);
}

console.log((dryRun ? 'SẼ ĐỔI:' : 'ĐÃ ĐỔI:') + '\n' +
  changes.map((c) => '  ' + c.relativePath).join('\n'));

if (dryRun) {
  console.log('\nChỉ xem trước, CHƯA ghi file. Chạy không có --dry-run để thực hiện.');
  process.exit(0);
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const backup = path.join(root, '.pixelalbum-backups', 'v19-39-labels-' + stamp);
for (const { relativePath, before } of changes) {
  const dest = path.join(backup, ...relativePath.split('/'));
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, before, 'utf8');
}
for (const { fullPath, after } of changes) {
  fs.writeFileSync(fullPath, after, 'utf8');
}
console.log('\nĐã sao lưu bản cũ tại:', path.relative(root, backup));
console.log('Xong! Kiểm tra bằng: npm run build');
