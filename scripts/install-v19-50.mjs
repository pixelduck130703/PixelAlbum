import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const checkOnly = process.argv.includes('--check');
const targetRel = 'src/pages/VideoCreator.jsx';
const target = path.join(root, ...targetRel.split('/'));

function fail(msg){ console.error('LỖI:', msg); process.exit(1); }
function info(msg){ console.log(msg); }

if (!fs.existsSync(path.join(root, 'package.json'))) fail('Hãy chạy tại thư mục gốc birthday-search.');
if (!fs.existsSync(target)) fail(`Không tìm thấy ${targetRel}.`);

const original = fs.readFileSync(target, 'utf8');
if (checkOnly) {
  const checks = [
    ['Có helper V19.50', /V19\.50\s+CreateVideo helpers/.test(original)],
    ['Có effect áp dụng UI', /enhanceCreateVideoUiV1950/.test(original)],
    ['Có ẩn Grok AI', /Grok AI/.test(original) && /hideByTextV1950/.test(original)],
    ['Có ẩn ElevenLabs', /ElevenLabs/.test(original) && /hideByTextV1950/.test(original)],
    ['Có Liquid Glass CSS', /pixel-video-glass-v1950/.test(original)],
  ];
  checks.forEach(([label, pass]) => console.log(`${pass ? 'PASS' : 'WARN'}: ${label}`));
  if (checks.every(([,p])=>p)) console.log('ĐÃ CÀI ĐỦ V19.50');
  else console.log('CHƯA ĐỦ V19.50');
  process.exit(0);
}

if (/V19\.50\s+CreateVideo helpers/.test(original)) {
  console.log('V19.50 đã được cài sẵn.');
  process.exit(0);
}

const backupRoot = path.join(root, '.pixelalbum-backups', `v19-50-${new Date().toISOString().replace(/[:.]/g,'-')}`);
fs.mkdirSync(path.join(backupRoot, 'src/pages'), { recursive: true });
fs.writeFileSync(path.join(backupRoot, targetRel), original, 'utf8');

const helpers = `

/* V19.50 CreateVideo helpers */
const V1950_GLASS_STYLE = \`
body[data-pixel-video-glass="true"] {
  background:
    radial-gradient(circle at 15% 20%, rgba(122, 162, 255, 0.24), transparent 28%),
    radial-gradient(circle at 85% 18%, rgba(87, 204, 255, 0.18), transparent 25%),
    radial-gradient(circle at 70% 78%, rgba(136, 218, 184, 0.16), transparent 24%),
    linear-gradient(180deg, #edf4fb 0%, #ddebf7 100%);
}
body[data-pixel-video-glass="true"] main,
body[data-pixel-video-glass="true"] section,
body[data-pixel-video-glass="true"] article,
body[data-pixel-video-glass="true"] aside,
body[data-pixel-video-glass="true"] [data-v19-glass-panel="true"] {
  position: relative;
}
body[data-pixel-video-glass="true"] main > div,
body[data-pixel-video-glass="true"] section > div,
body[data-pixel-video-glass="true"] article > div,
body[data-pixel-video-glass="true"] [data-v19-card="true"] {
  border-radius: 24px;
}
body[data-pixel-video-glass="true"] button,
body[data-pixel-video-glass="true"] input,
body[data-pixel-video-glass="true"] textarea,
body[data-pixel-video-glass="true"] select {
  font-family: inherit;
}
body[data-pixel-video-glass="true"] button,
body[data-pixel-video-glass="true"] [role="button"] {
  border-radius: 18px !important;
  border: 1px solid rgba(255,255,255,0.55) !important;
  background: linear-gradient(180deg, rgba(255,255,255,0.72), rgba(220,236,248,0.68)) !important;
  box-shadow: 0 10px 30px rgba(87, 116, 160, 0.12), inset 0 1px 0 rgba(255,255,255,0.72) !important;
  backdrop-filter: blur(18px) saturate(150%);
  -webkit-backdrop-filter: blur(18px) saturate(150%);
}
body[data-pixel-video-glass="true"] button:hover,
body[data-pixel-video-glass="true"] [role="button"]:hover {
  transform: translateY(-1px);
  box-shadow: 0 12px 34px rgba(87, 116, 160, 0.16), inset 0 1px 0 rgba(255,255,255,0.78) !important;
}
body[data-pixel-video-glass="true"] input,
body[data-pixel-video-glass="true"] textarea,
body[data-pixel-video-glass="true"] select {
  border-radius: 18px !important;
  border: 1px solid rgba(145, 183, 214, 0.42) !important;
  background: linear-gradient(180deg, rgba(255,255,255,0.75), rgba(233,243,250,0.78)) !important;
  box-shadow: inset 0 1px 0 rgba(255,255,255,0.7), 0 8px 24px rgba(89,118,168,0.08) !important;
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
}
body[data-pixel-video-glass="true"] textarea { min-height: 150px; }
body[data-pixel-video-glass="true"] .v19-liquid-heading {
  font-size: clamp(26px, 4vw, 38px);
  font-weight: 800;
  color: #0f1c33;
  letter-spacing: -0.02em;
}
body[data-pixel-video-glass="true"] .v19-liquid-sub {
  color: #516783;
  font-size: 14px;
}
body[data-pixel-video-glass="true"] [data-v19-glass-shell="true"] {
  background: linear-gradient(180deg, rgba(255,255,255,0.64), rgba(226,240,250,0.56));
  border: 1px solid rgba(255,255,255,0.65);
  border-radius: 30px;
  box-shadow: 0 24px 80px rgba(81, 110, 150, 0.14), inset 0 1px 0 rgba(255,255,255,0.8);
  padding: 20px;
  backdrop-filter: blur(26px) saturate(145%);
  -webkit-backdrop-filter: blur(26px) saturate(145%);
}
body[data-pixel-video-glass="true"] [data-v19-glass-section="true"] {
  background: linear-gradient(180deg, rgba(255,255,255,0.62), rgba(221,237,248,0.58));
  border: 1px solid rgba(255,255,255,0.72);
  border-radius: 24px;
  box-shadow: 0 14px 50px rgba(90, 117, 160, 0.10), inset 0 1px 0 rgba(255,255,255,0.78);
  backdrop-filter: blur(20px) saturate(150%);
  -webkit-backdrop-filter: blur(20px) saturate(150%);
}
body[data-pixel-video-glass="true"] [data-v19-active="true"] {
  background: linear-gradient(135deg, rgba(21,149,232,0.88), rgba(106,130,251,0.84)) !important;
  color: #fff !important;
  border-color: rgba(255,255,255,0.35) !important;
}
body[data-pixel-video-glass="true"] .v19-mobile-stack,
body[data-pixel-video-glass="true"] .v19-mobile-grid {
  display: grid;
  gap: 12px;
}
@media (max-width: 900px) {
  body[data-pixel-video-glass="true"] [data-v19-glass-shell="true"] { padding: 14px; border-radius: 22px; }
  body[data-pixel-video-glass="true"] [data-v19-glass-section="true"] { border-radius: 20px; }
  body[data-pixel-video-glass="true"] button,
  body[data-pixel-video-glass="true"] [role="button"] { min-height: 46px; }
}
@media (max-width: 768px) {
  body[data-pixel-video-glass="true"] main { padding: 12px !important; }
  body[data-pixel-video-glass="true"] [data-v19-mobile-row="true"],
  body[data-pixel-video-glass="true"] [data-v19-mobile-grid="true"],
  body[data-pixel-video-glass="true"] .v19-force-stack {
    display: grid !important;
    grid-template-columns: 1fr !important;
    gap: 12px !important;
  }
  body[data-pixel-video-glass="true"] button,
  body[data-pixel-video-glass="true"] input,
  body[data-pixel-video-glass="true"] textarea,
  body[data-pixel-video-glass="true"] select {
    width: 100% !important;
    max-width: 100% !important;
  }
  body[data-pixel-video-glass="true"] textarea { min-height: 180px; }
  body[data-pixel-video-glass="true"] .v19-mobile-hide { display: none !important; }
}
\`;

function injectV1950Style() {
  let styleEl = document.getElementById('pixel-video-glass-v1950');
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'pixel-video-glass-v1950';
    styleEl.textContent = V1950_GLASS_STYLE;
    document.head.appendChild(styleEl);
  }
  document.body.setAttribute('data-pixel-video-glass', 'true');
  return () => {
    document.body.removeAttribute('data-pixel-video-glass');
  };
}

function closestCardV1950(el) {
  return el?.closest('button, label, [role="button"], div');
}

function hideByTextV1950(root, targets) {
  const nodes = root.querySelectorAll('button, label, span, p, h1, h2, h3, h4, h5, div');
  nodes.forEach((node) => {
    const text = (node.textContent || '').replace(/\s+/g, ' ').trim();
    if (!text) return;
    const matched = targets.some((t) => text === t || text.startsWith(t) || text.includes(t));
    if (!matched) return;
    const card = closestCardV1950(node);
    if (card && !card.hasAttribute('data-v19-hide-locked')) {
      card.style.display = 'none';
      card.setAttribute('data-v19-hidden', 'true');
    }
  });
}

function forceDefaultSelectionsV1950(root) {
  const candidates = Array.from(root.querySelectorAll('button, [role="button"]'));
  const canvasBtn = candidates.find((el) => /Hiệu ứng Canvas/i.test(el.textContent || ''));
  if (canvasBtn) canvasBtn.click();
  const googleBtn = candidates.find((el) => /Google AI Studio/i.test(el.textContent || ''));
  if (googleBtn) googleBtn.click();
}

function applyGlassMarkersV1950(root) {
  root.setAttribute('data-v19-glass-shell', 'true');
  const cards = root.querySelectorAll('main > div, section, article, fieldset, .card, .panel');
  cards.forEach((card, idx) => {
    if (idx < 32) card.setAttribute('data-v19-glass-section', 'true');
  });
  const buttons = root.querySelectorAll('button, [role="button"]');
  buttons.forEach((btn) => {
    const text = (btn.textContent || '').trim();
    const active = btn.getAttribute('aria-pressed') === 'true' || /đang chọn|active|selected/i.test(btn.className || '');
    if (active || /AI Đọc|Google AI Studio|Hiệu ứng Canvas|Zoom In/i.test(text)) {
      btn.setAttribute('data-v19-active', 'true');
    }
  });
}

function enhanceCreateVideoUiV1950() {
  const cleanupStyle = injectV1950Style();
  const root = document.querySelector('main') || document.body;
  const apply = () => {
    const liveRoot = document.querySelector('main') || root;
    hideByTextV1950(liveRoot, ['Grok AI', 'ElevenLabs']);
    forceDefaultSelectionsV1950(liveRoot);
    applyGlassMarkersV1950(liveRoot);
  };
  apply();
  const timer = window.setTimeout(apply, 180);
  const observer = new MutationObserver(() => apply());
  observer.observe(document.body, { childList: true, subtree: true, attributes: false });
  return () => {
    window.clearTimeout(timer);
    observer.disconnect();
    cleanupStyle();
  };
}
/* End V19.50 CreateVideo helpers */
`;

let updated = original;

const importNeedle = /(import\s+React[^\n]*\n)/;
if (!importNeedle.test(updated)) fail('Không tìm thấy import React trong VideoCreator.jsx.');
updated = updated.replace(importNeedle, `$1${helpers}\n`);

const componentNeedle = /(export\s+default\s+function\s+VideoCreator\s*\([^)]*\)\s*\{)/;
if (!componentNeedle.test(updated)) fail('Không tìm thấy function VideoCreator() trong file.');
updated = updated.replace(componentNeedle, `$1\n  React.useEffect(() => {\n    const cleanupV1950 = enhanceCreateVideoUiV1950();\n    return () => {\n      if (typeof cleanupV1950 === 'function') cleanupV1950();\n    };\n  }, []);\n`);

fs.writeFileSync(target, updated, 'utf8');

const manifest = {
  version: 'V19.50',
  updatedFiles: [targetRel],
  backupRoot: path.relative(root, backupRoot),
};
fs.writeFileSync(path.join(backupRoot, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');

console.log('PASS: Đã thêm helper V19.50 vào VideoCreator');
console.log('PASS: Đã thêm effect áp dụng Liquid Glass');
console.log('PASS: Sẽ ẩn Grok AI');
console.log('PASS: Sẽ ẩn ElevenLabs');
console.log('PASS: Đã thêm CSS Liquid Glass + mobile');
console.log('ĐÃ CÀI ĐỦ V19.50');
console.log('Sao lưu tại:', path.relative(root, backupRoot));
