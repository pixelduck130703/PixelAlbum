import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const root = process.cwd();
const dir = path.join(root,'.pixelalbum-backups');
if (!fs.existsSync(dir)) { console.error('Không tìm thấy thư mục sao lưu.'); process.exit(1); }
const backups = fs.readdirSync(dir).filter(n=>n.startsWith('v19-56-') && fs.existsSync(path.join(dir,n,'manifest.json'))).sort();
if (!backups.length) { console.error('Không tìm thấy sao lưu V19.56.'); process.exit(1); }
const chosen = path.join(dir,backups[backups.length-1]);
const m=JSON.parse(fs.readFileSync(path.join(chosen,'manifest.json'),'utf8'));
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
for (const f of m.files) {
  const current=path.join(root,f.path);
  if (!fs.existsSync(current)||sha(fs.readFileSync(current,'utf8'))!==f.shaAfter) {
    console.error('File đã thay đổi từ lúc cài, không tự ghi đè:',f.path);process.exit(1);
  }
}
for (const f of m.files) {
  const p=path.join(root,f.path);
  if (f.existed) fs.copyFileSync(path.join(chosen,f.path),p);
  else fs.unlinkSync(p);
  console.log('Khôi phục:',f.path);
}
console.log('ĐÃ HOÀN NGUYÊN V19.56');
