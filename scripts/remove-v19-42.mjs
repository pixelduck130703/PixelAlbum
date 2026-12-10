import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const root=process.cwd();
const manifestFile=path.join(root,'.pixelalbum-backups','v19-42-last.json');
const hex=s=>crypto.createHash('sha256').update(s).digest('hex');
if(!fs.existsSync(manifestFile)) {console.error('Không có manifest V19.42 để khôi phục.'); process.exit(1);}
const manifest=JSON.parse(fs.readFileSync(manifestFile,'utf8'));
const pending=[];
for(const file of manifest.files){
  const currentPath=path.join(root,file.rel);
  const backedPath=path.join(root,manifest.backupDir,file.rel);
  if(!fs.existsSync(currentPath)||!fs.existsSync(backedPath)){console.error('Thiếu file:',file.rel);process.exit(1);}
  if(hex(fs.readFileSync(currentPath,'utf8'))!==file.installedHash){
    console.error('Đã sửa file sau khi cài V19.42, không ghi đè:',file.rel);process.exit(1);
  }
  pending.push({currentPath,backedPath,rel:file.rel});
}
for(const {currentPath,backedPath,rel} of pending){fs.copyFileSync(backedPath,currentPath);console.log('Khôi phục:',rel);}
fs.unlinkSync(manifestFile);
console.log('Đã hoàn nguyên thay đổi JSX của V19.42. CSS còn trong thư mục nhưng không được import.');
