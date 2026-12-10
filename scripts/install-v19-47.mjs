/**
 * PixelAlbum V19.47 — Fix text size in AnimatedNumber summary + include original image in divide.
 * Run from project root: node ./scripts/install-v19-47.mjs
 * --check: validate installation without writing.
 * The installer stages all edits, verifies all anchors, and only then writes source.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const root = process.cwd();
const check = process.argv.includes('--check');
const name = 'V19.47';
const cssMarker = '/* PIXEL V19.47: khôi phục cỡ số lớn cho AnimatedNumber trong khối mục tiêu */';
const relVideo = 'src/pages/VideoCreator.jsx';
const relCss = 'src/features/sales/SalesDashboard.css';
const manifestRel = '.pixelalbum-backups/v19-47-current.json';
const fail = (message) => { console.error('LỖI ' + name + ': ' + message); process.exit(1); };
const full = (rel) => path.join(root, ...rel.split('/'));
if (!fs.existsSync(full('package.json'))) fail('Hãy mở terminal ở thư mục gốc birthday-search, cạnh package.json.');
for (const f of [relVideo, relCss]) if (!fs.existsSync(full(f))) fail('Thiếu file ' + f);

const original = new Map([[relVideo, fs.readFileSync(full(relVideo), 'utf8')], [relCss, fs.readFileSync(full(relCss), 'utf8')]]);
const stage = new Map(original);
const sha = (s) => createHash('sha256').update(s, 'utf8').digest('hex');
const steps = [];

function insertOnce(rel, anchor, addition, description) {
  let content = stage.get(rel);
  if (content.includes(addition)) { steps.push(['OK', description + ' (đã có)']); return; }
  const n = content.split(anchor).length - 1;
  if (n !== 1) throw new Error(description + ': không tìm thấy vị trí chèn duy nhất (' + n + '). File: ' + rel);
  content = content.replace(anchor, addition + anchor);
  stage.set(rel, content);
  steps.push(['OK', description]);
}
function replaceOnce(rel, from, to, description) {
  let content = stage.get(rel);
  if (content.includes(to)) { steps.push(['OK', description + ' (đã có)']); return; }
  const n = content.split(from).length - 1;
  if (n !== 1) throw new Error(description + ': không tìm thấy vùng mã chính xác (' + n + '). File: ' + rel);
  stage.set(rel, content.replace(from, to));
  steps.push(['OK', description]);
}

try {
  // 1. Divide state and helpers. Preserve the old behavior when unchecked.
  insertOnce(relVideo,
    '    const [isSplittingImage, setIsSplittingImage] = useState(false);',
    '    const [includeOriginalInDivide, setIncludeOriginalInDivide] = useState(false);\n',
    'Ô chọn kèm ảnh gốc');

  insertOnce(relVideo,
    '    const pendingSourceNameRef = useRef(\'\');',
    '    const pendingMediaNamesRef = useRef([]);\n',
    'Ghi nhớ tên ảnh khi thay thế tư liệu');

  insertOnce(relVideo,
    '    const processDivideImageFile = (file) => {',
    `    // V19.47: tick => ảnh gốc + các mảnh, không tick => chỉ các mảnh như trước.\n    const prepareDividedMedia = (pieces) => {\n        const baseName = (divideSourceName || 'image').replace(/\\.[^/.]+$/, '');\n        if (!includeOriginalInDivide || !divideSourceImage) {\n            return { files: pieces, names: pieces.map(() => divideSourceName) };\n        }\n        return {\n            files: [divideSourceImage, ...pieces],\n            names: [divideSourceName || 'image_original.png', ...pieces.map((_, idx) => baseName + '_piece_' + (idx + 1) + '.jpg')],\n        };\n    };\n\n`,
    'Ghép ảnh gốc vào danh sách sau cắt');

  // Avoid revoking an original-image URL while it is also present in the media tray.
  replaceOnce(relVideo,
    `    const handleClearDivideImage = () => {\n        if (divideSourceImage?.startsWith('blob:')) {`,
    `    const handleClearDivideImage = () => {\n        if (divideSourceImage?.startsWith('blob:') && !mediaFiles.includes(divideSourceImage)) {`,
    'Giữ URL ảnh gốc nếu còn trong tư liệu');

  replaceOnce(relVideo,
    `            const pieces = await executeDivideImage();\n            setDividedPieces(pieces);\n            if (mediaFiles.length > 0) {\n                pendingPiecesRef.current = pieces;`,
    `            const pieces = await executeDivideImage();\n            const { files, names } = prepareDividedMedia(pieces);\n            setDividedPieces(pieces);\n            if (mediaFiles.length > 0) {\n                pendingPiecesRef.current = files;\n                pendingMediaNamesRef.current = names;`,
    'Thêm ảnh gốc khi cắt và xử lý popup xác nhận');

  replaceOnce(relVideo,
    `                setMediaFiles(pieces);\n                setMediaFileNames(pieces.map(() => divideSourceName));\n                setIsDivideModalOpen(false);`,
    `                setMediaFiles(files);\n                setMediaFileNames(names);\n                setIsDivideModalOpen(false);`,
    'Chép ảnh đã chọn vào Tư liệu');

  replaceOnce(relVideo,
    `        setMediaFiles(pendingPiecesRef.current);\n        setMediaFileNames(pendingPiecesRef.current.map(() => pendingSourceNameRef.current));`,
    `        setMediaFiles(pendingPiecesRef.current);\n        setMediaFileNames(pendingMediaNamesRef.current);`,
    'Giữ đúng tên ảnh gốc/mảnh khi xác nhận thay thế');

  replaceOnce(relVideo,
    `        pendingSourceNameRef.current = '';\n        pendingPiecesRef.current = [];\n        setShowMediaExistPopup(false);`,
    `        pendingSourceNameRef.current = '';\n        pendingPiecesRef.current = [];\n        pendingMediaNamesRef.current = [];\n        setShowMediaExistPopup(false);`,
    'Dọn thông tin sau khi thay thế');

  replaceOnce(relVideo,
    `            let pieces = dividedPieces;\n            if (!pieces || pieces.length === 0) {\n                pieces = await executeDivideImage();\n                setDividedPieces(pieces);\n            }`,
    `            // Cắt lại theo kích thước lưới HIỆN TẠI, tránh ZIP chứa mảnh của lưới cũ.\n            const pieces = await executeDivideImage();\n            setDividedPieces(pieces);`,
    'ZIP luôn đúng kích thước lưới hiện tại');

  insertOnce(relVideo,
    `            pieces.forEach((dataUrl, idx) => {`,
    `            if (includeOriginalInDivide && divideSourceImage) {\n                const originalResponse = await fetch(divideSourceImage);\n                if (!originalResponse.ok) throw new Error('Không đọc được ảnh gốc để lưu ZIP.');\n                const originalBlob = await originalResponse.blob();\n                const originalExtension = (divideSourceName || '').match(/\\.[^./\\\\]+$/)?.[0] || '.png';\n                zip.file(baseFileName + '_original' + originalExtension, originalBlob);\n            }\n`,
    'Kèm file ảnh gốc nguyên chất lượng trong ZIP');

  // When preview/export is started before clicking "Cắt", include the original too.
  replaceOnce(relVideo,
    `                setDividedPieces(pieces);\n                setMediaType('images');\n                setActiveTab('images');\n                setMediaFiles(pieces);\n                setMediaFileNames(pieces.map(() => divideSourceName));\n                currentMedia = pieces;`,
    `                const { files, names } = prepareDividedMedia(pieces);\n                setDividedPieces(pieces);\n                setMediaType('images');\n                setActiveTab('images');\n                setMediaFiles(files);\n                setMediaFileNames(names);\n                currentMedia = files;`,
    'Áp dụng ô tick khi Preview/Xuất video tự cắt ảnh');

  // Cleanup: preserve the image selected in Divide even if someone clears their media tray.
  replaceOnce(relVideo,
    `    const handleClearAllMedia = (e) => {\n        e?.stopPropagation();\n        if (!mediaFiles.length) return;\n        stopAllActivities();\n        mediaFiles.forEach((url) => {\n            try {\n                if (url?.startsWith('blob:')) URL.revokeObjectURL(url);`,
    `    const handleClearAllMedia = (e) => {\n        e?.stopPropagation();\n        if (!mediaFiles.length) return;\n        stopAllActivities();\n        mediaFiles.forEach((url) => {\n            try {\n                if (url?.startsWith('blob:') && url !== divideSourceImage) URL.revokeObjectURL(url);`,
    'Xóa tư liệu không làm hỏng ảnh đang mở ở popup cắt');

  replaceOnce(relVideo,
    `        pendingPiecesRef.current = [];\n        pendingSourceNameRef.current = '';\n        setThaiScript('');`,
    `        pendingPiecesRef.current = [];\n        pendingMediaNamesRef.current = [];\n        pendingSourceNameRef.current = '';\n        setThaiScript('');`,
    'Reset bộ nhớ tạm khi tạo video mới');

  replaceOnce(relVideo,
    `        setDivideRows(2);\n        setDivideCols(2);\n        setMediaType('images');`,
    `        setDivideRows(2);\n        setDivideCols(2);\n        setIncludeOriginalInDivide(false);\n        setMediaType('images');`,
    'Mặc định bỏ tick sau khi reset video');

  replaceOnce(relVideo,
    `                                            Tổng cộng: <b>{divideRows * divideCols} mảnh</b>`,
    `                                            Tổng cộng: <b>{includeOriginalInDivide ? (divideRows * divideCols + 1) + ' ảnh' : (divideRows * divideCols) + ' mảnh'}</b>`,
    'Hiện tổng 4 mảnh / 5 ảnh tùy ô tick');

  insertOnce(relVideo,
    `                                <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>`,
    `                                <label style={{ display: 'flex', alignItems: 'center', gap: 11, border: '1px solid #dbe8f3', borderRadius: 12, padding: '12px 14px', background: includeOriginalInDivide ? '#ecf8ff' : '#f8fafc', cursor: 'pointer' }}>\n                                    <input\n                                        type="checkbox"\n                                        checked={includeOriginalInDivide}\n                                        onChange={(event) => setIncludeOriginalInDivide(event.target.checked)}\n                                        style={{ width: 19, height: 19, flex: '0 0 19px', accentColor: '#0284c7', cursor: 'pointer' }}\n                                    />\n                                    <span style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>\n                                        <strong style={{ fontSize: 14, color: '#1e3a5f' }}>Kèm cả ảnh gốc chưa cắt</strong>\n                                        <small style={{ fontSize: 12, color: '#64748b' }}>\n                                            {includeOriginalInDivide ? 'Thêm 1 ảnh gốc + các mảnh cắt vào Tư liệu và ZIP.' : 'Bỏ tick: chỉ lấy các mảnh cắt như hiện tại.'}\n                                        </small>\n                                    </span>\n                                </label>\n`,
    'Hiển thị ô tick trong popup chia nhỏ hình ảnh');

  replaceOnce(relVideo,
    `                            Hiện tại Mục 01 Tư liệu đang có <b>{mediaFiles.length} tệp</b>. Bạn có muốn thay thế toàn bộ bằng các mảnh ảnh vừa cắt này không?`,
    `                            Hiện tại Mục 01 Tư liệu đang có <b>{mediaFiles.length} tệp</b>. Bạn có muốn thay thế toàn bộ bằng <b>{pendingPiecesRef.current.length} ảnh</b> vừa tạo không?`,
    'Popup thay thế cho biết đúng tổng số ảnh mới');

  replaceOnce(relVideo,
    `                                    pendingPiecesRef.current = [];\n                                    setShowMediaExistPopup(false);`,
    `                                    pendingPiecesRef.current = [];\n                                    pendingMediaNamesRef.current = [];\n                                    setShowMediaExistPopup(false);`,
    'Xóa bộ nhớ tạm khi hủy thay thế');

  // 2. Fix root cause: AnimatedNumber renders nested spans; old summary CSS targets
  // all spans as small captions. Retain original strong typography (no new font sizes).
  if (!stage.get(relCss).includes(cssMarker)) {
    stage.set(relCss, stage.get(relCss) + `\n\n${cssMarker}\n/* Không thay cỡ gốc của strong; chỉ ngăn span của hiệu ứng bị ép thành chữ chú thích. */\n.sd-root .sd-completion strong .sd-animated-number,\n.sd-root .sd-completion strong .sd-animated-number > span,\n.sd-root .sd-converted strong .sd-animated-number,\n.sd-root .sd-converted strong .sd-animated-number > span {\n  font-size: inherit !important;\n  font-weight: inherit !important;\n  line-height: inherit !important;\n  letter-spacing: inherit !important;\n  color: inherit !important;\n}\n`);
  }
  steps.push(['OK', 'Khôi phục kích thước số Hoàn thành / Doanh số (780)']);
} catch (error) { fail(error.message + '\nKhông có file nào bị sửa.'); }

// Ensure installation represents all user requirements, including the PNG/JPG original.
const changedVideo = stage.get(relVideo), changedCss = stage.get(relCss);
const checks = [
  ['Ô tick có state', changedVideo.includes('[includeOriginalInDivide, setIncludeOriginalInDivide]')],
  ['Popup có checkbox', changedVideo.includes('checked={includeOriginalInDivide}')],
  ['Thêm vào tư liệu', changedVideo.includes('setMediaFiles(files);') && changedVideo.includes('setMediaFileNames(names);')],
  ['Tư liệu có sẵn', changedVideo.includes('pendingMediaNamesRef.current = names;')],
  ['ZIP có ảnh gốc', changedVideo.includes("zip.file(baseFileName + '_original' + originalExtension, originalBlob)")],
  ['Preview tự cắt', changedVideo.includes('currentMedia = files;')],
  ['Hiển thị 5 ảnh khi tick', changedVideo.includes("(divideRows * divideCols + 1) + ' ảnh'")],
  ['Khôi phục cỡ chữ lớn', changedCss.includes(cssMarker)],
];
for (const [description, okay] of checks) console.log((okay ? 'PASS' : 'FAIL') + ': ' + description);
if (checks.some(([, okay]) => !okay)) fail('Không đầy đủ thay đổi, chưa ghi file.');
if (check) {
  const hasChanges = [...stage].some(([rel, source]) => source !== original.get(rel));
  console.log(hasChanges ? 'ĐÃ KIỂM TRA TRƯỚC CÀI: chạy lại không có --check để cài.' : 'ĐÃ CÀI ĐỦ V19.47.');
  process.exit(0);
}
const changed = [...stage].filter(([rel, source]) => source !== original.get(rel));
if (!changed.length) { console.log('ĐÃ CÀI ĐỦ V19.47; không cần sửa tiếp.'); process.exit(0); }
const backupRel = '.pixelalbum-backups/v19-47-' + new Date().toISOString().replace(/[:.]/g, '-');
const manifest = { version: name, backupRel, files: [] };
for (const [rel, newSource] of changed) {
  const backupPath = full(backupRel + '/' + rel);
  fs.mkdirSync(path.dirname(backupPath), { recursive: true });
  fs.writeFileSync(backupPath, original.get(rel), 'utf8');
  manifest.files.push({ rel, expectedHash: sha(newSource) });
}
for (const [rel, newSource] of changed) fs.writeFileSync(full(rel), newSource, 'utf8');
fs.mkdirSync(path.dirname(full(manifestRel)), { recursive: true });
fs.writeFileSync(full(manifestRel), JSON.stringify(manifest, null, 2), 'utf8');
console.log('\nĐÃ CÀI V19.47 — ' + changed.length + ' file đã cập nhật.');
console.log('Sao lưu: ' + backupRel);
console.log('Kiểm tra: node .\\scripts\\install-v19-47.mjs --check');
console.log('Build: npm run build');
