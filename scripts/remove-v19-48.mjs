import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const root = process.cwd();
const marker = path.join(root,'.pixelalbum-backups','v19-48-latest.json');
const sha = s=>crypto.createHash('sha256').update(s).digest('hex');
try {
  if(!fs.existsSync(marker)) throw new Error('Không tìm thấy sao lưu V19.48 trên máy này.');
  const {backupDir} = JSON.parse(fs.readFileSync(marker,'utf8'));
  const folder = path.resolve(root,backupDir);
  if(!folder.startsWith(path.join(root,'.pixelalbum-backups') + path.sep)) throw new Error('Đường dẫn sao lưu không hợp lệ.');
  const manifest = JSON.parse(fs.readFileSync(path.join(folder,'manifest.json'),'utf8'));
  const changes=[];
  for(const [rel, meta] of Object.entries(manifest.files)) {
    const current = fs.readFileSync(path.join(root,rel),'utf8');
    const original = fs.readFileSync(path.join(folder,rel),'utf8');
    if (sha(current)!==meta.installedSha) throw new Error(`File ${rel} đã được sửa sau khi cài V19.48. Không hoàn nguyên đè lên sửa đổi mới.`);
    if(sha(original)!==meta.originalSha) throw new Error(`Sao lưu ${rel} không còn nguyên vẹn.`);
    changes.push({rel,original});
  }
  for(const {rel,original} of changes) fs.writeFileSync(path.join(root,rel),original,'utf8');
  fs.unlinkSync(marker);
  console.log('ĐÃ HOÀN NGUYÊN V19.48 (không xóa file helper, nhưng không còn được import).');
} catch (err) { console.error('LỖI:', err.message); process.exitCode=1; }
