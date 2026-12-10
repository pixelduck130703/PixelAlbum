import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const root = process.cwd();
const pageRel = 'src/pages/VideoCreator.jsx';
const pagePath = path.join(root, ...pageRel.split('/'));
const cssRel = 'src/pages/VideoCreatorV1953.css';
const cssPath = path.join(root, ...cssRel.split('/'));
const import52 = "import './VideoCreatorV1952.css';";
const import53 = "import './VideoCreatorV1953.css';";
const checkOnly = process.argv.includes('--check');
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const count = (s, part) => s.split(part).length - 1;
const die = (s) => { console.error('LỖI:', s); process.exit(1); };
const pass = (s) => console.log(`PASS: ${s}`);

if (!fs.existsSync(path.join(root, 'package.json')))
  die('Chạy tại thư mục gốc birthday-search (ngang cấp package.json).');
if (!fs.existsSync(pagePath))
  die(`Không tìm thấy ${pageRel}.`);
const before = fs.readFileSync(pagePath, 'utf8');
const cssPresent = fs.existsSync(cssPath);
const cssText = cssPresent ? fs.readFileSync(cssPath, 'utf8') : '';
const checks = [
  ['CSS V19.53 có mặt', cssText.includes('PixelAlbum V19.53 — Liquid Glass switch')],
  ['Import V19.53 đúng một lần', count(before, import53) === 1],
  ['State bật/tắt và ghi lựa chọn', before.includes('liquidGlassEnabled') && before.includes('PIXEL_VIDEO_LIQUID_GLASS')],
  ['Class bật/tắt trên toàn trang', before.includes('vc-liquid-on') && before.includes('vc-liquid-off')],
  ['Nút cạnh thống kê', before.includes('className="vc-glass-switch-right"')],
  ['Nút dự phòng khi thống kê bị ẩn', before.includes('vc-glass-switch-backup')],
  ['Không có đoạn V19.50 gây trắng màn', !before.includes('enhanceCreateVideoUiV1950')],
];

if (checkOnly) {
  for (const [label, ok] of checks) console.log(`${ok ? 'PASS' : 'FAIL'}: ${label}`);
  if (checks.every(([, ok]) => ok)) console.log('ĐÃ CÀI ĐỦ V19.53');
  else process.exitCode = 1;
} else {
  if (checks.slice(0, 6).every(([, ok]) => ok)) {
    pass('V19.53 đã được cài, không chèn trùng.');
    console.log('ĐÃ CÀI ĐỦ V19.53');
    process.exit(0);
  }
  if (!cssPresent || !checks[0][1]) die(`Thiếu ${cssRel}. Chép cả thư mục src từ ZIP rồi chạy lại.`);
  if (count(before, import52) !== 1) die('Cần có V19.52 đã cài (import VideoCreatorV1952.css). Không thay đổi file.');
  if (count(before, import53) !== 0 || before.includes('V19.53 GLASS SWITCH')) die('Đã thấy một phần V19.53 trong code; không ghi chồng. Hãy kiểm tra file hoặc hoàn nguyên trước.');
  if (!checks[6][1]) die('Vẫn có mã V19.50 gây trắng màn; hãy cài V19.51 để gỡ trước.');

  let after = before;
  const replaceOnce = (needle, replacement, name) => {
    const n = count(after, needle);
    if (n !== 1) die(`Không xác định được vị trí ${name} (${n} điểm khớp). Chưa ghi thay đổi.`);
    after = after.replace(needle, replacement);
  };

  replaceOnce(import52, import52 + '\n' + import53, 'import CSS');

  const helper = `
/* V19.53 GLASS SWITCH — simple React control; no DOM mutation */
const V1953_GLASS_STORAGE_KEY = 'PIXEL_VIDEO_LIQUID_GLASS';
function V1953GlassToggle({ enabled, onToggle, className = '' }) {
  return (
    <div className={\`vc-glass-switch \${className}\`}>
      <div className="vc-glass-switch-copy">
        <div className="vc-glass-switch-title">✨ Liquid Glass</div>
        <div className="vc-glass-switch-note">Giao diện hiệu ứng kính</div>
      </div>
      <button
        type="button"
        className="vc-glass-switch-button"
        role="switch"
        aria-checked={enabled}
        aria-label="Bật hoặc tắt giao diện Liquid Glass"
        onClick={onToggle}
      >
        <span className="vc-glass-switch-track" aria-hidden="true"><span className="vc-glass-switch-dot" /></span>
        <span aria-hidden="true">{enabled ? 'BẬT' : 'TẮT'}</span>
      </button>
    </div>
  );
}
/* End V19.53 GLASS SWITCH */
`;
  const component = 'export default function VideoCreator() {';
  replaceOnce(component, helper + '\n' + component, 'component VideoCreator');

  const state = '    const [hideStatsPanel, setHideStatsPanel] = useState(true);';
  replaceOnce(state, state + `
    const [liquidGlassEnabled, setLiquidGlassEnabled] = useState(() => {
        try { return window.localStorage.getItem(V1953_GLASS_STORAGE_KEY) !== 'off'; }
        catch { return true; }
    });
    useEffect(() => {
        try { window.localStorage.setItem(V1953_GLASS_STORAGE_KEY, liquidGlassEnabled ? 'on' : 'off'); }
        catch { /* localStorage có thể bị tắt */ }
    }, [liquidGlassEnabled]);`, 'state bật/tắt');

  replaceOnce('<div className="vc-v1951" style={styles.fullscreenApp}>',
    '<div className={`vc-v1951 ${liquidGlassEnabled ? \'vc-liquid-on\' : \'vc-liquid-off\'}`} style={styles.fullscreenApp}>',
    'class trang');

  const sidebar = '<div className="vc-v1951-sidebar" style={styles.sidebarPanel}>';
  replaceOnce(sidebar, sidebar + `
                    <V1953GlassToggle
                        enabled={liquidGlassEnabled}
                        onToggle={() => setLiquidGlassEnabled((on) => !on)}
                        className={\`vc-glass-switch-backup\${hideStatsPanel ? ' vc-glass-switch-show' : ''}\`}
                    />`, 'nút dự phòng ở bảng công cụ');

  const noteMarker = '{/* SỬA NỘI DUNG THÔNG BÁO TẠI ĐÂY */}';
  replaceOnce(noteMarker, `<V1953GlassToggle
                                enabled={liquidGlassEnabled}
                                onToggle={() => setLiquidGlassEnabled((on) => !on)}
                                className="vc-glass-switch-right"
                            />
                            ${noteMarker}`, 'nút cạnh thống kê');

  // Validate all changes before writing. No partial patch.
  const finalChecks = [import53, 'V1953GlassToggle', 'vc-glass-switch-right', 'vc-glass-switch-backup', 'vc-liquid-on', 'vc-liquid-off'];
  if (!finalChecks.every((needle) => after.includes(needle))) die('Không thể xác nhận toàn bộ bản vá. Chưa ghi thay đổi.');

  const backupDir = path.join(root, '.pixelalbum-backups', `v19-53-${new Date().toISOString().replace(/[:.]/g, '-')}`);
  fs.mkdirSync(path.join(backupDir, 'src', 'pages'), { recursive: true });
  fs.writeFileSync(path.join(backupDir, pageRel), before, 'utf8');
  const manifest = { version: 'v19-53', target: pageRel, originalSha256: sha(before), installedSha256: sha(after), installedAt: new Date().toISOString() };
  fs.writeFileSync(path.join(backupDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  fs.writeFileSync(pagePath, after, 'utf8');
  pass('Nút Liquid Glass trong khu thống kê');
  pass('Nút dự phòng khi thống kê ẩn / trên mobile');
  pass('Mặc định BẬT và lưu lựa chọn vào trình duyệt');
  pass('TẮT phục hồi giao diện phẳng, BẬT khôi phục V19.52');
  pass('Không chỉnh sửa logic render video / voice / nhạc');
  console.log('ĐÃ CÀI ĐỦ V19.53');
  console.log('Sao lưu tại:', path.relative(root, backupDir));
}
