/** Restore sources backed up by install-v19-47.mjs (without overwriting new edits). */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
const root = process.cwd();
const at = (rel) => path.join(root, ...rel.split('/'));
const manifestPath = at('.pixelalbum-backups/v19-47-current.json');
const fail = (msg) => { console.error('LỖI: ' + msg); process.exit(1); };
if (!fs.existsSync(manifestPath)) fail('Không có bản cài V19.47 đã ghi nhận để khôi phục.');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const hash = (s) => createHash('sha256').update(s).digest('hex');
for (const { rel, expectedHash } of manifest.files) {
  if (!fs.existsSync(at(rel))) fail('File gốc không còn: ' + rel);
  if (!fs.existsSync(at(manifest.backupRel + '/' + rel))) fail('Thiếu bản sao lưu: ' + rel);
  if (hash(fs.readFileSync(at(rel), 'utf8')) !== expectedHash) fail('File đã chỉnh sửa sau khi cài, tránh ghi đè: ' + rel + '. Khôi phục thủ công từ ' + manifest.backupRel);
}
for (const { rel } of manifest.files) fs.copyFileSync(at(manifest.backupRel + '/' + rel), at(rel));
fs.unlinkSync(manifestPath);
console.log('ĐÃ HOÀN NGUYÊN V19.47; giữ nguyên thư mục sao lưu.');
