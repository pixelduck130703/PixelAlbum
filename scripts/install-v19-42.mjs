/**
 * PixelAlbum V19.42 — resilient upgrade for the V19.41 selector mismatch.
 * Unlike V19.40/V19.41, this version does NOT insert JSX wrappers around
 * ranking filters. The expanded filter display is managed entirely by CSS.
 * Changes are computed and validated before any file is written.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const cwd = process.cwd();
const relativeDash = 'src/features/sales/SalesDashboard.jsx';
const relativeRank = 'src/features/sales/components/SalesRanking.jsx';
const relativeCss = 'src/features/sales/V19_42_RankBars_Expanded.css';
const dashPath = path.join(cwd, relativeDash);
const rankPath = path.join(cwd, relativeRank);
const cssPath = path.join(cwd, relativeCss);
const base = path.join(cwd, '.pixelalbum-backups');
const manifestPath = path.join(base, 'v19-42-last.json');
const importLine = "import './V19_42_RankBars_Expanded.css';";
const hash = (s) => crypto.createHash('sha256').update(s).digest('hex');
const fail = (msg) => { console.error('\nLỖI V19.42:', msg, '\nKhông ghi đè file JSX nào.'); process.exit(1); };
const dryRun = process.argv.includes('--dry-run');
const checkOnly = process.argv.includes('--check');

if (!fs.existsSync(path.join(cwd, 'package.json'))) fail('Chạy ở thư mục gốc birthday-search, cạnh package.json.');
for (const p of [dashPath, rankPath, cssPath]) {
  if (!fs.existsSync(p)) fail('Không thấy ' + path.relative(cwd, p) + '. Giải nén đầy đủ ZIP vào thư mục gốc.');
}
const oldDash = fs.readFileSync(dashPath,'utf8');
const oldRank = fs.readFileSync(rankPath,'utf8');
let newDash = oldDash;
let newRank = oldRank;

// 1) Add a real daily rank to EVERY positive revenue bar as a data attribute.
// CSS renders the rank badge inside the bar without altering its data / API.
// This survives V19.40's and V19.41's previously-inserted rank <span> markup.
if (!/const\s+rankLabel\s*=/.test(newDash)) {
  fail('Không thấy hàm rankLabel(date) trong ' + relativeDash + '. Code local khác bản đã kiểm tra.');
}
if (!/data-daily-rank\s*=/.test(newDash)) {
  // Avoid fragile multiline JSX anchors; only identify the bar's opening <div>.
  const barDiv = /<div(?=\s+className=\{\s*`sd-bar\b)/g;
  const matches = [...newDash.matchAll(barDiv)];
  if (matches.length !== 1) {
    fail('Không nhận diện được duy nhất cột sd-bar (' + matches.length + ' vị trí) trong ' + relativeDash + '.');
  }
  newDash = newDash.replace(barDiv,
    "<div data-daily-rank={r.recorded && r.revenueThb > 0 ? rankLabel(r.date) : ''}");
}

// CSS must be imported after all pre-existing local CSS imports so it wins.
if (!newDash.includes(importLine)) {
  const cssImports = [...newDash.matchAll(/^import\s+['"]\.\/[^'"\r\n]+\.css['"];?[ \t]*$/gm)];
  if (!cssImports.length) fail('Không thấy import CSS trong ' + relativeDash + '.');
  const last = cssImports[cssImports.length - 1];
  const at = last.index + last[0].length;
  newDash = newDash.slice(0,at) + '\n' + importLine + newDash.slice(at);
}

// 2) On entering expanded mode force the ranking to LIST. The filter form is
// hidden only with CSS, so we never have to find the closing JSX div marker.
const canonicalToggle = "onClick={() => { if (!expanded) setViewMode('list'); setExpanded((prev) => !prev); }}";
if (!newRank.includes(canonicalToggle)) {
  let found=false;
  const variants=[
    /onClick=\{\(\)\s*=>\s*setExpanded\(\(prev\)\s*=>\s*!prev\)\s*\}/,
    /onClick=\{\(\)\s*=>\s*setExpanded\(!expanded\)\s*\}/,
  ];
  for (const re of variants) {
    if (re.test(newRank)) {newRank=newRank.replace(re,canonicalToggle);found=true;break;}
  }
  if (!found) fail('Không nhận diện nút Mở rộng trong ' + relativeRank + '. Chưa sửa file.');
}
if (!newRank.includes('sd-ranking-expanded')) {
  fail('Không tìm thấy class sd-ranking-expanded trong ' + relativeRank + '.');
}
// Some old patches already wrapped the filters with {!expanded && ...},
// others did not. Both work with this version; DO NOT edit JSX structure.

// 3) Remove direct-address phrases from UI components without changing logic.
// Replace "Anh có thể chọn" -> "Chọn", "Anh chọn" -> "Chọn".
const proposed = new Map([[dashPath,newDash],[rankPath,newRank]]);
const phraseCould = /\b(?:Anh|anh)\s+có\s+thể\s+([\p{L}])/gu;
const phraseChoose = /\b(?:Anh|anh)\s+chọn\b/gu;
let removed=0;
function neutralize(text) {
  return text
    .replace(phraseCould, (_match, letter) => { removed++; return letter.toLocaleUpperCase('vi-VN'); })
    .replace(phraseChoose, () => { removed++; return 'Chọn'; });
}
function traverse(dir){
  for (const entry of fs.readdirSync(dir,{withFileTypes:true})) {
    if (entry.name.startsWith('.') || ['node_modules','tests','test','dist','build'].includes(entry.name)) continue;
    const full=path.join(dir,entry.name);
    if(entry.isDirectory())traverse(full);
    else if(entry.isFile() && /\.(jsx|tsx)$/.test(entry.name)) {
      const value=proposed.has(full)?proposed.get(full):fs.readFileSync(full,'utf8');
      const edited=neutralize(value);
      if (edited!==value || proposed.has(full)) proposed.set(full,edited);
    }
  }
}
traverse(path.join(cwd,'src'));
const updates=[...proposed.entries()].map(([file,next]) => ({file,previous:fs.readFileSync(file,'utf8'),next}))
  .filter(({previous,next}) => previous!==next);

const dataOk = /data-daily-rank\s*=/.test(proposed.get(dashPath));
const cssOk = proposed.get(dashPath).includes(importLine);
const toggleOk = proposed.get(rankPath).includes(canonicalToggle);
const checks = [
  ['Hạng ngày hiển thị trong cột',dataOk],
  ['Nạp CSS V19.42 sau CSS cũ',cssOk],
  ['Mở rộng tự chuyển về danh sách',toggleOk],
  ['Ẩn bộ lọc khi mở rộng (CSS)',fs.readFileSync(cssPath,'utf8').includes('.sd-ranking-expanded .sd-ranking-filters')],
];
console.log('\n=== PIXELALBUM V19.42 ===');
for (const [label,ok] of checks)console.log((ok?'PASS':'FAIL')+': '+label);
if (checks.some(x=>!x[1]))fail('Kiểm tra source không đạt.');
if (checkOnly) {
  // In check mode, ensure these already exist on disk, not only in proposed edits.
  const existing = oldDash.includes(importLine) && /data-daily-rank\s*=/.test(oldDash) && oldRank.includes(canonicalToggle);
  console.log('Cụm cần bỏ: '+removed+'; file còn cần cài: '+updates.length);
  if (!existing) {console.log('CHƯA CÀI ĐỦ. Chạy: node .\\scripts\\install-v19-42.mjs');process.exit(2);}
  console.log('ĐÃ CÀI ĐỦ V19.42.');
  process.exit(0);
}
if (dryRun) {
  for (const {file} of updates)console.log('SẼ SỬA:',path.relative(cwd,file));
  console.log('Chỉ xem trước; chưa ghi file.');
  process.exit(0);
}
if (!updates.length) {
  console.log('Đã cài đủ, không cần thay đổi thêm.');
  process.exit(0);
}
// Full backup BEFORE writing anything. Never skip installation because
// a previous V19.40/V19.41 manifest exists.
fs.mkdirSync(base,{recursive:true});
const now=new Date().toISOString().replace(/[:.]/g,'-');
const backupDir=path.join(base,'v19-42-'+now);
const manifest={version:'19.42', backupDir:path.relative(cwd,backupDir),files:[]};
for (const {file,previous,next} of updates) {
  const rel=path.relative(cwd,file);
  const target=path.join(backupDir,rel);
  fs.mkdirSync(path.dirname(target),{recursive:true});
  fs.writeFileSync(target,previous,'utf8');
  manifest.files.push({rel,originalHash:hash(previous),installedHash:hash(next)});
}
for (const {file,next} of updates) {
  fs.writeFileSync(file,next,'utf8');
  console.log('ĐÃ SỬA:',path.relative(cwd,file));
}
fs.writeFileSync(manifestPath,JSON.stringify(manifest,null,2),'utf8');
const writtenDash=fs.readFileSync(dashPath,'utf8');
const writtenRank=fs.readFileSync(rankPath,'utf8');
if (!(writtenDash.includes(importLine) && writtenDash.includes('data-daily-rank') && writtenRank.includes(canonicalToggle)))
  fail('Đã ghi nhưng kiểm tra cuối không đạt. Sử dụng bản sao trong '+path.relative(cwd,backupDir));
console.log('\nCÀI THÀNH CÔNG V19.42. Bản sao:',path.relative(cwd,backupDir));
console.log('Chạy tiếp: npm run build; npm run dev');
