import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const root=process.cwd();
const backups=path.join(root,'.pixelalbum-backups');
function fatal(s){console.error('LỖI:',s);process.exit(1)}
if(!fs.existsSync(backups))fatal('Không tìm thấy thư mục sao lưu.');
const folders=fs.readdirSync(backups).filter(n=>n.startsWith('v19-57-')).sort();
if(!folders.length)fatal('Không tìm thấy bản sao lưu V19.57.');
const b=path.join(backups,folders[folders.length-1]);
const manifest=JSON.parse(fs.readFileSync(path.join(b,'manifest.json'),'utf8'));
function dest(rel){return path.join(root,...rel.split('/'))}
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
for(const item of manifest.edited){
  if(!fs.existsSync(dest(item.path)))fatal(`Không tìm thấy ${item.path}`);
  const current=fs.readFileSync(dest(item.path),'utf8');
  if(hash(current)!==item.afterSha)fatal(`File ${item.path} đã sửa sau khi cài V19.57, không tự ghi đè. Hãy so sánh với bản backup trong ${b}`);
  if(!fs.existsSync(path.join(b,...item.path.split('/'))))fatal(`Bản sao lưu thiếu ${item.path}`);
}
for(const item of manifest.edited) fs.copyFileSync(path.join(b,...item.path.split('/')),dest(item.path));
for(const rel of manifest.created||[]) fs.rmSync(dest(rel),{force:true});
console.log('ĐÃ HOÀN NGUYÊN V19.57. Các bản khác giữ nguyên.');
