import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const root=process.cwd();
const manifestFile=path.join(root,'.pixelalbum-backups','v19-44-last.json');
if(!fs.existsSync(manifestFile)){console.error('Chưa có manifest V19.44 để khôi phục.');process.exit(1);}
const m=JSON.parse(fs.readFileSync(manifestFile,'utf8'));
const sha=(v)=>crypto.createHash('sha256').update(v).digest('hex');
// Refuse to overwrite any subsequent user edits.
for(const row of m.files){
 const file=path.join(root,row.path);if(!fs.existsSync(file)||sha(fs.readFileSync(file,'utf8'))!==row.afterHash){
  console.error('File đã có thay đổi mới:',row.path,'— không ghi đè.');process.exit(2);
 }
}
for(const row of m.files){
 const saved=path.join(root,m.backupDir,row.path);
 fs.copyFileSync(saved,path.join(root,row.path));console.log('Khôi phục:',row.path);
}
console.log('Khôi phục xong. Hai file V19.44 mới có thể để lại vì import đã được gỡ.');
