import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const root=process.cwd();
const rel='src/pages/VideoCreator.jsx';
const page=path.join(root,...rel.split('/'));
const cssRel='src/pages/VideoCreatorV1951.css';
const css=path.join(root,...cssRel.split('/'));
const check=process.argv.includes('--check');
const die=(s)=>{ console.error('LỖI:',s); process.exit(1); };
const hash=(s)=>crypto.createHash('sha256').update(s).digest('hex');
function count(s,needle){ return s.split(needle).length-1; }
function replaceExactlyOnce(s,needle,value,label){
  const countN=count(s,needle);
  if(countN!==1)die(`Không thể sửa ${label}: cần 1 điểm khớp, hiện có ${countN}. Chưa ghi thay đổi nào.`);
  return s.replace(needle,value);
}
if(!fs.existsSync(path.join(root,'package.json')))die('Chạy script tại thư mục birthday-search, cùng cấp package.json.');
if(!fs.existsSync(page))die('Không tìm thấy src/pages/VideoCreator.jsx.');
const input=fs.readFileSync(page,'utf8');
if(check){
 const checks=[
  ['Đã bỏ mã DOM gây trắng màn V19.50', !input.includes('V19.50 CreateVideo helpers')],
  ['Đã bỏ nút Grok AI', !input.includes('✨ Grok AI (Chưa có API Key)')],
  ['Chỉ chọn Google AI Studio', input.includes("VOICE_PROVIDERS.filter((p) => p.id === 'gemini').map")],
  ['Đã bỏ popup cảnh báo mobile', input.includes('{false && isMobileDevice && !mobileNoticeDismissed && (')],
  ['CSS scoped Liquid Glass', input.includes("import './VideoCreatorV1951.css';") && fs.existsSync(css) && input.includes('className="vc-v1951"')],
 ];
 checks.forEach(([n,ok])=>console.log(`${ok?'PASS':'FAIL'}: ${n}`));
 if(checks.every(([,ok])=>ok))console.log('ĐÃ CÀI ĐỦ V19.51');
 else process.exitCode=1;
 process.exit();
}
if(input.includes("import './VideoCreatorV1951.css';")){
 console.log('V19.51 đã được cài. Chạy --check để kiểm tra.');
 process.exit(0);
}
if(!fs.existsSync(css))die('Không tìm thấy file src/pages/VideoCreatorV1951.css (cần chép cả thư mục src từ ZIP).');

let output=input;
// Remove exactly the unsafe V19.50 helper and React effect, leaving later edits intact.
if(output.includes('V19.50 CreateVideo helpers')){
 const oldBlock=/\/\* V19\.50 CreateVideo helpers \*\/[\s\S]*?\/\* End V19\.50 CreateVideo helpers \*\/\s*/;
 const oldEffect=/\s*React\.useEffect\(\(\) => \{\s*const cleanupV1950 = enhanceCreateVideoUiV1950\(\);\s*return \(\) => \{\s*if \(typeof cleanupV1950 === 'function'\) cleanupV1950\(\);\s*\};\s*\}, \[\]\);\s*/;
 if(!oldBlock.test(output)||!oldEffect.test(output))die('Có mã V19.50 nhưng cấu trúc đã đổi; hãy chạy remove-v19-50.mjs trước. Chưa ghi thay đổi nào.');
 output=output.replace(oldBlock,'\n');
 output=output.replace(oldEffect,'\n');
}
// React-controlled removal of Grok AI: remove only this button, never search/modify DOM ancestors.
const grokLabel='✨ Grok AI (Chưa có API Key)';
const at=output.indexOf(grokLabel);
if(at<0)die('Không tìm thấy nút Grok AI đúng bản source. Chưa ghi thay đổi nào.');
const buttonStart=output.lastIndexOf('<button',at);
const buttonStop=output.indexOf('</button>',at);
if(buttonStart<0||buttonStop<0||at-buttonStart>1800)die('Không xác định được vị trí nút Grok AI. Chưa ghi thay đổi nào.');
const button=output.slice(buttonStart,buttonStop+'</button>'.length);
if(!button.includes("onClick={() => setEffectMode('script')}"))die('Nút Grok AI khác cấu trúc hỗ trợ. Chưa ghi thay đổi nào.');
output=output.slice(0,buttonStart)+output.slice(buttonStop+'</button>'.length);
output=output.replace('{/* Card: Hiệu ứng chuyển cảnh & Grok AI */}','{/* Card: Hiệu ứng Canvas */}');

// Only Gemini is available from the React provider options, not a DOM visibility hack.
output=replaceExactlyOnce(output,'VOICE_PROVIDERS.map((p) => {',"VOICE_PROVIDERS.filter((p) => p.id === 'gemini').map((p) => {",'danh sách Voice provider');
// Hide obsolete mobile warning by JSX condition, without breaking the rest of the component.
output=replaceExactlyOnce(output,'{isMobileDevice && !mobileNoticeDismissed && (','{false && isMobileDevice && !mobileNoticeDismissed && (','cảnh báo mobile');

// Remove ElevenLabs badge from footer, keeping other technology badges intact.
const footerStart=output.indexOf('<span title="ElevenLabs (Multilingual AI Voice TTS)"');
if(footerStart>=0){
 const footerPattern=/[ \t]*<span title="ElevenLabs \(Multilingual AI Voice TTS\)"[^>]*>[\s\S]*?<span>ElevenLabs<\/span>\s*<\/span>\s*/;
 const found=output.match(footerPattern);
 if(!found||found[0].length>600)die('Badge ElevenLabs trong footer khác cấu trúc. Chưa ghi thay đổi nào.');
 output=output.replace(footerPattern,'\n');
}
// Remove obsolete dynamic xAI/Grok tab only; preserve functions/services for safe rollback.
// Scope CSS by explicit classes: never hide any elements by their text content.
const anchors=[
 ["<div style={styles.fullscreenApp}>","<div className=\"vc-v1951\" style={styles.fullscreenApp}>",'root'],
 ["<div style={styles.workspaceBody}>","<div className=\"vc-v1951-workspace\" style={styles.workspaceBody}>",'workspace'],
 ["<div style={styles.sidebarPanel}>","<div className=\"vc-v1951-sidebar\" style={styles.sidebarPanel}>",'sidebar'],
 ["<div style={styles.previewStage}>","<div className=\"vc-v1951-preview\" style={styles.previewStage}>",'preview'],
 ["<div ref={stageCanvasWrapperRef} style={styles.stageCanvasWrapper}>","<div className=\"vc-v1951-stage-wrap\" ref={stageCanvasWrapperRef} style={styles.stageCanvasWrapper}>",'stage'],
 ["<footer style={styles.appFooter}>","<footer className=\"vc-v1951-footer\" style={styles.appFooter}>",'footer'],
];
for(const [oldText,newText,label] of anchors)output=replaceExactlyOnce(output,oldText,newText,label);
if(!output.includes('className="vc-v1951-card"')){
 const oldCard='<div style={styles.card}>';
 const n=count(output,oldCard);
 if(n<3||n>15)die(`Số thẻ công cụ cần đổi class không hợp lệ (${n}). Chưa ghi thay đổi nào.`);
 output=output.replaceAll(oldCard,'<div className="vc-v1951-card" style={styles.card}>');
}
const mockupTag='<div\n                            ref={previewMockupRef}';
if(output.includes(mockupTag))output=output.replace(mockupTag,'<div\n                            className="vc-v1951-mockup"\n                            ref={previewMockupRef}');
const knownImport="import { generateGrokMotionVideo } from '../services/grokVideoService';";
output=replaceExactlyOnce(output,knownImport,knownImport+"\nimport './VideoCreatorV1951.css';",'import CSS');

const backupRoot=path.join(root,'.pixelalbum-backups',`v19-51-${new Date().toISOString().replace(/[:.]/g,'-')}`);
fs.mkdirSync(path.join(backupRoot,'src','pages'),{recursive:true});
fs.writeFileSync(path.join(backupRoot,rel),input,'utf8');
const manifest={version:'v19-51',originalSha256:hash(input),installedSha256:hash(output),file:rel,created:new Date().toISOString()};
fs.writeFileSync(path.join(backupRoot,'manifest.json'),JSON.stringify(manifest,null,2));
fs.writeFileSync(page,output,'utf8');
console.log('PASS: Đã gỡ phần mã V19.50 gây trắng màn (nếu có)');
console.log('PASS: Grok AI không còn nút chuyển chế độ trong UI');
console.log('PASS: Chỉ Gemini trong danh sách nhà cung cấp Voice');
console.log('PASS: Bỏ cảnh báo mobile');
console.log('PASS: Liquid Glass giới hạn trong trang /create-video');
console.log('ĐÃ CÀI ĐỦ V19.51');
console.log('Sao lưu:',path.relative(root,backupRoot));
