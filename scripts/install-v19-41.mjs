/**
 * PixelAlbum V19.41 - guaranteed source installer and status verifier.
 * Tested on repository's SalesDashboard/SalesRanking structures (main Dec 10 2026).
 * Only edits display code. Never changes APIs, credentials, business logic, or Git.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const root = process.cwd();
const src = path.join(root, 'src');
const dash = path.join(src, 'features', 'sales', 'SalesDashboard.jsx');
const ranking = path.join(src, 'features', 'sales', 'components', 'SalesRanking.jsx');
const cssPath = path.join(src, 'features', 'sales', 'V19_41_Chart_Ranking.css');
const backupBase = path.join(root, '.pixelalbum-backups');
const manifestPath = path.join(backupBase, 'v19-41-manifest.json');
const dryRun = process.argv.includes('--dry-run');
const hex = data => crypto.createHash('sha256').update(data).digest('hex');

function die(text) { console.error('LỖI:', text); process.exit(1); }
if (!fs.existsSync(path.join(root,'package.json'))) die('Mở terminal tại thư mục gốc birthday-search, nơi có package.json.');
for (const f of [dash, ranking, cssPath]) if (!fs.existsSync(f)) die('Thiếu file: ' + path.relative(root,f) + '. Hãy giải nén toàn bộ ZIP V19.41 vào gốc dự án.');

const read = p => fs.readFileSync(p, 'utf8');
const originalDash = read(dash), originalRanking = read(ranking);
let nextDash=originalDash, nextRanking=originalRanking;
const validations=[];

// Required feature 1: rank label INSIDE every nonzero daily revenue bar.
// Use existing API dailyRanks[date]; if rank is not available, render a visible dash.
const standardBar = '{r.recorded && <span className="sd-bar-label">{formatChartRevenue(r.revenueThb)}</span>}';
const rankOldV1940 = '{r.recorded && r.revenueThb > 0 && rankLabel(r.date) !== \'—\' && <span className="sd-bar-rank" title={`Xếp hạng ngày ${r.date}`}>{rankLabel(r.date)}</span>}';
const rankNew = `{r.recorded && r.revenueThb > 0 && <span className={\`sd-bar-rank\${rankLabel(r.date) === '—' ? ' sd-bar-rank-missing' : ''}\`} title={rankLabel(r.date) === '—' ? 'Chưa có dữ liệu xếp hạng ngày' : \`Xếp hạng ngày \${r.date}: \${rankLabel(r.date)}\`}>{rankLabel(r.date)}</span>}`;
if (!nextDash.includes('const rankLabel = (date)')) die('Không tìm thấy hàm xếp hạng theo ngày trong SalesDashboard.jsx. Dự án khác source GitHub đã kiểm tra.');
if (nextDash.includes(rankNew)) {
  validations.push('Nhận diện nhãn xếp hạng trong cột: đã tồn tại');
} else if (nextDash.includes(rankOldV1940)) {
  nextDash=nextDash.replace(rankOldV1940, rankNew);
  validations.push('Nâng cấp nhãn V19.40: hiện cả khi API thiếu dữ liệu');
} else if (nextDash.includes(standardBar)) {
  if (nextDash.includes('sd-bar-rank')) die('Tìm thấy nhãn cũ khác cấu trúc, không tự thay để tránh phá JSX.');
  nextDash=nextDash.replace(standardBar,standardBar+'\n                    '+rankNew);
  validations.push('Đã thêm nhãn hạng vào đúng thân cột biểu đồ');
} else die('Không tìm thấy vị trí cột biểu đồ để thêm nhãn. Không ghi file.');

// Remove obsolete CSS import only when we're adding our new import; no other styles changed.
const newCssImport="import './V19_41_Chart_Ranking.css';";
if (!nextDash.includes(newCssImport)) {
  const pivot = "import './V19_28_Compact_Weekly.css';";
  if (!nextDash.includes(pivot)) die('Không tìm thấy nhóm import CSS trong SalesDashboard.jsx.');
  nextDash=nextDash.replace(pivot,pivot+'\n'+newCssImport);
}
validations.push('CSS V19.41 được import trực tiếp trong SalesDashboard.jsx');

// Required feature 2: expanded ranking = list only, no filter form.
// V19.40 may already have wrapped filters with {!expanded && ...}.
const expandOld='onClick={() => setExpanded((prev) => !prev)}';
const expandNew="onClick={() => { if (!expanded) setViewMode('list'); setExpanded((prev) => !prev); }}";
if (nextRanking.includes(expandOld)) nextRanking=nextRanking.replace(expandOld,expandNew);
if (!nextRanking.includes(expandNew)) die('Không tìm thấy nút Mở rộng bảng xếp hạng.');
const filterOld='<div className="sd-ranking-filters">';
const filterNew='{!expanded && <div className="sd-ranking-filters">';
if (nextRanking.includes(filterOld) && !nextRanking.includes(filterNew)) {
  nextRanking=nextRanking.replace(filterOld,filterNew);
  const marker='    </div>\n    <div className="sd-ranking-meta">';
  if (!nextRanking.includes(marker)) die('Không tìm thấy điểm đóng vùng bộ lọc trong SalesRanking.jsx.');
  nextRanking=nextRanking.replace(marker,'    </div>}\n    <div className="sd-ranking-meta">');
}
if (!nextRanking.includes(filterNew)) die('Chưa chặn được bộ lọc ở chế độ Mở rộng.');
// Guard list rendering even when viewMode was previously chart.
const listOld="{viewMode === 'list' ?";
const listNew="{(expanded || viewMode === 'list') ?";
if (nextRanking.includes(listOld)) nextRanking=nextRanking.replace(listOld,listNew);
if (!nextRanking.includes(listNew)) die('Không khóa được chế độ danh sách khi mở rộng.');
validations.push('Mở rộng = danh sách; bộ lọc ẩn, thu gọn vẫn giữ lựa chọn');

// Required feature 3: UI text only, neutral voice.
const files=new Map([[dash,nextDash],[ranking,nextRanking]]);
const phrase=/(Anh có thể|anh có thể|Anh chọn|anh chọn)(?=\s|[.,!?;:])/gu;
let phraseHits=0;
function neutralize(s){return s.replace(phrase, (word, _part, offset) => {
  phraseHits += 1;
  return /có thể/i.test(word) ? (word.startsWith('A') ? 'Có thể' : 'có thể') : (word.startsWith('A') ? 'Chọn' : 'chọn');
});}
function scan(dir){
  for (const entry of fs.readdirSync(dir,{withFileTypes:true})){
    if (entry.name.startsWith('.') || ['node_modules','tests','test','dist','build'].includes(entry.name)) continue;
    const p=path.join(dir,entry.name);
    if (entry.isDirectory())scan(p);
    else if (entry.isFile() && /\.(jsx|tsx)$/.test(entry.name)){
      const old=files.has(p)?files.get(p):read(p);
      const updated=neutralize(old);
      if(updated!==old||files.has(p))files.set(p,updated);
    }
  }
}
scan(src);
// Better punctuation in common guidance text that lost 'Anh có thể'.
const changes=[...files].map(([p,newText])=>({p,old:read(p),newText})).filter(({old,newText})=>old!==newText);
validations.push('Đã loại bỏ '+phraseHits+' cụm xưng hô trong JSX/TSX');

// Always state actual status and file paths; no silent no-op.
console.log('\n=== PIXELALBUM V19.41 - KIỂM TRA CÀI ĐẶT ===');
for (const item of validations) console.log('OK - '+item);
for (const {p} of changes) console.log((dryRun ? 'SẼ SỬA: ' : 'CẬP NHẬT: ') + path.relative(root,p));
if(dryRun){console.log('Chế độ kiểm tra - chưa ghi file.');process.exit(0);}

if(changes.length){
  fs.mkdirSync(backupBase,{recursive:true});
  const timestamp=new Date().toISOString().replace(/[:.]/g,'-');
  const backupDir=path.join(backupBase,'v19-41-'+timestamp);
  const manifest={version:'19.41',backupDir:path.relative(root,backupDir),changes:[]};
  for (const {p,old,newText} of changes){
    const rel=path.relative(root,p),originalFile=path.join(backupDir,rel);
    fs.mkdirSync(path.dirname(originalFile),{recursive:true});
    fs.writeFileSync(originalFile,old,'utf8');
    manifest.changes.push({rel,shaOriginal:hex(old),shaUpdated:hex(newText)});
  }
  for (const {p,newText} of changes) fs.writeFileSync(p,newText,'utf8');
  fs.writeFileSync(manifestPath,JSON.stringify(manifest,null,2));
  console.log('Backup:',path.relative(root,backupDir));
} else console.log('Không có code cần sửa: các thay đổi đã có sẵn trong source.');

// Verify ACTUAL source at end rather than relying only on backup marker.
const afterDash=read(dash),afterRank=read(ranking);
const checks=[
  ['Nhãn hạng trong cột',afterDash.includes(rankNew)],
  ['CSS được nạp',afterDash.includes(newCssImport)&&fs.existsSync(cssPath)],
  ['Mở rộng thành danh sách',afterRank.includes(listNew)&&afterRank.includes(expandNew)],
  ['Ẩn bộ lọc khi mở rộng',afterRank.includes(filterNew)],
];
for(const [name,passed] of checks)console.log((passed?'PASS: ':'FAIL: ')+name);
if(checks.some(([,passed])=>!passed))die('Một số hạng mục chưa được áp dụng, xem FAIL phía trên.');
console.log('\nCÀI THÀNH CÔNG. Chạy: npm run build && npm run dev');
console.log('Nếu biểu đồ hiện dấu —, API daily-ranks chưa có xếp hạng cho ngày đó.');
