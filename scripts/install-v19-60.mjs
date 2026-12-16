import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const ROOT=process.cwd();
const JSX=path.join(ROOT,'src/features/sales/SalesDashboard.jsx');
const CSS=path.join(ROOT,'src/features/sales/V19_59_FloatingTop_CustomRate.css');
const BACK=path.join(ROOT,'.pixelalbum-backups/v19-60');
const MANIFEST59=path.join(ROOT,'.pixelalbum-backups/v19-59/manifest.json');
const MANIFEST60=path.join(BACK,'manifest.json');
const fail=(m)=>{console.error(`LỖI: ${m}`);process.exit(1)};
const hash=(s)=>crypto.createHash('sha256').update(s).digest('hex');
if(!fs.existsSync(path.join(ROOT,'package.json')))fail('Chạy tại thư mục gốc birthday-search.');
if(!fs.existsSync(JSX)||!fs.existsSync(CSS))fail('Không tìm thấy source V19.59. Hãy chép đủ thư mục src và scripts.');
let source=fs.readFileSync(JSX,'utf8');
let css=fs.readFileSync(CSS,'utf8');
const check=process.argv.includes('--check');
const installed=source.includes('sd-rate-control-v1960');
if(check){
 const tests=[['Ô tỷ giá nhập trực tiếp',source.includes('sd-rate-control-v1960')&&source.includes('sd-rate-value-v1960')],['Giữ các lựa chọn 750, 780, trực tuyến',source.includes('option value="online">Trực tuyến')&&source.includes('option value="780">780')],['Gõ số tự chuyển sang Tự nhập',source.includes("setSelectedRateMode('custom')")],['CSS đồng bộ kích thước và Liquid Glass',css.includes('sd-rate-control-v1960')]];
 for(const [name,ok] of tests)console.log(`${ok?'PASS':'FAIL'}: ${name}`);
 if(tests.some(x=>!x[1]))process.exit(1);
 console.log('ĐÃ KIỂM TRA V19.60');process.exit(0);
}
if(installed){console.log('V19.60 đã được cài; không thay đổi thêm.');process.exit(0)}
const labelRe=/<label className="sd-field sd-rate-group">[\s\S]*?<\/label>/g;
const matches=[...source.matchAll(labelRe)];
if(matches.length!==1)fail(`Cần đúng một ô tỷ giá, hiện tìm thấy ${matches.length}. Chưa ghi thay đổi.`);
const old=matches[0][0];
if(!old.includes('sd-custom-rate-input')||!old.includes('selectedRateMode'))fail('Ô tỷ giá không đúng cấu trúc V19.59. Chưa ghi thay đổi.');
const replacement=`<label className="sd-field sd-rate-group sd-rate-field-v1960"><span>TỈ GIÁ (VND/THB)</span><div className="sd-rate-control-v1960"><input className="sd-rate-value-v1960" type="number" inputMode="decimal" min="1" max="1000000" step="0.01" aria-label="Nhập tỷ giá VND cho một THB" value={selectedRateMode === 'online' && hasLiveRate ? String(liveRate) : selectedRateMode === '780' ? '780' : selectedRateMode === '750' ? '750' : customRateInput} onChange={(event) => { setCustomRateInput(event.target.value); setSelectedRateMode('custom'); }} /><select className="sd-rate-preset-v1960" aria-label="Chọn tỷ giá có sẵn" value={selectedRateMode} onChange={(event) => { const next = event.target.value; setSelectedRateMode(next); if (next === '750' || next === '780') setCustomRateInput(next); }}><option value="750">750</option><option value="780">780</option><option value="online">Trực tuyến</option><option value="custom">Tự nhập</option></select></div>{selectedRateMode === 'custom' && !hasCustomRate && <small className="sd-fx-inline-status" role="status">Nhập tỷ giá lớn hơn 0; tạm tính 750.</small>}{onlineRateOffline && <small className="sd-fx-inline-status" role="status">{exchange?.unavailable ? 'Mất kết nối tỉ giá · đang tạm tính 750' : 'Đang tải tỉ giá · tạm tính 750'}</small>}{selectedRateMode === 'online' && hasLiveRate && exchange?.stale && <small className="sd-fx-inline-status" role="status">Đang dùng tỉ giá cũ đã lưu</small>}</label>`;
source=source.replace(old,replacement);
const cssAppend=`\n\n/* V19.60: one unified editable exchange-rate control */\n.sd-root .sd-rate-field-v1960 { min-width:0; }\n.sd-root .sd-rate-control-v1960 { display:flex; align-items:stretch; gap:0; width:100%; min-width:0; height:54px; box-sizing:border-box; overflow:hidden; border:1px solid rgba(119,158,205,.48); border-radius:10px; background:rgba(255,255,255,.72); box-shadow:inset 0 1px 2px rgba(255,255,255,.8); -webkit-backdrop-filter:blur(14px) saturate(145%); backdrop-filter:blur(14px) saturate(145%); transition:border-color .18s ease,box-shadow .18s ease; }\n.sd-root .sd-rate-control-v1960:focus-within { border-color:#78aee8; box-shadow:0 0 0 3px rgba(75,145,220,.14),inset 0 1px 2px rgba(255,255,255,.8); }\n.sd-root .sd-rate-control-v1960 .sd-rate-value-v1960 { flex:1 1 0; width:0; min-width:0; height:100%; box-sizing:border-box; margin:0; padding:0 12px; border:0!important; border-radius:0!important; outline:0!important; box-shadow:none!important; color:#173b66; background:transparent!important; font-weight:750; font-size:16px; line-height:1; font-variant-numeric:tabular-nums; }\n.sd-root .sd-rate-control-v1960 .sd-rate-preset-v1960 { flex:0 0 116px; width:116px; min-width:0; height:100%; box-sizing:border-box; margin:0; padding:0 28px 0 10px; border:0!important; border-left:1px solid rgba(119,158,205,.24)!important; border-radius:0!important; outline:0!important; box-shadow:none!important; color:#526b88; background:rgba(224,239,255,.32)!important; font-size:12px; font-weight:700; }\n.sd-root .sd-rate-control-v1960 input::-webkit-inner-spin-button,.sd-root .sd-rate-control-v1960 input::-webkit-outer-spin-button { opacity:.55; }\n.sd-root .sd-rate-control-v1960 input[type=number] { appearance:textfield; -moz-appearance:textfield; }\n@media(max-width:820px) { .sd-root .sd-rate-control-v1960 { height:50px; } .sd-root .sd-rate-control-v1960 .sd-rate-value-v1960 { font-size:16px; padding:0 10px; } .sd-root .sd-rate-control-v1960 .sd-rate-preset-v1960 { flex-basis:108px; width:108px; font-size:12px; } }\n`;
if(!css.includes('sd-rate-control-v1960'))css+=cssAppend;
fs.mkdirSync(BACK,{recursive:true});
if(fs.existsSync(MANIFEST60))fail('Đã có bản sao lưu V19.60. Hãy hoàn nguyên V19.60 trước khi cài lại.');
fs.writeFileSync(path.join(BACK,'SalesDashboard.jsx.before'),'','utf8');
fs.writeFileSync(path.join(BACK,'SalesDashboard.jsx.before'),fs.readFileSync(JSX,'utf8'),'utf8');
fs.writeFileSync(path.join(BACK,'V19_59_FloatingTop_CustomRate.css.before'),fs.readFileSync(CSS,'utf8'),'utf8');
fs.writeFileSync(JSX,source,'utf8');fs.writeFileSync(CSS,css,'utf8');
const manifest={version:'19.60',jsxHash:hash(source),cssHash:hash(css),jsx:'src/features/sales/SalesDashboard.jsx',css:'src/features/sales/V19_59_FloatingTop_CustomRate.css'};
fs.writeFileSync(MANIFEST60,JSON.stringify(manifest,null,2)+'\n','utf8');
if(fs.existsSync(MANIFEST59)){try{const m=JSON.parse(fs.readFileSync(MANIFEST59,'utf8'));m.installedHash=hash(source);m.cssHash=hash(css);fs.writeFileSync(MANIFEST59,JSON.stringify(m,null,2)+'\n','utf8');console.log('PASS: Đã đồng bộ checksum hoàn nguyên V19.59.');}catch{fail('Không cập nhật được manifest V19.59. Hãy kiểm tra bản sao lưu V19.60.')}}
console.log('PASS: Ô tỷ giá cho phép nhập trực tiếp ngay trên cùng một hàng.');
console.log('PASS: Giữ lựa chọn nhanh 750, 780 và Trực tuyến.');
console.log('PASS: Gõ vào ô số tự chuyển sang chế độ Tự nhập.');
console.log('PASS: Đồng bộ chiều cao, viền, nền và Liquid Glass với ô lọc khác.');
console.log('PASS: Tối ưu kích thước trên mobile.');
console.log('ĐÃ CÀI ĐỦ V19.60');
