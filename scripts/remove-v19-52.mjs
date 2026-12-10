import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const root=process.cwd();
const file='src/pages/VideoCreator.jsx';
const base=path.join(root,'.pixelalbum-backups');
const dirs=fs.existsSync(base)?fs.readdirSync(base).filter(x=>x.startsWith('v19-52-')).sort():[];
if(!dirs.length){console.error('Không có bản sao lưu V19.52');process.exit(1)}
const latest=path.join(base,dirs.at(-1));
const manifest=JSON.parse(fs.readFileSync(path.join(latest,'manifest.json'),'utf8'));
const target=path.join(root,file);
const current=fs.readFileSync(target,'utf8');
const hash=v=>crypto.createHash('sha256').update(v).digest('hex');
if(hash(current)!==manifest.installedSha256){console.error('File đã có sửa đổi sau V19.52; không ghi đè. Hãy tự xóa dòng import VideoCreatorV1952.css nếu cần.');process.exit(1)}
const src=fs.readFileSync(path.join(latest,file),'utf8');
fs.writeFileSync(target,src,'utf8');
console.log('ĐÃ HOÀN NGUYÊN V19.52. File CSS còn lại nhưng không được import.');
