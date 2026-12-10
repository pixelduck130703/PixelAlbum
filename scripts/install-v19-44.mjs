/**
 * PixelAlbum V19.44: real sales = success.price + success.shipping_fee.
 * Supports V19.42 and V19.43 already installed; validates BEFORE writing.
 * No source string from a previous ZIP is required beyond the existing app.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const cwd=process.cwd();
const dry=process.argv.includes('--dry-run');
const check=process.argv.includes('--check');
const hash=(data)=>crypto.createHash('sha256').update(data).digest('hex');
function fail(message){console.error('LỖI V19.44:',message,'\nChưa sửa file nào.');process.exit(1);}
if(!fs.existsSync(path.join(cwd,'package.json'))) fail('Hãy chạy tại thư mục birthday-search chứa package.json.');

const paths={
 dash:'src/features/sales/SalesDashboard.jsx',
 ranking:'src/features/sales/components/SalesRanking.jsx',
 saleModel:'src/features/sale/saleMarketingModel.js',
 server:'server/services/pancakeSales.js',
 daily:'server/services/dailyEmployeeRanks.js',
 weekly:'server/services/weeklyEmployeeRanks.js',
 storage:'src/features/sales/utils/salesTemporaryRevenue.js',
 saleTest:'src/features/sale/tests/saleMarketingModel.test.js',
 dailyTest:'server/tests/dailyEmployeeRanks.test.js',
 adapter:'src/features/sales/realSalesAdapter.js',
 css:'src/features/sales/V19_44_RealSales.css',
};
const full=(p)=>path.join(cwd,...p.split('/'));
const old={};
for(const [key,file] of Object.entries(paths)){
  if(!fs.existsSync(full(file)))fail('Thiếu '+file+'. Giải nén cả hai thư mục src và scripts; backend phải có thư mục server.');
  old[key]=fs.readFileSync(full(file),'utf8');
}
const expectedImport="import './V19_44_RealSales.css';";
const adapterImport="import { fetchMarketingRealSalesDaily, fetchMarketingRealSalesRanking } from './realSalesAdapter';";
const edits=new Map();
function edit(key,updated){if(updated!==old[key])edits.set(paths[key],updated);}

let dash=old.dash;
if(!dash.includes(adapterImport)){
  const anchor=/^import\s+\{\s*fetchSaleMarketingEmployees[^\n]+from\s+['"]\.\.\/sale\/saleMarketingAdapter['"];?$/m;
  if(!anchor.test(dash))fail('Không nhận diện được import Sale trong SalesDashboard.jsx.');
  dash=dash.replace(anchor,(v)=>v+'\n'+adapterImport);
}
let rankCalls=0;
dash=dash.replace(/\(isSale\s*\?\s*fetchSaleMarketingRanking\s*:\s*fetchSalesRanking\)/g,()=>{rankCalls++;return '(isSale ? fetchSaleMarketingRanking : fetchMarketingRealSalesRanking)';});
dash=dash.replace(/\(isSale\s*\?\s*fetchSaleMarketingDaily\s*:\s*fetchDailySales\)/g,'(isSale ? fetchSaleMarketingDaily : fetchMarketingRealSalesDaily)');
// Also handle a previously installed V19.44 without changing code on rerun.
if(!dash.includes('fetchMarketingRealSalesRanking)')||!dash.includes('fetchMarketingRealSalesDaily)'))
  fail('Không tìm thấy các vị trí nạp báo cáo Marketing trong SalesDashboard.jsx.');

const chartAttr="data-daily-rank={r.recorded && r.revenueThb > 0 && Number.isSafeInteger(dailyRanks[r.date]) && dailyRanks[r.date] > 0 ? `#${dailyRanks[r.date]}` : ''}";
if(/data-daily-rank\s*=/.test(dash)){
  const matches=[...dash.matchAll(/data-daily-rank\s*=\s*\{/g)];
  if(matches.length!==1)fail('Cần đúng một thuộc tính data-daily-rank, hiện có '+matches.length+'.');
  const start=matches[0].index;
  const begin=start+matches[0][0].length-1;
  let depth=0, end=-1;
  for(let i=begin;i<dash.length;i++){
    if(dash[i]==='{')depth++;
    if(dash[i]==='}') {depth--;if(depth===0){end=i;break;}}
  }
  if(end<0)fail('Không tìm thấy dấu đóng của data-daily-rank.');
  dash=dash.slice(0,start)+chartAttr+dash.slice(end+1);
}else{
  const barDiv=/<div(?=\s+className=\{\s*`sd-bar\b)/g;
  const count=[...dash.matchAll(barDiv)].length;
  if(count!==1)fail('Không nhận diện được duy nhất cột sd-bar trong biểu đồ.');
  dash=dash.replace(barDiv,'<div '+chartAttr);
}
if(!dash.includes(expectedImport)){
  const imports=[...dash.matchAll(/^import\s+['"]\.\/[^'"\r\n]+\.css['"];?[ \t]*$/gm)];
  if(!imports.length)fail('Không có import CSS trong SalesDashboard.jsx.');
  const last=imports.at(-1),at=last.index+last[0].length;
  dash=dash.slice(0,at)+'\n'+expectedImport+dash.slice(at);
}
// V19.43 had removed '#'; restore original rank marker for DAILY and WEEKLY tables.
dash=dash.replace(/\?\s*`\$\{dailyRanks\[date\]\}`\s*:\s*'—'/g,"? `#${dailyRanks[date]}` : '—'");
dash=dash.replace(/\?\s*`\$\{weeklyRanks\[weekStart\]\}`\s*:\s*'—'/g,"? `#${weeklyRanks[weekStart]}` : '—'");
dash=dash.replaceAll('TIỀN HÀNG','DOANH SỐ').replaceAll('Tiền hàng','Doanh số').replaceAll('tiền hàng','doanh số');
edit('dash',dash);

let ranking=old.ranking;
if(!ranking.includes("from '../realSalesAdapter'")){
  const match=/^import\s+\{\s*fetchSaleMarketingEmployees[^\n]+from\s+['"]\.\.\/\.\.\/sale\/saleMarketingAdapter['"];?$/m;
  if(!match.test(ranking)) fail('Không tìm thấy import adapter Sale của bảng xếp hạng.');
  ranking=ranking.replace(match,(line)=>line+"\nimport { fetchMarketingRealSalesRanking } from '../realSalesAdapter';");
}
ranking=ranking.replace(/\(isSale\s*\?\s*fetchSaleMarketingRanking\s*:\s*fetchSalesRanking\)/g,'(isSale ? fetchSaleMarketingRanking : fetchMarketingRealSalesRanking)');
if(!ranking.includes('fetchMarketingRealSalesRanking)'))fail('Không tìm thấy lệnh lấy bảng xếp hạng Marketing trong SalesRanking.jsx.');
ranking=ranking.replaceAll('TIỀN HÀNG','DOANH SỐ').replaceAll('Tiền hàng','Doanh số').replaceAll('tiền hàng','doanh số');
edit('ranking',ranking);

let model=old.saleModel;
const field=/revenueThb:\s*row\.revenueThb/g;
model=model.replace(field,'revenueThb: row.salesThb');
model=model.replace(/typeof row\.revenueThb !== 'number' \|\| !Number\.isFinite\(row\.revenueThb\)/g,
  "typeof row.revenueThb !== 'number' || !Number.isFinite(row.revenueThb)");
// Transform must strictly reject unavailable salesThb; no fallback to price.
if(!model.includes('revenueThb: row.salesThb'))fail('Không nhận diện được trường doanh số trong saleMarketingModel.js.');
model=model.replace(/throw new Error\('Pancake không trả đủ trường [^']+'\);/,
  "throw new Error('Thiếu shipping_fee nên chưa tính được Doanh số thật từ Pancake. Không tự thay bằng Tiền hàng.');");
model=model.replace(/const measureLabel = '[^']+';/,"const measureLabel = 'Doanh số';");
if(!model.includes('rows.sort((a, b) => b.revenueThb')){
  const marker='  return { rows, employeeDaily, measureLabel, updatedAt: report.updatedAt };';
  if(!model.includes(marker))fail('Không tìm thấy return của convertSaleReport trong saleMarketingModel.js.');
  model=model.replace(marker,"  rows.sort((a, b) => b.revenueThb - a.revenueThb || a.name.localeCompare(b.name, 'vi'));\n"+marker);
}
edit('saleModel',model);

let server=old.server;
if(!server.includes("'marketer'].includes(role)")){
  const source="['assign','update','create'].includes(role)";
  if(!server.includes(source))fail('Backend getSaleReport có cách kiểm tra vai trò khác.');
  server=server.replace(source,"['assign','update','create','marketer'].includes(role)");
}
edit('server',server);

function upgradeRankSource(content,label){
  let result=content;
  const original='const cents = row.success.price;';
  const replacement=`const cents = Number.isFinite(row.success.price) && Number.isFinite(row.success.shipping_fee)\n      ? row.success.price + row.success.shipping_fee : Number.NaN;`;
  if(result.includes(original))result=result.replace(original,replacement);
  if(!result.includes(replacement))fail('Không thấy nơi tính hạng ${label}; kiểm tra server/services/'+label+'.js');
  const select=/\['select_fields\[\]',\s*'price'\],\s*\['select_fields\[\]',\s*'order_count'\],/;
  if(select.test(result))result=result.replace(select,"['select_fields[]', 'price'], ['select_fields[]', 'shipping_fee'], ['select_fields[]', 'order_count'],");
  if(!result.includes("['select_fields[]', 'shipping_fee']"))fail('Chưa thêm shipping_fee vào truy vấn xếp hạng '+label);
  return result;
}
edit('daily',upgradeRankSource(old.daily,'dailyEmployeeRanks'));
edit('weekly',upgradeRankSource(old.weekly,'weeklyEmployeeRanks'));

// Old temporary price edits must not overwrite the newly corrected sales metric.
let storage=old.storage;
storage=storage.replace('pixelalbum-sales-dashboard-temporary-revenue-v1:', 'pixelalbum-sales-dashboard-temporary-real-sales-v2:');
if(!storage.includes('pixelalbum-sales-dashboard-temporary-real-sales-v2:'))fail('Không tìm thấy key dữ liệu chỉnh tạm trong salesTemporaryRevenue.js.');
edit('storage',storage);

// Keep tests consistent with the new metric.
let dailyTest=old.dailyTest;
dailyTest=dailyTest.replace(/success:\{price:(\d+)\}/g,'success:{price:$1,shipping_fee:0}');
dailyTest=dailyTest.replace('ranks employees by daily price','ranks employees by daily sales');
if(!dailyTest.includes("shipping_fee:0"))fail('Không nhận diện được fixtures xếp hạng ngày.');
if(!dailyTest.includes('shipping fees can change ranks')){
 dailyTest += `\ntest('shipping fees can change ranks', () => {\n  const rows = [\n    { 'Time.day':'2026-12-02', 'User.id':'a', success:{price:10000,shipping_fee:0} },\n    { 'Time.day':'2026-12-02', 'User.id':'b', success:{price:9500,shipping_fee:1000} },\n  ];\n  const ranks=normalizeDailyRanks(rows,'2026-12-01','2026-12-31');\n  assert.equal(ranks.get('2026-12-02').get('b'),1);\n  assert.equal(ranks.get('2026-12-02').get('a'),2);\n});\n`;
}
edit('dailyTest',dailyTest);

let saleTest=old.saleTest;
const oldFallback=/test\('Thiếu doanh số[^\n]*\n(?:[^]*?)\n\}\);/;
if(oldFallback.test(saleTest)){
 saleTest=saleTest.replace(oldFallback,`test('Thiếu phí vận chuyển thì báo lỗi, không dùng price làm doanh số',()=>{\n  const missing={...report,rows:report.rows.map(r=>({...r,salesThb:null}))};\n  assert.throws(()=>convertSaleReport(missing),/shipping_fee|Doanh số/);\n});`);
}
edit('saleTest',saleTest);

const expected=(values)=>[
 ['Đã cài import Marketing sales thật',values.dash.includes(adapterImport)],
 ['Biểu đồ có #hạng không nền',values.dash.includes(chartAttr)&&values.dash.includes(expectedImport)],
 ['Cả hai chỗ ranking/daily Marketing dùng salesThb',values.dash.includes('fetchMarketingRealSalesRanking)')&&values.dash.includes('fetchMarketingRealSalesDaily)')],
 ['Bảng xếp hạng Marketing đổi nguồn dữ liệu',values.ranking.includes('fetchMarketingRealSalesRanking)')],
 ['Sale lấy salesThb không lấy price',values.saleModel.includes('revenueThb: row.salesThb')&&!values.saleModel.includes('revenueThb: row.revenueThb')],
 ['Backend cho role marketer',values.server.includes("'marketer'].includes(role)")],
 ['Hạng ngày tính cả phí VC',values.daily.includes('row.success.price + row.success.shipping_fee')],
 ['Hạng tuần tính cả phí VC',values.weekly.includes('row.success.price + row.success.shipping_fee')],
 ['Không dùng số chỉnh tạm từ hệ price cũ',values.storage.includes('temporary-real-sales-v2:')],
 ['File adapter và CSS tồn tại',values.adapter.includes('fetchMarketingRealSalesDaily')&&values.css.includes('background: none !important')],
];
const values={...old};
for(const [key,file] of Object.entries(paths)){
 if(edits.has(file))values[key]=edits.get(file);
}
const allChecks=expected(check?old:values);
console.log('\n=== PIXELALBUM V19.44 — DOANH SỐ THẬT ===');
for(const [label,ok] of allChecks)console.log((ok?'PASS':'FAIL')+': '+label);
if(check){
  if(allChecks.some(x=>!x[1])){console.error('CHƯA CÀI ĐỦ V19.44.');process.exit(2);}
  console.log('ĐÃ CÀI ĐỦ V19.44.');process.exit(0);
}
if(allChecks.some(x=>!x[1]))fail('Source không khớp, không sửa nửa chừng.');
if(dry){
 console.log('Xem trước các file cần sửa:');for(const p of edits.keys())console.log(' - '+p);
 process.exit(0);
}
if(!edits.size){console.log('Đã cài V19.44, không cần sửa thêm.');process.exit(0);}
const backupDir=path.join(cwd,'.pixelalbum-backups','v19-44-'+new Date().toISOString().replace(/[:.]/g,'-'));
const manifest={version:'19.44',backupDir:path.relative(cwd,backupDir),files:[]};
for(const [rel,after] of edits){
 const dest=path.join(backupDir,rel);fs.mkdirSync(path.dirname(dest),{recursive:true});
 const before=fs.readFileSync(full(rel),'utf8');fs.writeFileSync(dest,before,'utf8');
 manifest.files.push({path:rel,beforeHash:hash(before),afterHash:hash(after)});
}
// Only after all backups succeeded: update files.
for(const [rel,after] of edits){
 fs.writeFileSync(full(rel),after,'utf8');console.log('ĐÃ CẬP NHẬT:',rel);
}
fs.mkdirSync(path.join(cwd,'.pixelalbum-backups'),{recursive:true});
fs.writeFileSync(path.join(cwd,'.pixelalbum-backups','v19-44-last.json'),JSON.stringify(manifest,null,2),'utf8');
console.log('\nCÀI THÀNH CÔNG V19.44. Chạy npm run build; npm run dev.');
console.log('LƯU Ý: Muốn online cũng đổi doanh số phải triển khai lại backend (server/services/pancakeSales.js và 2 dịch vụ xếp hạng).');
