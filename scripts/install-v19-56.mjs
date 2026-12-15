import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = process.cwd();
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const payloadRoot = path.join(scriptDir, 'v19-56-payload');
const jsxPath = 'src/features/sales/components/SalesRanking.jsx';
const routePath = 'server/routes/sales.js';
const extraPaths = [
  'server/services/employeeOrderRange.js',
  'server/routes/employeeOrderRange.js',
  'server/tests/employeeOrderRange.test.js',
  'src/features/sales/employeeOrdersService.js',
  'src/features/sales/components/EmployeeOrdersDrawer.jsx',
  'src/features/sales/components/EmployeeOrdersDrawer.css',
];
const hash = s => crypto.createHash('sha256').update(s).digest('hex');
function fail(s) { console.error('LỖI:', s); process.exit(1); }
function read(rel) { return fs.readFileSync(path.join(root, rel), 'utf8'); }
function write(rel, s) { const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), {recursive:true}); fs.writeFileSync(f, s, 'utf8'); }
function withLF(s) { return s.replace(/\r\n/g, '\n').replace(/^\uFEFF/, ''); }
function replaceOnce(s, match, replacement, label) {
  if (!s.includes(match)) throw new Error('Không tìm thấy điểm sửa: ' + label);
  if (s.indexOf(match) !== s.lastIndexOf(match)) throw new Error('Điểm sửa không duy nhất: ' + label);
  return s.replace(match, replacement);
}
function patchRanking(raw) {
  let s = withLF(raw);
  if (s.includes('V19_56_EMPLOYEE_ORDERS')) return s;
  s = replaceOnce(s,
    "import EmployeeAvatar from './EmployeeAvatar';",
    "import EmployeeAvatar from './EmployeeAvatar';\nimport EmployeeOrdersDrawer from './EmployeeOrdersDrawer'; // V19_56_EMPLOYEE_ORDERS",
    'import EmployeeAvatar');
  s = replaceOnce(s,
    "  const [expanded, setExpanded] = useState(false);",
    "  const [expanded, setExpanded] = useState(false);\n  const [selectedEmployee, setSelectedEmployee] = useState(null);",
    'state expanded');
  s = replaceOnce(s,
    "  const [start, end] = rankingRange(period, today, customStart, customEnd);",
    "  const [start, end] = rankingRange(period, today, customStart, customEnd);\n  useEffect(() => { setSelectedEmployee(null); }, [start, end, team]);",
    'ranking range');
  s = replaceOnce(s,
    "      if (event.key === 'Escape') {\n        event.preventDefault();\n        setExpanded(false);",
    "      if (event.key === 'Escape') {\n        if (document.querySelector('.sd-employee-orders-backdrop')) return;\n        event.preventDefault();\n        setExpanded(false);",
    'Escape khi mở rộng');
  s = replaceOnce(s,
    "      if (event.key !== 'Tab' || !panelRef.current) return;",
    "      if (document.querySelector('.sd-employee-orders-backdrop')) return;\n      if (event.key !== 'Tab' || !panelRef.current) return;",
    'Focus trap khi mở rộng');
  s = replaceOnce(s,
    "  return <section\n    ref={panelRef}",
    "  const selectEmployee = (row) => setSelectedEmployee({ employeeId: row.employeeId, name: row.name, rankingOrders: row.orders });\n  return <><section\n    ref={panelRef}",
    'return ranking section');
  const rowProps = `className="sd-clickable-employee" role="button" tabIndex={0} aria-label={\`Xem đơn hàng của \${row.name}\`} onClick={() => selectEmployee(row)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); selectEmployee(row); } }}`;
  s = replaceOnce(s, '<tr key={row.employeeId}>', `<tr key={row.employeeId} ${rowProps}>`, 'hàng desktop');
  s = replaceOnce(s,
    '<article className="sd-mobile-rank-card" key={row.employeeId}>',
    `<article className="sd-mobile-rank-card sd-clickable-employee" key={row.employeeId} role="button" tabIndex={0} aria-label={\`Xem đơn hàng của \${row.name}\`} onClick={() => selectEmployee(row)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); selectEmployee(row); } }}>`,
    'thẻ mobile');
  s = replaceOnce(s,
    '<div className="sd-ranking-chart-row" key={row.employeeId}>',
    `<div className="sd-ranking-chart-row sd-clickable-employee" key={row.employeeId} role="button" tabIndex={0} aria-label={\`Xem đơn hàng của \${row.name}\`} onClick={() => selectEmployee(row)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); selectEmployee(row); } }}>`,
    'hàng biểu đồ');
  if (!/  <\/section>;\s*}\s*$/.test(s)) throw new Error('Không tìm thấy đoạn kết SalesRanking.jsx');
  s = s.replace(/  <\/section>;\s*}\s*$/, `  </section>\n  {selectedEmployee && <EmployeeOrdersDrawer employee={selectedEmployee} start={start} end={end} team={team} warehouseOptions={warehouseOptions} onClose={() => setSelectedEmployee(null)} />}\n  </>;\n}\n`);
  return s;
}
function patchRoutes(raw) {
  let s = withLF(raw);
  if (s.includes('V19_56_EMPLOYEE_ORDERS')) return s;
  s = replaceOnce(s,
    "const { registerDayOrderDetailsRoute } = require('./dayOrderDetails');",
    "const { registerDayOrderDetailsRoute } = require('./dayOrderDetails');\nconst { registerEmployeeOrderRangeRoute } = require('./employeeOrderRange'); // V19_56_EMPLOYEE_ORDERS",
    'import route detail');
  s = replaceOnce(s,
    'registerDayOrderDetailsRoute(router, salesReadAccess);',
    'registerDayOrderDetailsRoute(router, salesReadAccess);\nregisterEmployeeOrderRangeRoute(router, salesReadAccess);',
    'đăng ký route bán hàng');
  return s;
}

if (!fs.existsSync(path.join(root, 'package.json'))) fail('Phải chạy lệnh tại thư mục birthday-search, cùng cấp package.json.');
for (const rel of [jsxPath, routePath, 'server/services/dayOrderDetails.js']) {
  if (!fs.existsSync(path.join(root, rel))) fail(`Thiếu file gốc ${rel}; chưa thay đổi gì.`);
}
for (const rel of extraPaths) if (!fs.existsSync(path.join(payloadRoot, rel))) fail(`Gói ZIP thiếu ${rel}.`);

if (process.argv.includes('--check')) {
  const jsx = read(jsxPath), route = read(routePath);
  const checks = [
    ['Cấu trúc click nhân viên', jsx.includes('V19_56_EMPLOYEE_ORDERS') && jsx.includes('selectEmployee(row)')],
    ['Click bảng desktop', jsx.includes('className="sd-clickable-employee"')],
    ['Click mobile', jsx.includes('sd-mobile-rank-card sd-clickable-employee')],
    ['Click biểu đồ', jsx.includes('sd-ranking-chart-row sd-clickable-employee')],
    ['Drawer đúng ID và ngày', jsx.includes('EmployeeOrdersDrawer employee={selectedEmployee} start={start} end={end}')],
    ['Route API đã đăng ký', route.includes('registerEmployeeOrderRangeRoute(router, salesReadAccess);')],
    ['Backend lọc ID nhân viên', fs.existsSync(path.join(root, extraPaths[0]))],
    ['Frontend kiểm tra ID trả về', fs.existsSync(path.join(root, extraPaths[3]))],
  ];
  for (const [s, pass] of checks) console.log(`${pass ? 'PASS' : 'FAIL'}: ${s}`);
  if (!checks.every(([, pass]) => pass)) process.exit(1);
  console.log('ĐÃ CÀI ĐỦ V19.56');
  process.exit(0);
}
const oldRank = read(jsxPath), oldRoutes = read(routePath);
if (oldRank.includes('V19_56_EMPLOYEE_ORDERS') && oldRoutes.includes('V19_56_EMPLOYEE_ORDERS')) {
  console.log('V19.56 đã được cài từ trước. Dùng --check để kiểm tra.'); process.exit(0);
}
if (oldRank.includes('V19_56_EMPLOYEE_ORDERS') || oldRoutes.includes('V19_56_EMPLOYEE_ORDERS')) fail('Dự án có bản cài V19.56 dở dang. Không ghi đè; kiểm tra lại file trước.');
let newRank, newRoutes;
try { newRank = patchRanking(oldRank); newRoutes = patchRoutes(oldRoutes); }
catch (error) { fail(error.message + '. Chưa thay đổi file nào.'); }
const changes = new Map([[jsxPath,newRank],[routePath,newRoutes]]);
for (const rel of extraPaths) {
  const text = fs.readFileSync(path.join(payloadRoot, rel),'utf8');
  const dest = path.join(root, rel);
  if (fs.existsSync(dest)) {
    if (fs.readFileSync(dest,'utf8') !== text) fail(`File ${rel} đã tồn tại với nội dung khác; chưa thay đổi gì.`);
  } else changes.set(rel,text);
}
const now = new Date().toISOString().replace(/[.:]/g,'-');
const backupDir = path.join(root,'.pixelalbum-backups',`v19-56-${now}`);
const manifest = {version:'V19.56',createdAt:new Date().toISOString(),files:[]};
try {
  for (const [rel, after] of changes) {
    const exists = fs.existsSync(path.join(root,rel));
    const before = exists ? read(rel) : null;
    manifest.files.push({path:rel,existed:exists,shaBefore:before==null?null:hash(before),shaAfter:hash(after)});
    if (exists) {
      const backupPath = path.join(backupDir,rel);
      fs.mkdirSync(path.dirname(backupPath),{recursive:true});
      fs.writeFileSync(backupPath,before,'utf8');
    }
  }
  fs.mkdirSync(backupDir,{recursive:true});
  fs.writeFileSync(path.join(backupDir,'manifest.json'),JSON.stringify(manifest,null,2),'utf8');
  const completed = [];
  try {
    for (const [rel,after] of changes) { write(rel,after); completed.push(rel); }
  } catch (error) {
    for (const rel of completed.reverse()) {
      const entry = manifest.files.find(f => f.path === rel);
      if (entry.existed) fs.copyFileSync(path.join(backupDir,rel),path.join(root,rel));
      else fs.unlinkSync(path.join(root,rel));
    }
    throw error;
  }
} catch (error) { fail('Không cài được: '+error.message); }
for (const entry of manifest.files) console.log('PASS:',entry.path);
console.log('ĐÃ CÀI ĐỦ V19.56');
console.log('Sao lưu:',path.relative(root,backupDir));
console.log('Kiểm tra tiếp: node .\\scripts\\install-v19-56.mjs --check');
