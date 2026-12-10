/**
 * PixelAlbum V19.40 — add daily employee rank inside daily revenue bars,
 * ranking fullscreen list-only, and remove over-personal UI help wording.
 * Install from repository root after merging src/ and scripts/ from ZIP.
 * Source checked against PixelAlbum/main 2026-12-10. Does not modify backend.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const root = process.cwd();
const base = path.join(root, 'src', 'features', 'sales');
const dash = path.join(base, 'SalesDashboard.jsx');
const ranking = path.join(base, 'components', 'SalesRanking.jsx');
const stylesheet = path.join(base, 'V19_40_RankBars_Expanded.css');
const stateFile = path.join(root, '.pixelalbum-backups', 'v19-40-install.json');
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const writeFile = (file, text) => {fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,text,'utf8');};

if (!fs.existsSync(path.join(root, 'package.json')) || ![dash, ranking, stylesheet].every(fs.existsSync)) {
  console.error('Thiếu package.json, source hoặc CSS V19.40. Giải nén ZIP đúng thư mục birthday-search rồi chạy từ thư mục gốc.');
  process.exit(1);
}
if (fs.existsSync(stateFile)) {
  console.log('V19.40 đã cài (đã có backup). Không sửa lại để tránh mất code.');
  process.exit(0);
}
function once(source, before, after, filename) {
  if (source.includes(after) && !source.includes(before)) return source;
  const count = source.split(before).length - 1;
  if (count !== 1) throw new Error(`${filename}: không tìm thấy đúng 1 vị trí cần sửa (${count}). Code local có thể khác main. Không ghi đè file.`);
  return source.replace(before, after);
}
function toneDown(s) {
  // Only UI source: remove direct-address marketing phrases, preserve all data/calculations.
  return s
    .replace(/Anh có thể\s+([\p{L}])/gu, (_, first) => first.toLocaleUpperCase('vi-VN'))
    .replace(/anh có thể\s+([\p{L}])/gu, (_, first) => first.toLocaleUpperCase('vi-VN'))
    .replace(/Anh chọn(?=\s|[.,!?;:])/gu, 'Chọn')
    .replace(/anh chọn(?=\s|[.,!?;:])/gu, 'Chọn');
}
let dashText = fs.readFileSync(dash,'utf8');
let rankText = fs.readFileSync(ranking,'utf8');

// Reuse existing daily-ranks API and rankLabel(date), not a made-up monthly order.
const barOld = '{r.recorded && <span className="sd-bar-label">{formatChartRevenue(r.revenueThb)}</span>}';
const barNew = barOld + '\n                    {r.recorded && r.revenueThb > 0 && rankLabel(r.date) !== \'—\' && <span className="sd-bar-rank" title={`Xếp hạng ngày ${r.date}`}>{rankLabel(r.date)}</span>}';
dashText = once(dashText, barOld, barNew, 'SalesDashboard.jsx');
const cssAnchor = "import './V19_28_Compact_Weekly.css';";
const cssAdded = cssAnchor + "\nimport './V19_40_RankBars_Expanded.css';";
dashText = once(dashText, cssAnchor, cssAdded, 'SalesDashboard.jsx');

const expandOld = 'onClick={() => setExpanded((prev) => !prev)}';
const expandNew = "onClick={() => { if (!expanded) setViewMode('list'); setExpanded((prev) => !prev); }}";
rankText = once(rankText, expandOld, expandNew, 'SalesRanking.jsx');
rankText = once(rankText,
  '    <div className="sd-ranking-filters">',
  '    {!expanded && <div className="sd-ranking-filters">',
  'SalesRanking.jsx');
rankText = once(rankText,
  '    </div>\n    <div className="sd-ranking-meta">',
  '    </div>}\n    <div className="sd-ranking-meta">',
  'SalesRanking.jsx');

// Apply wording update to all UI components, not to API, backend or data/model files.
const candidates = new Map([[dash,dashText],[ranking,rankText]]);
function scan(directory) {
  if (!fs.existsSync(directory)) return;
  for (const entry of fs.readdirSync(directory,{withFileTypes:true})) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === 'tests') continue;
    const file = path.join(directory,entry.name);
    if (entry.isDirectory()) scan(file);
    else if (entry.isFile() && /\.(jsx|tsx)$/.test(entry.name)) {
      const old = candidates.get(file) ?? fs.readFileSync(file,'utf8');
      const updated = toneDown(old);
      if (updated !== old || candidates.has(file)) candidates.set(file,updated);
    }
  }
}
scan(path.join(root,'src'));

const changes = [...candidates].map(([file,updated])=>({file,original:fs.readFileSync(file,'utf8'),updated}))
  .filter(({original,updated})=>original!==updated);
if (!changes.length) {console.log('Không có thay đổi mới; dường như V19.40 đã được cài.');process.exit(0);}
// Make a complete backup before any writes. Restore script refuses to overwrite later edits.
const backupDir = path.join(root,'.pixelalbum-backups','v19-40-originals');
for (const {file,original} of changes) {
  writeFile(path.join(backupDir,path.relative(root,file)),original);
}
const manifest = {version:'19.40',backupDir:path.relative(root,backupDir),files:changes.map(({file,updated})=>({relative:path.relative(root,file),updatedHash:sha(updated)}))};
for (const {file,updated} of changes) writeFile(file,updated);
writeFile(stateFile,JSON.stringify(manifest,null,2));
console.log('Đã cài V19.40. Sửa '+changes.length+' file; đã sao lưu trong .pixelalbum-backups/v19-40-originals');
console.log('Tiếp theo: npm run build && npm run dev');
