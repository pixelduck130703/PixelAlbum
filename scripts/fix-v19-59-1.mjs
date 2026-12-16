import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const ROOT = process.cwd();
const file = path.join(ROOT, 'src/features/sales/SalesDashboard.jsx');
const manifestFile = path.join(ROOT, '.pixelalbum-backups/v19-59/manifest.json');
const fail = (m) => { console.error(`LỖI: ${m}`); process.exit(1); };
const hash = (s) => crypto.createHash('sha256').update(s).digest('hex');
if (!fs.existsSync(path.join(ROOT,'package.json'))) fail('Hãy chạy tại thư mục gốc birthday-search.');
if (!fs.existsSync(file)) fail('Không tìm thấy SalesDashboard.jsx.');
let source = fs.readFileSync(file,'utf8');
const bad = /const\s+\[temporaryRevenue,\s*setTemporaryRevenue\s*=\s*useState\s*\(/g;
const count = [...source.matchAll(bad)].length;
if (count === 0) {
  if (/const\s+\[temporaryRevenue,\s*setTemporaryRevenue\]\s*=\s*useState\s*\(/.test(source)) {
    console.log('PASS: Cú pháp temporaryRevenue đã đúng; không cần sửa.');
  } else fail('Không nhận diện được dòng temporaryRevenue; không ghi thay đổi.');
} else {
  if (count !== 1) fail(`Tìm thấy ${count} vị trí lỗi, không tự sửa để tránh ảnh hưởng code.`);
  source = source.replace(bad, 'const [temporaryRevenue, setTemporaryRevenue] = useState(');
  fs.writeFileSync(file, source, 'utf8');
  console.log('PASS: Đã khôi phục dấu ] trong khai báo temporaryRevenue.');
}
if (fs.existsSync(manifestFile)) {
  try {
    const m = JSON.parse(fs.readFileSync(manifestFile,'utf8'));
    if (m.file === 'src/features/sales/SalesDashboard.jsx') {
      m.installedHash = hash(source);
      fs.writeFileSync(manifestFile, JSON.stringify(m,null,2)+'\n','utf8');
      console.log('PASS: Đã cập nhật checksum manifest V19.59.');
    }
  } catch { fail('Manifest V19.59 không đọc được; file JSX đã sửa nhưng manifest chưa cập nhật.'); }
}
if (process.argv.includes('--check')) {
  const ok = /const\s+\[temporaryRevenue,\s*setTemporaryRevenue\]\s*=\s*useState\s*\(/.test(source);
  console.log(`${ok?'PASS':'FAIL'}: Cú pháp khai báo temporaryRevenue`);
  if (!ok) process.exit(1);
}
console.log('ĐÃ SỬA LỖI CÚ PHÁP V19.59.');
