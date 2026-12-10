/** Restore JSX files modified by the last V19.46 install. */
import fs from 'node:fs';
import path from 'node:path';
const root = process.cwd();
const registry = path.join(root,'.pixelalbum-backups','v19-46-latest.json');
if (!fs.existsSync(registry)) {
  console.log('Không tìm thấy bản sao lưu V19.46. Không có gì được thay đổi.');
  process.exit(0);
}
const { backupRel, files } = JSON.parse(fs.readFileSync(registry,'utf8'));
for (const rel of files) {
  const source = path.join(root, backupRel, ...rel.split('/'));
  const dest = path.join(root, ...rel.split('/'));
  if (!fs.existsSync(source)) {console.error('Thiếu bản sao lưu:',source); process.exit(1);}
  fs.copyFileSync(source, dest);
  console.log('KHÔI PHỤC:',rel);
}
fs.unlinkSync(registry);
console.log('Đã hoàn nguyên V19.46. Các file AnimatedNumber (không còn được import) có thể giữ lại hoặc xóa.');
