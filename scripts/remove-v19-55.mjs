import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const root=process.cwd();
const manifestPath=path.join(root,'.pixelalbum-backups/v19-55-install.json');
function fail(s){console.error('LỖI:',s);process.exit(1)}
if(!fs.existsSync(manifestPath))fail('Không thấy manifest V19.55. Chưa khôi phục file nào.');
const manifest=JSON.parse(fs.readFileSync(manifestPath,'utf8'));
const sha=v=>crypto.createHash('sha256').update(v).digest('hex');
const file=rel=>path.join(root,...rel.split('/'));
for(const rel of [...manifest.changedFiles,...manifest.addedFiles]){
 if(!fs.existsSync(file(rel)))fail(`Không tìm thấy ${rel}, không khôi phục vì file đã bị sửa hoặc xóa.`);
 if(sha(fs.readFileSync(file(rel),'utf8'))!==manifest.sha256[rel]) fail(`${rel} đã bị sửa sau V19.55. Không tự ghi đè chỉnh sửa của anh.`);
}
for(const rel of manifest.changedFiles){const backup=path.join(root,manifest.backupDir,...rel.split('/'));if(!fs.existsSync(backup))fail(`Thiếu bản sao lưu ${rel}.`)}
for(const rel of manifest.changedFiles){const backup=path.join(root,manifest.backupDir,...rel.split('/'));fs.copyFileSync(backup,file(rel))}
for(const rel of manifest.addedFiles)fs.unlinkSync(file(rel));
fs.unlinkSync(manifestPath);
console.log('ĐÃ HOÀN NGUYÊN V19.55. Các file trước đó đã được khôi phục.');
