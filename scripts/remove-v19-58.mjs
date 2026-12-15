import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const root=process.cwd();
const dir=path.join(root,'.pixelalbum-backups');
const source='src/features/sales/SalesDashboard.jsx';
const css='src/features/sales/V19_58_Chart_Weekly_Fix.css';
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
const dirs=fs.existsSync(dir)?fs.readdirSync(dir).filter(s=>s.startsWith('v19-58-')).sort():[];
if(!dirs.length) {console.error('Không tìm thấy sao lưu V19.58.');process.exit(1);}
const backup=path.join(dir,dirs.at(-1));
const manifest=JSON.parse(fs.readFileSync(path.join(backup,'manifest.json'),'utf8'));
const target=path.join(root,...source.split('/'));
const actual=fs.readFileSync(target,'utf8');
if(sha(actual)!==manifest.updatedSha) {console.error('Source đã bị chỉnh sau khi cài V19.58; không tự ghi đè.');process.exit(1);}
const original=fs.readFileSync(path.join(backup,...source.split('/')),'utf8');
if(sha(original)!==manifest.originalSha) {console.error('File sao lưu không còn nguyên vẹn.');process.exit(1);}
fs.writeFileSync(target,original,'utf8');
fs.rmSync(path.join(root,...css.split('/')),{force:true});
console.log('ĐÃ HOÀN NGUYÊN V19.58. Giữ nguyên V19.57 và các phiên bản trước.');
