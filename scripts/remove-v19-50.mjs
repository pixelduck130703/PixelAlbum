import fs from 'node:fs';
import path from 'node:path';
const root = process.cwd();
const backupBase = path.join(root, '.pixelalbum-backups');
const targetRel = 'src/pages/VideoCreator.jsx';
if (!fs.existsSync(backupBase)) { console.error('Không tìm thấy thư mục sao lưu .pixelalbum-backups'); process.exit(1); }
const dirs = fs.readdirSync(backupBase).filter((x)=>x.startsWith('v19-50-')).sort();
if (!dirs.length) { console.error('Không tìm thấy bản sao lưu V19.50'); process.exit(1); }
const latest = path.join(backupBase, dirs[dirs.length-1], targetRel);
if (!fs.existsSync(latest)) { console.error('Không tìm thấy file sao lưu VideoCreator.jsx'); process.exit(1); }
fs.mkdirSync(path.dirname(path.join(root, targetRel)), { recursive: true });
fs.copyFileSync(latest, path.join(root, targetRel));
console.log('ĐÃ HOÀN NGUYÊN V19.50 từ', path.relative(root, latest));
