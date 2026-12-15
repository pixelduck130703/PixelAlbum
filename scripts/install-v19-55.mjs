import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = process.cwd();
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const payloadDir = path.resolve(scriptDir, 'v19-55-payload');
const dry = process.argv.includes('--check');
const version = 'V19.55';
const modified = [
  'src/features/sales/SalesDashboard.jsx',
  'src/features/sales/components/SalesRanking.jsx',
  'src/features/warehouse/WarehouseDashboard.jsx',
];
const added = [
  'src/features/dashboard-shared/DashboardErrorDialog.jsx',
  'src/features/dashboard-shared/DashboardErrorDialog.css',
  'src/features/warehouse/V19_55_MobileCompact.css',
];
const manifestRel = '.pixelalbum-backups/v19-55-install.json';
const normalize = (v) => v.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
const sha = (v) => crypto.createHash('sha256').update(v).digest('hex');
function fail(message) { throw new Error(message); }
function findFile(rel) { return path.join(root, ...rel.split('/')); }
function findPayload(rel) { return path.join(payloadDir, ...rel.split('/')); }
function exists(rel){return fs.existsSync(findFile(rel))}
function replaceOnce(s, oldText, newText, label) {
  const count = s.split(oldText).length - 1;
  if (count !== 1) fail(`Không tìm thấy đúng 1 vị trí ${label} (tìm thấy ${count}). Chưa ghi file nào.`);
  return s.replace(oldText, newText);
}
function replaceRegexOnce(s, regex, replacement, label) {
  const matches = s.match(new RegExp(regex.source, regex.flags.includes('g') ? regex.flags : regex.flags+'g')) || [];
  if (matches.length !== 1) fail(`Không tìm thấy đúng 1 vị trí ${label} (tìm thấy ${matches.length}). Chưa ghi file nào.`);
  return s.replace(regex, replacement);
}
function removeLine(s, substring, label) {
  const lines = s.split('\n');
  const indices = lines.flatMap((line,i)=>line.includes(substring)?[i]:[]);
  if(indices.length!==1) fail(`Không tìm thấy đúng 1 dòng ${label} (tìm thấy ${indices.length}). Chưa ghi file nào.`);
  lines.splice(indices[0],1);
  return lines.join('\n');
}
function sales(s) {
  s = replaceOnce(s,
    "import DashboardHeader from '../dashboard-shared/DashboardHeader';",
    "import DashboardHeader from '../dashboard-shared/DashboardHeader';\nimport DashboardErrorDialog from '../dashboard-shared/DashboardErrorDialog';", 'import SalesDashboard');
  s = replaceRegexOnce(s,
    /(  const \[fxRetry, setFxRetry\] = useState\(0\);)/,
    "$1\n  const [rankingConnectionError, setRankingConnectionError] = useState('');\n  const onRankingErrorChange = useCallback((value) => { setRankingConnectionError((previous) => previous === value ? previous : value); }, []);", 'state ranking error');
  const block = `  /* V19.55: gộp các lỗi đồng bộ vào popup, không dùng thanh cảnh báo trong luồng trang. */
  const dashboardConnectionErrors = [
    error && \`Không kết nối được báo cáo doanh số: \${error}\`,
    warehouseState.error && \`Không tải được danh sách cơ sở: \${warehouseState.error}\`,
    warehouseState.loaded && warehouseId === null && 'Không tìm thấy cơ sở đã chọn trong danh sách. Vui lòng kiểm tra lại.',
    targetError && \`Không tải được mục tiêu: \${targetError}\`,
    adjacentReady && adjacentState.error && adjacentState.error,
    dailyRanksError && \`Không tải được xếp hạng ngày: \${dailyRanksError}\`,
    weeklyRanksError && \`Không tải được xếp hạng tuần: \${weeklyRanksError}\`,
    rankingConnectionError,
    onlineRateOffline && exchange?.unavailable && 'Không kết nối được tỉ giá trực tuyến. Tỉ giá đang tạm quy đổi 750 VND/THB.',
  ].filter(Boolean);
`;
  s = replaceOnce(s,'  return <main className="sd-root">',block+'  return <main className="sd-root">','trước JSX SalesDashboard');
  s = replaceOnce(s,'    <DashboardHeader active={team}/>','    <DashboardHeader active={team}/>\n    <DashboardErrorDialog errors={dashboardConnectionErrors} busy={loading} onRetry={() => { setRankingConnectionError(\'\'); setFxRetry((n) => n + 1); setRefresh((n) => n + 1); }} />','gắn popup SalesDashboard');
  s = replaceOnce(s,'<SalesRanking key={team} team={team} warehouseOptions={warehouseOptions} refresh={refresh} rate={rate}/>','<SalesRanking key={team} team={team} warehouseOptions={warehouseOptions} refresh={refresh} rate={rate} onErrorChange={onRankingErrorChange}/>','đồng bộ lỗi bảng xếp hạng');
  s = removeLine(s,'{onlineRateOffline && exchange?.unavailable && <div className="sd-alert"','cảnh báo tỉ giá');
  s = removeLine(s,'{error && <div className="sd-alert"','cảnh báo backend');
  s = removeLine(s,'{warehouseState.error && <div className="sd-alert"','cảnh báo danh sách cơ sở');
  s = removeLine(s,'{warehouseState.loaded && warehouseId === null && <div className="sd-alert"','cảnh báo không tìm thấy cơ sở');
  s = removeLine(s,'{targetError && <div className="sd-alert"','cảnh báo mục tiêu');
  s = removeLine(s,'{adjacentReady && adjacentState.error && <p className="sd-week-data-warning"','cảnh báo tuần giáp tháng');
  s = removeLine(s,'{dailyRanksError && <p className="sd-week-data-warning"','cảnh báo hạng ngày');
  s = removeLine(s,'{weeklyRanksError && <p className="sd-week-data-warning"','cảnh báo hạng tuần');
  return s;
}
function ranking(s){
  s = replaceOnce(s,"team = 'marketing' }) {", "team = 'marketing', onErrorChange }) {",'prop báo lỗi Ranking');
  s = replaceOnce(s,
    "  const totalTarget = assignedTargets.reduce((sum, row) => sum + row.targetVnd, 0);",
    "  const totalTarget = assignedTargets.reduce((sum, row) => sum + row.targetVnd, 0);\n  useEffect(() => {\n    if (typeof onErrorChange !== 'function') return;\n    onErrorChange(error ? `Bảng xếp hạng: ${error}` : employeeError ? `Không tải được nhân viên xếp hạng: ${employeeError}` : showCompletion && data?.targetError ? 'Không tải được mục tiêu bảng xếp hạng. Doanh số vẫn hiển thị.' : '');\n  }, [error, employeeError, showCompletion, data?.targetError, onErrorChange]);",
    'effect báo lỗi Ranking');
  s = removeLine(s,'{(error || employeeError) && <p className="sd-alert"','cảnh báo Ranking');
  s = removeLine(s,'{showCompletion && data?.targetError && <p className="sd-alert"','cảnh báo mục tiêu Ranking');
  return s;
}
function warehouse(s){
  s = replaceOnce(s,
    "import DashboardHeader from '../dashboard-shared/DashboardHeader';",
    "import DashboardHeader from '../dashboard-shared/DashboardHeader';\nimport DashboardErrorDialog from '../dashboard-shared/DashboardErrorDialog';",'import Warehouse');
  s = replaceOnce(s,"import './WarehouseDashboard.css';","import './WarehouseDashboard.css';\nimport './V19_55_MobileCompact.css';",'import CSS bảng mobile');
  // Only true network errors trigger the popup. Missing FX is only reported after one fetch attempt.
  s = replaceOnce(s,'  const [exchange,setExchange]=useState(null);', '  const [exchange,setExchange]=useState(null);\n  const [exchangeReady,setExchangeReady]=useState(false);', 'FX readiness state');
  s = replaceOnce(s,
    "    fetchExchangeRate(controller.signal).then(setExchange).catch(()=>setExchange(prev=>prev?{...prev,stale:true}:null));",
    "    setExchangeReady(false);\n    fetchExchangeRate(controller.signal).then((value)=>{if(!controller.signal.aborted){setExchange(value);setExchangeReady(true);}}).catch(()=>{if(!controller.signal.aborted){setExchange(prev=>prev?{...prev,stale:true}:null);setExchangeReady(true);}});",
    'FX fetch warehouse');
  const anchor="  const reportRange = from === to ? displayDate(from) : `${displayDate(from)} – ${displayDate(to)}`;";
  s = replaceOnce(s,anchor,anchor+`\n  /* V19.55: hiển thị lỗi kết nối bằng popup, không chèn banner dài vào dashboard. */
  const warehouseConnectionErrors = [
    rangeError,
    report.key === key && report.error && \`Không tải được báo cáo Cơ sở: \${report.error}\`,
    rateMode === 'online' && exchangeReady && (!Number.isFinite(live) || live <= 0) && 'Không tải được tỉ giá trực tuyến. Đang dùng tỉ giá dự phòng 750 VND/THB.',
  ].filter(Boolean);`,'tạo lỗi Warehouse');
  s = replaceOnce(s,
    '    <DashboardHeader active="warehouse"/>\n    <div className="sd-shell wh-shell">',
    '    <DashboardHeader active="warehouse"/>\n    <DashboardErrorDialog errors={warehouseConnectionErrors} busy={report.loading} onRetry={() => setRefresh((n) => n + 1)} />\n    <div className="sd-shell wh-shell">',
    'gắn popup Warehouse');
  s = removeLine(s,'{rangeError&&<div className="sd-alert"','cảnh báo khoảng ngày Warehouse');
  // The backend error banner spans 4 lines.
  s = replaceRegexOnce(s,
    /      \{report\.error&&<div className="sd-alert" role="alert" style=\{\{[^\n]+\}\}>\n        <span>[^\n]*<\/span>\n        <button[^\n]*<\/button>\n      <\/div>\}/,
    '', 'cảnh báo backend Warehouse');
  s = removeLine(s,"{rateMode==='online'&&(!Number.isFinite(live)||live<=0)&&<div className=\"wh-warning\"",'cảnh báo FX Warehouse');
  s = replaceOnce(s,"report.error?'Có lỗi kết nối. Xem thông báo phía trên.':'Đang đồng bộ số liệu...'","report.error?'Không kết nối được dữ liệu.':'Đang đồng bộ số liệu...'",'trạng thái bảng Warehouse');
  return s;
}
const patchers = new Map([
  [modified[0],sales], [modified[1],ranking], [modified[2],warehouse]
]);

function run(){
  if(!exists('package.json')) fail('Hãy chạy trong thư mục birthday-search (nơi có package.json).');
  for(const rel of [...modified,...added]){
    if(modified.includes(rel)&&!exists(rel)) fail(`Không tìm thấy ${rel}.`);
    if(added.includes(rel)&&!fs.existsSync(findPayload(rel))) fail(`Gói ZIP thiếu ${rel}.`);
  }
  const installed = fs.existsSync(findFile(manifestRel));
  if(dry){
    if(!installed){
      console.log('CHƯA CÀI V19.55.');
      process.exitCode=1;
      return;
    }
    const checks = [
      ['SalesDashboard popup',exists(modified[0])&&fs.readFileSync(findFile(modified[0]),'utf8').includes('dashboardConnectionErrors')],
      ['Ranking chuyển lỗi về popup',exists(modified[1])&&fs.readFileSync(findFile(modified[1]),'utf8').includes('onErrorChange')],
      ['Warehouse popup',exists(modified[2])&&fs.readFileSync(findFile(modified[2]),'utf8').includes('warehouseConnectionErrors')],
      ['Cột Cơ sở mobile',exists(added[2])],
      ['Component popup',exists(added[0])],
      ['CSS popup',exists(added[1])],
    ];
    checks.forEach(([name,ok])=>console.log(`${ok?'PASS':'FAIL'}: ${name}`));
    if(checks.every(([,pass])=>pass)) console.log('ĐÃ CÀI ĐỦ V19.55');
    else process.exitCode=1;
    return;
  }
  if(installed){console.log('V19.55 đã được cài. Chạy --check để kiểm tra.');return;}
  // Compute and validate all changes BEFORE any write.
  const output=new Map();
  const backups=new Map();
  for(const rel of modified){
    const bytes=fs.readFileSync(findFile(rel),'utf8');
    const bom=bytes.startsWith('\uFEFF')?'\uFEFF':'';
    const newline=bytes.includes('\r\n')?'\r\n':'\n';
    const src=normalize(bytes);
    if(src.includes('V19.55: gộp các lỗi đồng bộ')||src.includes('V19.55: hiển thị lỗi kết nối'))fail(`${rel} đã có dấu hiệu V19.55 nhưng thiếu manifest. Không ghi đè để tránh nhân đôi.`);
    const rewritten=patchers.get(rel)(src);
    if(src===rewritten)fail(`${rel} không có thay đổi.`);
    backups.set(rel,bytes);
    output.set(rel,bom+rewritten.replace(/\n/g,newline));
  }
  for(const rel of added){
    if(exists(rel)) fail(`${rel} đã tồn tại, không ghi đè file của anh. Vui lòng kiểm tra trước.`);
    output.set(rel,fs.readFileSync(findPayload(rel),'utf8'));
  }
  const stamp=new Date().toISOString().replace(/[:.]/g,'-');
  const backupDir=path.join(root,'.pixelalbum-backups',`v19-55-${stamp}`);
  // Backup first.
  for(const [rel,data] of backups){
    const dest=path.join(backupDir,...rel.split('/'));
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    fs.writeFileSync(dest,data,'utf8');
  }
  const manifest={version,backupDir:path.relative(root,backupDir),changedFiles:modified,addedFiles:added,sha256:Object.fromEntries([...output].map(([f,v])=>[f,sha(v)]))};
  try{
    for(const [rel,data] of output){
      const dest=findFile(rel);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,data,'utf8');
    }
    fs.mkdirSync(path.dirname(findFile(manifestRel)),{recursive:true});
    fs.writeFileSync(findFile(manifestRel),JSON.stringify(manifest,null,2),'utf8');
  }catch(e){
    for(const [rel,data] of backups) fs.writeFileSync(findFile(rel),data,'utf8');
    for(const rel of added) if(fs.existsSync(findFile(rel))) fs.unlinkSync(findFile(rel));
    fail(`Không cài được; đã khôi phục file cũ. ${e.message}`);
  }
  console.log('PASS: SalesDashboard + Sale popup lỗi');
  console.log('PASS: Ranking gửi lỗi về popup chung');
  console.log('PASS: Warehouse popup lỗi');
  console.log('PASS: Bỏ các banner lỗi kết nối');
  console.log('PASS: Cột Cơ sở mobile nhỏ hơn');
  console.log('PASS: Có bản sao lưu / hoàn nguyên');
  console.log('ĐÃ CÀI ĐỦ V19.55');
  console.log('Bản sao lưu:',path.relative(root,backupDir));
}
try{run()}catch(err){console.error('LỖI:',err.message);process.exitCode=1;}
