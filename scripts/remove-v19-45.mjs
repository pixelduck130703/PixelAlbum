import fs from 'node:fs';
import path from 'node:path';
const root=process.cwd();
const recordPath=path.join(root,'.pixelalbum-backups','v19-45-latest.json');
if (!fs.existsSync(recordPath)) {console.error('Không tìm thấy bản sao lưu V19.45. Không thay đổi file.'); process.exit(1);}
const data=JSON.parse(fs.readFileSync(recordPath,'utf8'));
const backupRoot=path.join(root,data.backupRel);
for (const rel of data.previous) {
 const src=path.join(backupRoot, ...rel.split('/'));
 if (!fs.existsSync(src)) {console.error('Không có backup:',rel);process.exit(1);}
}
for (const rel of data.previous) fs.copyFileSync(path.join(backupRoot,...rel.split('/')),path.join(root,...rel.split('/')));
for (const rel of data.newShared) fs.rmSync(path.join(root,...rel.split('/')),{force:true});
fs.unlinkSync(recordPath);
console.log('Đã khôi phục V19.45. Chạy npm run dev để kiểm tra.');
