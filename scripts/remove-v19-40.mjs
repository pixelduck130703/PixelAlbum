import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const root=process.cwd();
const stateFile=path.join(root,'.pixelalbum-backups','v19-40-install.json');
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
if(!fs.existsSync(stateFile)){console.log('Không tìm thấy trạng thái cài V19.40.');process.exit(0);}
const state=JSON.parse(fs.readFileSync(stateFile,'utf8'));
const conflicts=[];
for (const record of state.files){
  const file=path.join(root,record.relative);
  if(!fs.existsSync(file)||sha(fs.readFileSync(file,'utf8'))!==record.updatedHash)conflicts.push(record.relative);
}
if(conflicts.length){
  console.error('Đã có sửa đổi sau khi cài, không ghi đè để tránh mất code:',conflicts.join(', '));
  console.error('Sao lưu gốc còn ở:',state.backupDir);
  process.exit(1);
}
for(const record of state.files){
  const src=path.join(root,state.backupDir,record.relative);
  const dest=path.join(root,record.relative);
  if(!fs.existsSync(src))throw new Error('Không có file backup: '+src);
  fs.copyFileSync(src,dest);
}
fs.unlinkSync(stateFile);
console.log('Đã hoàn nguyên các file JSX của V19.40. CSS riêng không còn được import.');
