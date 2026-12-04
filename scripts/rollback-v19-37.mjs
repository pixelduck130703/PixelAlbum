/** Restore last V19.37 installation (App + routes), from a backup next to project. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const backupRoot = path.resolve(root, '..', 'PixelAlbum_V19_37_Backups');
if (!fs.existsSync(backupRoot)) { console.error('Không tìm thấy thư mục backup V19.37.'); process.exit(1); }
const folders = fs.readdirSync(backupRoot).filter(f => fs.existsSync(path.join(backupRoot, f, 'manifest.json'))).sort();
if (!folders.length) { console.error('Không tìm thấy bản sao lưu.'); process.exit(1); }
const folder = path.join(backupRoot, folders.at(-1));
const manifest = JSON.parse(fs.readFileSync(path.join(folder, 'manifest.json'), 'utf8'));
if (manifest.root !== root) { console.error('Backup thuộc thư mục PixelAlbum khác.'); process.exit(1); }
for (const rel of manifest.files) {
  const target = path.join(root, ...rel.split('/'));
  const backup = path.join(folder, ...rel.split('/'));
  fs.copyFileSync(backup, target);
  console.log('[V19.37] Khôi phục', rel);
}
console.log('Đã khôi phục; bỏ SALES_PUBLIC_TARGETS_WRITE trên backend hoặc đặt false để đóng quyền ghi công khai.');
