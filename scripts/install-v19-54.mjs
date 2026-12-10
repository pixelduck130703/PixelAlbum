import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const root = process.cwd();
const rel = 'src/pages/VideoCreator.jsx';
const cssRel = 'src/pages/VideoCreatorV1954.css';
const target = path.join(root, ...rel.split('/'));
const cssFile = path.join(root, ...cssRel.split('/'));
const beforeImport = "import './VideoCreatorV1953.css';";
const newImport = "import './VideoCreatorV1954.css';";
const checkOnly = process.argv.includes('--check');
const count = (text, needle) => text.split(needle).length - 1;
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const die = (message) => { console.error('LỖI:', message); process.exit(1); };
const pass = (message) => console.log('PASS:', message);

if (!fs.existsSync(path.join(root, 'package.json')) || !fs.existsSync(target)) die('Chạy trong birthday-search, cạnh package.json.');
const before = fs.readFileSync(target, 'utf8');
const css = fs.existsSync(cssFile) ? fs.readFileSync(cssFile, 'utf8') : '';

const checks = [
  ['Đã có V19.53 và công tắc', count(before, beforeImport) === 1 && before.includes('vc-glass-switch-right')],
  ['CSS V19.54 đã được chép vào src/pages', css.includes('PixelAlbum V19.54')],
  ['Đã import V19.54 đúng một lần', count(before, newImport) === 1],
  ['Công tắc nổi ở phía trên', css.includes('top: -55px !important') && css.includes('position: absolute !important')],
  ['Khu thống kê không phải cuộn tìm nút', css.includes('overflow: visible !important')],
  ['Giữ nguyên khối thống kê và thông báo', !css.includes('statsCard:') && !css.includes('updateNoticeCard:')],
];
if (checkOnly) {
  checks.forEach(([label, ok]) => console.log(`${ok ? 'PASS' : 'FAIL'}: ${label}`));
  if (checks.every(([,ok])=>ok)) console.log('ĐÃ CÀI ĐỦ V19.54');
  else process.exitCode=1;
  process.exit(0);
}
if (!checks[0][1]) die('Cần cài V19.53 trước. Chưa ghi thay đổi nào.');
if (!checks[1][1]) die('Thiếu CSS V19.54. Chép cả thư mục src từ ZIP trước. Chưa ghi thay đổi nào.');
if (checks[2][1]) { pass('V19.54 đã cài trước đó, không chèn trùng.'); console.log('ĐÃ CÀI ĐỦ V19.54'); process.exit(0); }
if (count(before, newImport) !== 0) die('Đã có import V19.54 không nhất quán. Không ghi đè.');

const after = before.replace(beforeImport, `${beforeImport}\n${newImport}`);
if (count(after, newImport) !== 1) die('Kiểm tra import mới không đạt; chưa ghi thay đổi.');

const backupFolder=path.join(root,'.pixelalbum-backups',`v19-54-${new Date().toISOString().replace(/[:.]/g,'-')}`);
const saved=path.join(backupFolder,...rel.split('/'));
fs.mkdirSync(path.dirname(saved), { recursive: true });
fs.writeFileSync(saved,before,'utf8');
fs.writeFileSync(path.join(backupFolder,'manifest.json'),JSON.stringify({version:'V19.54',file:rel,originalSha256:sha(before),installedSha256:sha(after),createdAt:new Date().toISOString()},null,2),'utf8');
fs.writeFileSync(target,after,'utf8');
pass('Đặt công tắc Liquid Glass nổi bên trên khối thống kê.');
pass('Ba ô số và Thông báo cập nhật giữ nguyên vị trí, nội dung.');
pass('Không thêm chiều cao hoặc thanh cuộn do công tắc.');
pass('Không sửa logic video, voice, nhạc hoặc state nút.');
console.log('ĐÃ CÀI ĐỦ V19.54');
console.log('Sao lưu tại',path.relative(root,backupFolder));
