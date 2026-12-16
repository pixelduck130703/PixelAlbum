import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = process.cwd();
const JSX = path.join(ROOT, 'src/features/sales/SalesDashboard.jsx');
const CSS = path.join(ROOT, 'src/features/sales/V19_59_FloatingTop_CustomRate.css');
const BACKUP_DIR = path.join(ROOT, '.pixelalbum-backups/v19-59');
const MANIFEST = path.join(BACKUP_DIR, 'manifest.json');
const CHECK = process.argv.includes('--check');
const fail = (message) => { console.error(`LỖI: ${message}`); process.exit(1); };
const hash = (value) => crypto.createHash('sha256').update(value).digest('hex');

if (!fs.existsSync(path.join(ROOT, 'package.json'))) fail('Hãy chạy tại thư mục gốc birthday-search (nơi có package.json).');
if (!fs.existsSync(JSX)) fail('Không tìm thấy src/features/sales/SalesDashboard.jsx.');
const cssSource = path.join(path.dirname(fileURLToPath(import.meta.url)), '../src/features/sales/V19_59_FloatingTop_CustomRate.css');
if (!fs.existsSync(cssSource)) fail('Thiếu file CSS V19.59 trong ZIP. Hãy chép đủ thư mục src và scripts.');

const original = fs.readFileSync(JSX, 'utf8');
const usesCRLF = original.includes('\r\n');
let source = original.replace(/\r\n/g, '\n');
const alreadyInstalled = source.includes("RATE_CUSTOM_KEY = 'pixelalbum-sales-dashboard-custom-rate'") && source.includes('sd-scroll-top-v1959');
if (CHECK) {
  const checks = [
    ['Có lựa chọn tỷ giá tự nhập', source.includes('value="custom">Tự nhập</option>')],
    ['Có ô nhập tỷ giá tùy chỉnh', source.includes('sd-custom-rate-input')],
    ['Có nút nổi cuộn lên đầu trang', source.includes('sd-scroll-top-v1959')],
    ['Có CSS V19.59 được import', source.includes("./V19_59_FloatingTop_CustomRate.css")],
  ];
  for (const [label, ok] of checks) console.log(`${ok ? 'PASS' : 'FAIL'}: ${label}`);
  if (checks.some(([,ok]) => !ok)) process.exit(1);
  console.log('ĐÃ KIỂM TRA V19.59');
  process.exit(0);
}
if (alreadyInstalled) { console.log('V19.59 đã được cài trước đó; không thay đổi thêm.'); process.exit(0); }

function replaceOnce(needle, replacement, label) {
  const count = source.split(needle).length - 1;
  if (count !== 1) fail(`Không tìm thấy duy nhất vị trí ${label} (tìm thấy ${count}). Chưa ghi thay đổi nào.`);
  source = source.replace(needle, replacement);
}

replaceOnce(
  "const RATE_MODE_KEY = 'pixelalbum-sales-dashboard-rate-mode';\nfunction storedRateMode() {\n  try {\n    const stored = localStorage.getItem(RATE_MODE_KEY);\n    return ['750', 'online', '780'].includes(stored) ? stored : DEFAULT_RATE_MODE;\n  } catch { return DEFAULT_RATE_MODE; }\n}",
  "const RATE_MODE_KEY = 'pixelalbum-sales-dashboard-rate-mode';\nconst RATE_CUSTOM_KEY = 'pixelalbum-sales-dashboard-custom-rate';\nfunction storedRateMode() {\n  try {\n    const stored = localStorage.getItem(RATE_MODE_KEY);\n    return ['750', 'online', '780', 'custom'].includes(stored) ? stored : DEFAULT_RATE_MODE;\n  } catch { return DEFAULT_RATE_MODE; }\n}\nfunction storedCustomRate() {\n  try {\n    const value = Number(String(localStorage.getItem(RATE_CUSTOM_KEY) || '750').replace(',', '.'));\n    return Number.isFinite(value) && value > 0 && value <= 1000000 ? String(value) : '750';\n  } catch { return '750'; }\n}",
  'khai báo chế độ tỷ giá');

replaceOnce(
  "  const [selectedRateMode, setSelectedRateMode] = useState(storedRateMode);\n  const [temporaryRevenue, setTemporaryRevenue]",
  "  const [selectedRateMode, setSelectedRateMode] = useState(storedRateMode);\n  const [customRateInput, setCustomRateInput] = useState(storedCustomRate);\n  const [temporaryRevenue, setTemporaryRevenue",
  'state tỷ giá tùy chỉnh');

replaceOnce(
  "  const rate = selectedRateMode === '780' ? 780 : selectedRateMode === 'online' && hasLiveRate ? liveRate : 750;\n  const onlineRateOffline = selectedRateMode === 'online' && !hasLiveRate;",
  "  const parsedCustomRate = Number(String(customRateInput).trim().replace(',', '.'));\n  const hasCustomRate = Number.isFinite(parsedCustomRate) && parsedCustomRate > 0 && parsedCustomRate <= 1000000;\n  const rate = selectedRateMode === '780' ? 780 : selectedRateMode === 'online' && hasLiveRate ? liveRate : selectedRateMode === 'custom' && hasCustomRate ? parsedCustomRate : 750;\n  const onlineRateOffline = selectedRateMode === 'online' && !hasLiveRate;",
  'công thức tỷ giá');

replaceOnce(
  "  useEffect(() => {\n    try { localStorage.setItem(RATE_MODE_KEY, selectedRateMode); } catch { /* private browsing */ }\n  }, [selectedRateMode]);",
  "  useEffect(() => {\n    try { localStorage.setItem(RATE_MODE_KEY, selectedRateMode); } catch { /* private browsing */ }\n  }, [selectedRateMode]);\n\n  useEffect(() => {\n    try {\n      if (hasCustomRate) localStorage.setItem(RATE_CUSTOM_KEY, String(parsedCustomRate));\n    } catch { /* private browsing */ }\n  }, [customRateInput, hasCustomRate, parsedCustomRate]);",
  'lưu tỷ giá tùy chỉnh');

const oldRateField = `<label className="sd-field sd-rate-group"><span>TỈ GIÁ (VND/THB)</span><select aria-label="Chọn tỉ giá quy đổi" value={selectedRateMode} onChange={(event) => setSelectedRateMode(event.target.value)}><option value="750">750</option><option value="online">Trực tuyến</option><option value="780">780</option></select>{onlineRateOffline && <small className="sd-fx-inline-status" role="status">{exchange?.unavailable ? 'Mất kết nối tỉ giá · đang tạm tính 750' : 'Đang tải tỉ giá · tạm tính 750'}</small>}{selectedRateMode === 'online' && hasLiveRate && exchange?.stale && <small className="sd-fx-inline-status" role="status">Đang dùng tỉ giá cũ đã lưu</small>}</label>`;
const newRateField = `<label className="sd-field sd-rate-group"><span>TỈ GIÁ (VND/THB)</span><select aria-label="Chọn tỉ giá quy đổi" value={selectedRateMode} onChange={(event) => setSelectedRateMode(event.target.value)}><option value="750">750</option><option value="780">780</option><option value="online">Trực tuyến</option><option value="custom">Tự nhập</option></select>{selectedRateMode === 'custom' && <input className="sd-custom-rate-input" type="number" inputMode="decimal" min="1" max="1000000" step="0.01" aria-label="Nhập tỷ giá VND cho một THB" placeholder="Nhập VND/THB" value={customRateInput} onChange={(event) => setCustomRateInput(event.target.value)} />}{selectedRateMode === 'custom' && !hasCustomRate && <small className="sd-fx-inline-status" role="status">Nhập tỷ giá lớn hơn 0; tạm tính 750.</small>}{onlineRateOffline && <small className="sd-fx-inline-status" role="status">{exchange?.unavailable ? 'Mất kết nối tỉ giá · đang tạm tính 750' : 'Đang tải tỉ giá · tạm tính 750'}</small>}{selectedRateMode === 'online' && hasLiveRate && exchange?.stale && <small className="sd-fx-inline-status" role="status">Đang dùng tỉ giá cũ đã lưu</small>}</label>`;
replaceOnce(oldRateField, newRateField, 'ô chọn tỷ giá');

replaceOnce(
  "    <DayOrdersDrawer date={selectedDay} onClose={closeDayOrders} employeeId={employee} employeeName={detailEmployee?.name || ''}\n      team={team} today={today} warehouseOptions={warehouseOptions} daySummary={detailRow}/>\n  </main>;",
  "    <DayOrdersDrawer date={selectedDay} onClose={closeDayOrders} employeeId={employee} employeeName={detailEmployee?.name || ''}\n      team={team} today={today} warehouseOptions={warehouseOptions} daySummary={detailRow}/>\n    <button type=\"button\" className=\"sd-scroll-top-v1959\" aria-label=\"Cuộn lên đầu trang\" title=\"Lên đầu trang\" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>\n      <svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"m6 14 6-6 6 6M12 8v12\"/></svg>\n    </button>\n  </main>;",
  'nút nổi cuộn lên đầu trang');

replaceOnce(
  "import './V19_58_Chart_Weekly_Fix.css';",
  "import './V19_58_Chart_Weekly_Fix.css';\nimport './V19_59_FloatingTop_CustomRate.css';",
  'import CSS V19.59');

if (!fs.existsSync(BACKUP_DIR)) fs.mkdirSync(BACKUP_DIR, { recursive: true });
if (fs.existsSync(MANIFEST)) fail('Đã có manifest V19.59 nhưng code chưa được nhận diện đầy đủ. Hãy kiểm tra hoặc hoàn nguyên trước khi cài lại.');
fs.writeFileSync(path.join(BACKUP_DIR, 'SalesDashboard.jsx.original'), original, 'utf8');
const cssText = fs.readFileSync(cssSource, 'utf8');
fs.writeFileSync(CSS, cssText, 'utf8');
const installedSource = usesCRLF ? source.replace(/\n/g, '\r\n') : source;
fs.writeFileSync(JSX, installedSource, 'utf8');
fs.writeFileSync(MANIFEST, JSON.stringify({ version: '19.59', file: 'src/features/sales/SalesDashboard.jsx', originalHash: hash(original), installedHash: hash(installedSource), cssFile: 'src/features/sales/V19_59_FloatingTop_CustomRate.css', cssHash: hash(cssText) }, null, 2));
console.log('PASS: Thêm lựa chọn Tự nhập tỷ giá');
console.log('PASS: Tỷ giá tự nhập áp dụng cho các số VND, KPI, bảng và xếp hạng');
console.log('PASS: Lưu lựa chọn và tỷ giá tùy chỉnh trên trình duyệt');
console.log('PASS: Thêm nút nổi cuộn lên đầu trang');
console.log('PASS: Thêm CSS Liquid Glass, desktop và mobile');
console.log('PASS: Sao lưu source gốc trước khi sửa');
console.log('ĐÃ CÀI ĐỦ V19.59');
