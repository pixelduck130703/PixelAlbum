import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const root=process.cwd();
const backups=path.join(root,'.pixelalbum-backups');
const rel='src/pages/VideoCreator.jsx';
const target=path.join(root,...rel.split('/'));
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
if(!fs.existsSync(backups)){console.error('Không tìm thấy thư mục sao lưu.');process.exit(1);}
const versions=fs.readdirSync(backups).filter(n=>n.startsWith('v19-51-')).sort();
if(!versions.length){console.error('Không tìm thấy bản sao lưu V19.51.');process.exit(1);}
const backup=path.join(backups,versions[versions.length-1]);
const saved=path.join(backup,rel);
const manifest=JSON.parse(fs.readFileSync(path.join(backup,'manifest.json'),'utf8'));
if(!fs.existsSync(saved)){console.error('Thiếu file sao lưu.');process.exit(1);}
const current=fs.readFileSync(target,'utf8');
if(hash(current)!==manifest.installedSha256){console.error('File đã sửa tiếp sau V19.51; không tự ghi đè để tránh mất code.');process.exit(1);}
fs.copyFileSync(saved,target);
console.log('ĐÃ HOÀN NGUYÊN V19.51:',rel);
console.log('Lưu ý: nếu bản gốc còn V19.50, tiếp tục chạy remove-v19-50.mjs.');
