import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const root=process.cwd();
const dir=path.join(root,'.pixelalbum-backups/v19-59');
const manifestPath=path.join(dir,'manifest.json');
const jsx=path.join(root,'src/features/sales/SalesDashboard.jsx');
const css=path.join(root,'src/features/sales/V19_59_FloatingTop_CustomRate.css');
const hash=(s)=>crypto.createHash('sha256').update(s).digest('hex');
if(!fs.existsSync(manifestPath)) { console.error('LỖI: Không tìm thấy bản sao lưu V19.59.'); process.exit(1); }
const m=JSON.parse(fs.readFileSync(manifestPath,'utf8'));
const current=fs.readFileSync(jsx,'utf8');
if(hash(current)!==m.installedHash) { console.error('LỖI: SalesDashboard.jsx đã được sửa thêm sau V19.59. Không hoàn nguyên để tránh mất thay đổi mới.'); process.exit(1); }
const original=fs.readFileSync(path.join(dir,'SalesDashboard.jsx.original'),'utf8');
if(hash(original)!==m.originalHash) { console.error('LỖI: Bản sao lưu không khớp checksum.'); process.exit(1); }
fs.writeFileSync(jsx,original,'utf8');
if(fs.existsSync(css)) fs.unlinkSync(css);
fs.rmSync(dir,{recursive:true,force:true});
console.log('ĐÃ HOÀN NGUYÊN V19.59');
