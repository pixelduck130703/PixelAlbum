import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

// Chạy ở thư mục gốc PixelAlbum (nơi có package.json, src và server).
const root = process.cwd();
if (!existsSync(path.join(root, 'package.json')) || !existsSync(path.join(root, 'server/routes/sales.js'))) {
  console.error('Lỗi: hãy mở terminal ở thư mục gốc PixelAlbum (cạnh package.json).');
  process.exit(1);
}

const edits = [
  {
    file: 'server/routes/sales.js',
    changes: [{
      before: 'registerDayOrderDetailsRoute(router, verifyAdminToken);',
      after: 'registerDayOrderDetailsRoute(router, salesReadAccess);',
    }],
  },
  {
    file: 'server/routes/dayOrderDetails.js',
    changes: [
      {
        before: 'function registerDayOrderDetailsRoute(router, verifyAdminToken) {',
        after: 'function registerDayOrderDetailsRoute(router, readAccess) {',
      },
      {
        before: `  // CHI ADMIN: cac don hang khong duoc mo qua SALES_PUBLIC_READ.\n  router.get('/api/sales/day-orders', verifyAdminToken, async (req,res) => {`,
        after: `  // Quyền xem công khai chỉ khi SALES_PUBLIC_READ=true; áp dụng rate limit của báo cáo.\n  // Dữ liệu trả về được lọc tại server/services/dayOrderDetails.js, không có thông tin khách hàng.\n  router.get('/api/sales/day-orders', readAccess, async (req,res) => {`,
      },
      {
        before: "res.set('Cache-Control','private, no-store');",
        after: "res.set('Cache-Control','no-store');",
      },
    ],
  },
  {
    file: 'src/features/sales/components/DayOrdersDrawer.jsx',
    changes: [{
      before: "if(error?.response?.status===401||error?.response?.status===403) return 'Chi tiết đơn hàng chỉ dành cho quản trị viên đã đăng nhập. Hãy đăng nhập lại rồi thử.';",
      after: "if(error?.response?.status===401||error?.response?.status===403) return 'Backend chưa bật quyền xem báo cáo công khai (SALES_PUBLIC_READ=true) hoặc phiên truy cập chưa hợp lệ.';",
    }],
  },
];

// Tiền kiểm toàn bộ, không sửa nửa chừng nếu mã nguồn khác phiên bản.
const planned = [];
try {
  for (const item of edits) {
    const full = path.join(root, item.file);
    if (!existsSync(full)) throw new Error(`Không tìm thấy ${item.file}`);
    const original = readFileSync(full, 'utf8');
    let updated = original;
    for (const { before, after } of item.changes) {
      const countBefore = updated.split(before).length - 1;
      const countAfter = updated.split(after).length - 1;
      if (countBefore === 1 && countAfter === 0) updated = updated.replace(before, after);
      else if (countBefore === 0 && countAfter === 1) { /* đã sửa ở lần trước */ }
      else throw new Error(`Mã nguồn không khớp tại ${item.file}. Chưa thay đổi file nào.`);
    }
    planned.push({ full, name: item.file, original, updated });
  }
} catch (error) {
  console.error('Không áp dụng:', error.message);
  process.exit(1);
}

let changed = 0;
for (const item of planned) {
  if (item.updated === item.original) {
    console.log('Đã đúng:', item.name);
    continue;
  }
  writeFileSync(`${item.full}.bak-v19-30`, item.original, { flag: 'wx' });
  writeFileSync(item.full, item.updated, 'utf8');
  console.log('Đã sửa:', item.name, '(đã sao lưu .bak-v19-30)');
  changed++;
}
console.log(`Hoàn tất: ${changed} file được cập nhật. Hãy deploy/restart backend.`);
