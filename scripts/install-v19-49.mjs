import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const root = process.cwd();
const checkOnly = process.argv.includes('--check');
const paths = {
  renderer: 'src/services/videoRenderer.js',
  mixer: 'src/services/audioMixer.js',
  page: 'src/pages/VideoCreator.jsx',
  helper: 'src/services/videoSmoothExport.js',
};
function error(message) { throw new Error(message); }
function read(rel) { return fs.readFileSync(path.join(root, rel), 'utf8'); }
// Chuẩn hóa trong bộ nhớ: Windows CRLF, macOS CR, UTF-8 BOM đều được hỗ trợ.
function normalize(s) { return s.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'); }
function restoreLineEndings(normalized, original) {
  const body = original.startsWith('\uFEFF') ? '\uFEFF' + normalized : normalized;
  return original.includes('\r\n') ? body.replace(/\n/g, '\r\n') : body;
}
function sha(value) { return crypto.createHash('sha256').update(value).digest('hex'); }
function replaceOnce(source, oldValue, newValue, label) {
  const start = source.indexOf(oldValue);
  if (start === -1) error(`Không tìm thấy vị trí ${label}; file trên máy khác bản đang hỗ trợ. Chưa ghi thay đổi nào.`);
  if (source.indexOf(oldValue, start + oldValue.length) !== -1) error(`Có nhiều vị trí ${label}; dừng để tránh sửa nhầm.`);
  return source.slice(0, start) + newValue + source.slice(start + oldValue.length);
}
function injectAfter(source, anchor, added, label) { return replaceOnce(source, anchor, anchor + added, label); }
function applyRenderer(source) {
  if (source.includes('// V19.49 VIDEO FRAME SYNC')) return source;
  // V19.49: không phụ thuộc dòng chú thích đầu file hoặc kiểu xuống dòng Windows.
  // ES modules cho phép import trước phần comment / export class.
  const helperImport = "// V19.49 VIDEO FRAME SYNC\nimport { prepareVideoForSmoothExport, createVideoFramePump } from './videoSmoothExport';\n";
  if (!source.includes("from './videoSmoothExport'") && !source.includes('from "./videoSmoothExport"')) {
    if (/^\s*#!/.test(source)) error('videoRenderer.js đang có shebang không hỗ trợ.');
    source = helperImport + source;
  }
  source = replaceOnce(source,
    '    this.renderVideoTrack = null;\n  }\n',
    '    this.renderVideoTrack = null;\n    this.stopVideoFramePump = null;\n  }\n',
    'thêm bộ dọn callback video');
  source = replaceOnce(source,
    '    audioStream,\n    onProgress,\n',
    '    audioStream,\n    onStarted,\n    onProgress,\n',
    'callback khởi động âm thanh');
  source = replaceOnce(source,
    '    this.stopRenderScheduler();\n\n    const mediaList =\n',
    '    this.stopRenderScheduler();\n    this.stopVideoFramePump?.();\n    this.stopVideoFramePump = null;\n\n    const mediaList =\n',
    'dọn render cũ');
  // Restrict sourceVideo to startRender; preview has a similar block but not the same setup.
  const startAnchor = '  async startRender({';
  const startAt = source.indexOf(startAnchor);
  if (startAt < 0) error('Không tìm thấy startRender.');
  const before = source.slice(0, startAt), after0 = source.slice(startAt);
  let after = replaceOnce(after0,
    '    const baseFirstMedia =\n      mediaList[0];\n\n    if (',
    "    const baseFirstMedia =\n      mediaList[0];\n    const sourceVideo = baseFirstMedia.tagName === 'VIDEO' ? baseFirstMedia : null;\n\n    if (",
    'nhận diện video đầu vào');
  after = injectAfter(after,
    "      await this.ensureVideoReadyToDraw(\n        baseFirstMedia\n      );\n",
    "\n      await prepareVideoForSmoothExport(baseFirstMedia);\n",
    'chuẩn bị source video trước khi xuất');
  after = replaceOnce(after,
    "    } else if (\n      MediaRecorder.isTypeSupported(\n        'video/webm;codecs=vp9'\n      )\n    ) {\n      mimeType =\n        'video/webm;codecs=vp9';\n    }",
    "    } else if (MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')) {\n      // VP8 thường nhẹ hơn VP9 khi phải mã hóa đồng thời voice + video trên trình duyệt.\n      mimeType = 'video/webm;codecs=vp8,opus';\n    } else if (MediaRecorder.isTypeSupported('video/webm;codecs=vp9')) {\n      mimeType = 'video/webm;codecs=vp9';\n    }",
    'ưu tiên encoder WebM nhẹ hơn');
  after = replaceOnce(after,
    '    this.recorder.onstop =\n      () => {\n        /*',
    '    this.recorder.onstop =\n      () => {\n        this.stopVideoFramePump?.();\n        this.stopVideoFramePump = null;\n        /*',
    'dọn frame callback khi ghi xong');
  after = replaceOnce(after,
    '          onComplete(\n            videoUrl\n          );',
    '          onComplete(videoUrl, rawType);',
    'trả đúng MIME để lưu file');
  after = replaceOnce(after,
    '    this.recorder.start(\n      1000\n    );\n\n    // =====================================================\n    // RENDER TIME\n',
    `    this.recorder.start(1000);\n\n    // Bắt đầu AUDIO và VIDEO sau khi MediaRecorder đã sẵn sàng;\n    // trước đây voice chạy trong lúc còn preload/khởi tạo nên bị lệch.\n    try {\n      if (this.isCancelled) throw new Error('Đã hủy xuất video.');\n      const playbackTasks = [];\n      if (typeof onStarted === 'function') playbackTasks.push(onStarted());\n      if (sourceVideo) playbackTasks.push(sourceVideo.play());\n      await Promise.all(playbackTasks);\n      if (this.isCancelled) throw new Error('Đã hủy xuất video.');\n    } catch (err) {\n      this.isCancelled = true;\n      this.stop();\n      throw err;\n    }\n\n    // =====================================================\n    // RENDER TIME\n`,
    'đồng bộ ghi hình và phát voice/nhạc');
  after = replaceOnce(after,
    '    /*\n     * Capture frame đầu tiên.\n     */\n    requestCapturedFrame();',
    `    /* Capture frame đầu tiên. */\n    requestCapturedFrame();\n\n    // Vẽ đúng lúc decoder có frame mới, không seek lại liên tục.\n    const videoPump = sourceVideo ? createVideoFramePump(\n      sourceVideo,\n      () => {\n        if (!this.ctx) return;\n        this.ctx.clearRect(0, 0, this.width, this.height);\n        this.drawImageCover(sourceVideo);\n        requestCapturedFrame();\n      },\n      () => !this.isCancelled && this.recorder?.state === 'recording',\n    ) : null;\n    this.stopVideoFramePump = videoPump ? () => videoPump.stop() : null;`,
    'video frame pump');
  const branch = `        if (\n          currentMedia &&\n          currentMedia.tagName ===\n            'VIDEO'\n        ) {\n          this.ctx.clearRect(\n            0,\n            0,\n            this.width,\n            this.height\n          );\n\n          if (\n            currentMedia.duration &&\n            !isNaN(\n              currentMedia.duration\n            )\n          ) {\n            const targetSec =\n              (\n                elapsed /\n                1000\n              ) %\n              currentMedia.duration;\n\n            if (\n              Math.abs(\n                currentMedia.currentTime -\n                  targetSec\n              ) >\n              0.3\n            ) {\n              try {\n                currentMedia.currentTime =\n                  targetSec;\n              } catch (_) {}\n            }\n          }\n\n          this.drawImageCover(\n            currentMedia\n          );\n`;
  if (!after.includes(branch)) error('Không tìm thấy đoạn seek gây giật trong startRender. Chưa sửa file.');
  after = replaceOnce(after, branch,
    `        if (\n          currentMedia &&\n          currentMedia.tagName ===\n            'VIDEO'\n        ) {\n          // V19.48: không seek currentTime theo elapsed nữa.\n          // Ưu tiên requestVideoFrameCallback; worker chỉ vẽ dự phòng.\n          videoPump?.onTick(now);\n          return;\n`,
    'loại bỏ seek lặp mỗi frame');
  after = replaceOnce(after,
    '    this.startRenderScheduler(\n      renderTick,\n      renderFps\n    );',
    '    this.startRenderScheduler(\n      renderTick,\n      renderFps\n    );',
    'bảo toàn scheduler'); // guard
  source = before + after;
  const stopIdx = source.indexOf('  stop() {');
  if (stopIdx < 0) error('Không tìm thấy VideoRenderer.stop().');
  const preStop = source.slice(0, stopIdx);
  let stop = source.slice(stopIdx);
  stop = replaceOnce(stop,
    '    this.stopRenderScheduler();\n',
    '    this.stopRenderScheduler();\n    this.stopVideoFramePump?.();\n    this.stopVideoFramePump = null;\n',
    'dọn video frame pump khi dừng');
  return preStop + stop;
}
function applyMixer(source) {
  if (source.includes('// V19.48 START VOICE + BGM TOGETHER')) return source;
  return replaceOnce(source,
    "    if (this.voiceAudio) await this.voiceAudio.play();\n    if (this.bgmAudio) await this.bgmAudio.play();",
    "    // V19.48 START VOICE + BGM TOGETHER\n    // Hai track khởi động cùng thời điểm, không đợi track trước play xong.\n    const tasks = [];\n    if (this.voiceAudio) tasks.push(this.voiceAudio.play());\n    if (this.bgmAudio) tasks.push(this.bgmAudio.play());\n    await Promise.all(tasks);",
    'phát voice và BGM đồng thời');
}
function applyPage(source) {
  if (source.includes('/* V19.48 VIDEO/AUDIO SYNC */')) return source;
  const startIndex = source.indexOf('    const handleStartRender = async () => {');
  if (startIndex < 0) error('Không tìm thấy handleStartRender.');
  const endIndex = source.indexOf('    const handleCancelRender = () => {', startIndex);
  if (endIndex < 0) error('Không tìm thấy handleCancelRender.');
  const head = source.slice(0, startIndex), tail = source.slice(endIndex);
  let part = source.slice(startIndex, endIndex);
  part = replaceOnce(part,
    '            await mixer.play();\n            renderer.startRender({',
    '            /* V19.48 VIDEO/AUDIO SYNC */\n            await renderer.startRender({\n                onStarted: () => mixer.play(),',
    'khởi động audio khi recorder đã sẵn sàng');
  part = replaceOnce(part,
    '                onComplete: async (videoUrl) => {\n                    mixer.stop();\n                    setOutputVideoUrl(videoUrl);\n                    setOutputVideoName(downloadName);',
    `                onComplete: async (videoUrl, mimeType) => {\n                    mixer.stop();\n                    setOutputVideoUrl(videoUrl);\n                    // Giữ đúng phần mở rộng khi browser chỉ xuất được WebM.\n                    setOutputVideoName(mimeType === 'video/webm'\n                        ? downloadName.replace(/\\.mp4$/i, '.webm') : downloadName);`,
    'đặt tên theo MIME thật');
  source = head + part + tail;
  // File Picker should use actual output MIME, not force mp4 for WebM fallbacks.
  source = replaceOnce(source,
    "            let downloadName = outputVideoName || 'video.mp4';",
    "            let downloadName = outputVideoName || 'video.mp4';\n            const isWebm = /\\.webm$/i.test(downloadName);",
    'nhận diện video WebM khi lưu');
  source = replaceOnce(source,
    "                    types: [{ description: 'Video MP4', accept: { 'video/mp4': ['.mp4'] } }],",
    "                    types: [isWebm\n                        ? { description: 'Video WebM', accept: { 'video/webm': ['.webm'] } }\n                        : { description: 'Video MP4', accept: { 'video/mp4': ['.mp4'] } }],",
    'định dạng file picker');
  source = replaceOnce(source,
    "                if (!/\\.mp4$/i.test(downloadName)) downloadName += '.mp4';",
    "                if (!/\\.(mp4|webm)$/i.test(downloadName)) downloadName += isWebm ? '.webm' : '.mp4';",
    'đuôi file tải fallback');
  return source;
}
const handlers={renderer:applyRenderer,mixer:applyMixer,page:applyPage};
try {
  if (!fs.existsSync(path.join(root,'package.json'))) error('Chạy lệnh trong birthday-search, cạnh package.json.');
  for (const rel of Object.values(paths)) if(!fs.existsSync(path.join(root,rel))) error(`Thiếu file ${rel}; giải nén toàn bộ ZIP trước khi chạy.`);
  const originals = Object.fromEntries(Object.entries(handlers).map(([id])=>[id, read(paths[id])]));
  const normalizedOriginals = Object.fromEntries(Object.entries(handlers).map(([id])=>[id, normalize(originals[id])]));
  // Chỉnh trên bản LF, rồi khôi phục CRLF/BOM như file trên máy người dùng.
  const changes = Object.fromEntries(Object.entries(handlers).map(([id,fn])=>
    [id, restoreLineEndings(fn(normalizedOriginals[id]), originals[id])]));
  const inspect = Object.fromEntries(Object.entries(changes).map(([id,s])=>[id,normalize(s)]));
  const resultChecks = [
    ['VideoRenderer', inspect.renderer.includes('createVideoFramePump') && inspect.renderer.includes('videoPump?.onTick(now)')],
    ['Đồng bộ audio sau khi recorder sẵn sàng', inspect.renderer.includes("onStarted === 'function'") && inspect.page.includes('onStarted: () => mixer.play()')],
    ['Không seek lặp trong export', !inspect.renderer.slice(inspect.renderer.indexOf('  async startRender({')).includes('const targetSec =')],
    ['Voice và nhạc chạy đồng thời', inspect.mixer.includes('V19.48 START VOICE + BGM TOGETHER')],
    ['Đúng đuôi MP4/WebM', inspect.page.includes("setOutputVideoName(mimeType === 'video/webm'")],
    ['Có cơ chế dọn callback', inspect.renderer.includes('this.stopVideoFramePump?.();')],
  ];
  for (const [label, passed] of resultChecks) {
    console.log(`${passed?'PASS':'FAIL'}: ${label}`);
    if (!passed) error(`Không kiểm tra được: ${label}`);
  }
  const already = Object.keys(handlers).every(id=> originals[id] === changes[id]);
  if (checkOnly) {
    if (already) console.log('ĐÃ CÀI ĐỦ V19.49');
    else { console.log('CHƯA CÀI: chạy node .\\scripts\\install-v19-49.mjs (không có --check).'); process.exitCode = 1; }
    if (already) console.log('PASS: các file đã cài V19.49.');
    process.exit();
  }
  if(already){console.log('V19.49 đã cài; không ghi lại.'); process.exit(0);}
  if (Object.keys(handlers).some(id=> originals[id] === changes[id])) error('Các file đang cài không đồng bộ; không ghi đè một phần.');
  const stamp = new Date().toISOString().replace(/[:.]/g,'-');
  const backupDir=path.join(root,'.pixelalbum-backups',`v19-49-${stamp}`);
  for (const [id,oldContent] of Object.entries(originals)) {
    const dest=path.join(backupDir,paths[id]);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,oldContent,'utf8');
  }
  const manifest={files:Object.fromEntries(Object.keys(handlers).map(id=>[paths[id],{originalSha:sha(originals[id]),installedSha:sha(changes[id])}]))};
  fs.writeFileSync(path.join(backupDir,'manifest.json'),JSON.stringify(manifest,null,2));
  fs.writeFileSync(path.join(root,'.pixelalbum-backups','v19-49-latest.json'),JSON.stringify({backupDir:path.relative(root,backupDir)},null,2));
  for (const [id,newContent] of Object.entries(changes)) fs.writeFileSync(path.join(root,paths[id]),newContent,'utf8');
  console.log('ĐÃ CÀI V19.49');
  console.log('Sao lưu tại: '+path.relative(root,backupDir));
  console.log('Chạy: node .\\scripts\\install-v19-49.mjs --check');
} catch (e){console.error('LỖI:',e.message);console.error('Không ghi thay đổi. Nếu lỗi tiếp tục, gửi lại dòng LỖI đầu tiên của V19.49.');process.exitCode=1;}
