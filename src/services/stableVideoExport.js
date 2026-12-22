// V19.69: offline, timestamp-driven export for VIDEO inputs.
// Decoder and encoder backpressure can slow the job, but cannot extend the media clock.
import { waitForPlayable } from './videoSyncSession.js';

const FPS = 30;
const SAMPLE_RATE = 48000;
const VIDEO_BITRATE = 5000000;
const AUDIO_BITRATE = 128000;
const STEP_TIMEOUT = 60000;
const LOAD_TIMEOUT = 120000;

function assertActive(signal) {
  if (signal?.aborted) throw new DOMException('Đã hủy xuất video.', 'AbortError');
}

// Keep a stuck browser API bounded; cancellation must also unlock any awaiting caller.
export function awaitExportStep(task, signal, timeout = STEP_TIMEOUT, label = 'xử lý video') {
  return new Promise((resolve, reject) => {
    let settled = false;
    let timer;
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      error ? reject(error) : resolve(value);
    };
    const abort = () => finish(new DOMException('Đã hủy xuất video.', 'AbortError'));
    signal?.addEventListener('abort', abort, { once: true });
    timer = setTimeout(() => finish(new Error('Không thể hoàn tất bước ' + label + '. Hãy thử lại hoặc chọn video khác.')), timeout);
    Promise.resolve(task).then(value => finish(null, value), error => finish(error));
    if (signal?.aborted) abort();
  });
}

export function outputFrameCount(duration, fps = FPS) {
  if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(fps) || fps <= 0) {
    throw new Error('Thời lượng video không hợp lệ.');
  }
  return Math.max(1, Math.ceil(duration * fps - 1e-8));
}

export function framePlan(index, duration, sourceStart, sourceDuration, fps = FPS) {
  const timestamp = index / fps;
  let loop = Math.floor(timestamp / sourceDuration);
  let offset = timestamp - loop * sourceDuration;
  if (sourceDuration - offset < 1e-8) { loop++; offset = 0; }
  return { timestamp, duration: Math.min(1 / fps, duration - timestamp), loop,
    sourceTime: sourceStart + Math.max(0, offset) };
}

// A sorted batch per source loop lets the demuxer decode sequentially, not seek on every frame.
export function* frameBatches(duration, sourceStart, sourceDuration, fps = FPS) {
  if (!Number.isFinite(sourceStart) || !Number.isFinite(sourceDuration) || sourceDuration <= 0) {
    throw new Error('Không đọc được thời lượng hình ảnh của video đầu vào.');
  }
  const count = outputFrameCount(duration, fps);
  let batch = [];
  for (let i = 0; i < count; i++) {
    const plan = framePlan(i, duration, sourceStart, sourceDuration, fps);
    if (batch.length && plan.loop !== batch[0].loop) { yield batch; batch = []; }
    batch.push(plan);
  }
  if (batch.length) yield batch;
}

export function mixerTracks(mixer) {
  return [
    { src: mixer?.voiceAudio?.src, gain: mixer?.voiceGain?.gain.value ?? 1, loop: false, label: 'giọng đọc' },
    { src: mixer?.bgmAudio?.src, gain: mixer?.bgmGain?.gain.value ?? 1, loop: true, label: 'nhạc nền' },
  ].filter(track => track.src && track.gain > 0);
}

export function* audioSegments(duration, sampleRate = SAMPLE_RATE, segmentSeconds = 10) {
  const total = Math.max(1, Math.round(duration * sampleRate));
  const size = Math.round(segmentSeconds * sampleRate);
  for (let offset = 0; offset < total; offset += size) {
    yield { offset: offset / sampleRate, length: Math.min(size, total - offset) };
  }
}

export async function selectExportCodecs(api, width, height, hasAudio, signal, enableAac) {
  const videoOptions = { width, height, bitrate: VIDEO_BITRATE, frameRate: FPS };
  const audioOptions = { sampleRate: SAMPLE_RATE, numberOfChannels: 2, bitrate: AUDIO_BITRATE };
  for (const candidate of [
    { video: 'avc', audio: 'aac', mime: 'video/mp4' },
    { video: 'vp8', audio: 'opus', mime: 'video/webm' },
    { video: 'vp9', audio: 'opus', mime: 'video/webm' },
  ]) {
    assertActive(signal);
    const videoOK = await awaitExportStep(api.canEncodeVideo(candidate.video, videoOptions), signal, STEP_TIMEOUT, 'kiểm tra bộ mã hóa');
    if (!videoOK) continue;
    let audioOK = !hasAudio || await awaitExportStep(api.canEncodeAudio(candidate.audio, audioOptions), signal, STEP_TIMEOUT, 'kiểm tra bộ mã hóa âm thanh');
    // Chromium builds without native AAC can use the official lazy-loaded AAC encoder.
    // If that module cannot load, keep the established WebM fallback.
    if (!audioOK && candidate.audio === 'aac' && enableAac) {
      try {
        await awaitExportStep(enableAac(), signal, LOAD_TIMEOUT, 'nạp bộ mã hóa AAC');
        audioOK = await awaitExportStep(api.canEncodeAudio('aac', audioOptions), signal, STEP_TIMEOUT, 'kiểm tra AAC');
      } catch (error) { assertActive(signal); console.warn('AAC fallback:', error); }
    }
    if (audioOK) return candidate;
  }
  throw new Error('Trình duyệt không hỗ trợ mã hóa video ổn định. Vui lòng cập nhật Chrome hoặc Edge.');
}

async function getBlob(src, signal) {
  const response = await awaitExportStep(fetch(src, { signal }), signal, LOAD_TIMEOUT, 'đọc tư liệu');
  if (!response.ok) throw new Error('Không đọc được tư liệu đầu vào.');
  return await awaitExportStep(response.blob(), signal, LOAD_TIMEOUT, 'nạp dữ liệu tư liệu');
}

async function decodeAudio(tracks, signal) {
  if (!tracks.length) return [];
  const Context = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
  if (!Context) throw new Error('Trình duyệt không hỗ trợ trộn âm thanh ngoại tuyến.');
  const context = new Context(2, 1, SAMPLE_RATE);
  const decoded = [];
  for (const track of tracks) {
    try {
      const blob = await getBlob(track.src, signal);
      const bytes = await awaitExportStep(blob.arrayBuffer(), signal, LOAD_TIMEOUT, 'đọc ' + track.label);
      const buffer = await awaitExportStep(context.decodeAudioData(bytes), signal, LOAD_TIMEOUT, 'giải mã ' + track.label);
      if (!(buffer.duration > 0)) throw new Error('Tệp rỗng');
      decoded.push({ ...track, buffer });
    } catch (error) {
      assertActive(signal);
      throw new Error('Không đọc được ' + track.label + '. Vui lòng chọn lại tệp âm thanh.', { cause: error });
    }
  }
  return decoded;
}

// Mix in short segments to avoid allocating an entire long mixed timeline in RAM.
// The offset is in samples: voice never repeats; background music loops as before.
async function mixSegment(tracks, segment, signal) {
  const Context = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
  const context = new Context(2, segment.length, SAMPLE_RATE);
  for (const track of tracks) {
    if (!track.loop && segment.offset >= track.buffer.duration) continue;
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = track.buffer;
    source.loop = track.loop;
    gain.gain.value = track.gain;
    source.connect(gain).connect(context.destination);
    const offset = track.loop ? segment.offset % track.buffer.duration : segment.offset;
    source.start(0, offset);
  }
  return await awaitExportStep(context.startRendering(), signal, LOAD_TIMEOUT, 'trộn âm thanh');
}

function makeCanvas(width, height) {
  if (typeof OffscreenCanvas === 'function') return new OffscreenCanvas(width, height);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function drawCover(ctx, media, width, height) {
  const w = media.videoWidth || media.width;
  const h = media.videoHeight || media.height;
  if (!(w > 0 && h > 0)) throw new Error('Khung hình đầu vào không hợp lệ.');
  const scale = Math.max(width / w, height / h);
  ctx.drawImage(media, (width - w * scale) / 2, (height - h * scale) / 2, w * scale, h * scale);
}

// Native paused seek fallback for files the demuxer/WebCodecs decoder cannot read.
// Still no real-time recording, and waits for each seek to finish before encoding.
async function seekPicture(video, time, signal) {
  assertActive(signal);
  if (video.readyState >= 2 && !video.seeking && Math.abs(video.currentTime - time) < 1e-7) return;
  const pending = new Promise((resolve, reject) => {
    const cleanup = () => {
      video.removeEventListener('seeked', done);
      video.removeEventListener('error', fail);
      signal?.removeEventListener('abort', abort);
      clearTimeout(timer);
    };
    const done = () => { cleanup(); resolve(); };
    const fail = () => { cleanup(); reject(new Error('Không giải mã được khung hình tại ' + time.toFixed(2) + ' giây.')); };
    const abort = () => { cleanup(); reject(new DOMException('Đã hủy xuất video.', 'AbortError')); };
    const timer = setTimeout(fail, STEP_TIMEOUT);
    video.addEventListener('seeked', done, { once: true });
    video.addEventListener('error', fail, { once: true });
    signal?.addEventListener('abort', abort, { once: true });
    try { video.currentTime = time; } catch (error) { cleanup(); reject(error); }
    if (signal?.aborted) abort();
  });
  await pending;
  await waitForPlayable(video, signal, STEP_TIMEOUT);
}

export class StableVideoExport {
  constructor(options) {
    Object.assign(this, options);
    this.abortController = new AbortController();
    this.phase = 'preparing';
    this.output = null;
    this.input = null;
    this.nativeVideo = null;
    this.nativeUrl = null;
    this.lastReport = -Infinity;
    this.lastPreview = -Infinity;
  }

  get signal() { return this.abortController.signal; }
  seek() {} // the output timeline does not depend on a draggable real-time player
  step(task, label, timeout = STEP_TIMEOUT) { return awaitExportStep(task, this.signal, timeout, label); }
  report(progress, force = false) {
    const now = performance.now();
    if (force || now - this.lastReport >= 120) {
      this.lastReport = now;
      this.onProgress?.(Math.max(0, Math.min(1, progress)));
    }
  }

  async openProvider(api, blob, width, height) {
    try {
      this.input = new api.Input({ source: new api.BlobSource(blob), formats: api.ALL_FORMATS });
      const track = await this.step(this.input.getPrimaryVideoTrack(), 'đọc thông tin video');
      if (!track || !await this.step(track.canDecode(), 'kiểm tra mã video')) throw new Error('Không hỗ trợ giải mã trực tiếp');
      const first = await this.step(track.getFirstTimestamp(), 'đọc thời điểm đầu');
      const end = await this.step(track.computeDuration(), 'đọc thời lượng', LOAD_TIMEOUT);
      const start = Math.max(0, first);
      if (!(end > start)) throw new Error('Video không có khung hình hợp lệ.');
      const sink = new api.CanvasSink(track, { width, height, fit: 'cover', poolSize: 2 });
      return { start, duration: end - start, frames: batch => sink.canvasesAtTimestamps(batch.map(plan => plan.sourceTime)) };
    } catch (error) {
      assertActive(this.signal);
      this.input?.dispose();
      this.input = null;
      this.onBuffering?.('Đang dùng chế độ giải mã tương thích…');
      // If the browser's native decoder supports the file, use bounded individual seeks.
      const video = document.createElement('video');
      this.nativeVideo = video;
      video.muted = true;
      video.playsInline = true;
      video.preload = 'auto';
      this.nativeUrl = URL.createObjectURL(blob);
      video.src = this.nativeUrl;
      await waitForPlayable(video, this.signal, STEP_TIMEOUT);
      if (!Number.isFinite(video.duration) || video.duration <= 0) {
        throw new Error('Không đọc được video đầu vào. Hãy thử MP4 (H.264) hoặc WebM.');
      }
      const signal = this.signal;
      return { start: 0, duration: video.duration, async *frames(batch) {
        for (const plan of batch) {
          await seekPicture(video, plan.sourceTime, signal);
          yield { canvas: video };
        }
      } };
    }
  }

  async start() {
    try {
      assertActive(this.signal);
      if (!this.src || !this.canvas || !this.mixer) throw new Error('Thiếu tư liệu video hoặc bộ trộn âm thanh.');
      if (typeof globalThis.VideoEncoder !== 'function') throw new Error('Chế độ xuất ổn định cần Chrome hoặc Edge mới (WebCodecs).');
      this.phase = 'encoding';
      this.mixer.pause();
      this.onStarted?.();
      this.onBuffering?.('Đang chuẩn bị bộ xuất video ổn định…');
      const api = await this.step(import('mediabunny'), 'nạp bộ mã hóa', LOAD_TIMEOUT);
      const width = this.canvas.width, height = this.canvas.height;
      const duration = Math.max(0.1, Number(this.totalDuration) || 6);
      const totalFrames = outputFrameCount(duration);
      const tracks = mixerTracks(this.mixer);
      const codecs = await selectExportCodecs(api, width, height, tracks.length > 0, this.signal, async () => {
        const { registerAacEncoder } = await import('@mediabunny/aac-encoder');
        assertActive(this.signal);
        registerAacEncoder();
      });
      const blob = await getBlob(this.src, this.signal);
      const provider = await this.openProvider(api, blob, width, height);
      this.onBuffering?.('Đang giải mã và trộn âm thanh…');
      const decoded = await decodeAudio(tracks, this.signal);
      assertActive(this.signal);

      const encodeCanvas = makeCanvas(width, height);
      const ctx = encodeCanvas.getContext('2d', { alpha: false });
      const preview = this.canvas.getContext('2d');
      if (!ctx) throw new Error('Không tạo được khung hình xuất.');
      const output = new api.Output({
        format: codecs.mime === 'video/mp4' ? new api.Mp4OutputFormat({ fastStart: 'in-memory' }) : new api.WebMOutputFormat(),
        target: new api.BufferTarget(),
      });
      this.output = output;
      const videoSource = new api.CanvasSource(encodeCanvas, {
        codec: codecs.video, bitrate: VIDEO_BITRATE, keyFrameInterval: 2, latencyMode: 'quality',
      });
      output.addVideoTrack(videoSource);
      const audioSource = decoded.length ? new api.AudioBufferSource({ codec: codecs.audio, bitrate: AUDIO_BITRATE }) : null;
      if (audioSource) output.addAudioTrack(audioSource);
      await this.step(output.start(), 'khởi tạo file xuất');

      if (audioSource) {
        for (const segment of audioSegments(duration)) {
          assertActive(this.signal);
          const mixed = await mixSegment(decoded, segment, this.signal);
          await this.step(audioSource.add(mixed), 'mã hóa âm thanh');
          this.report(0.03 + 0.09 * Math.min(1, (segment.offset + segment.length / SAMPLE_RATE) / duration));
        }
        audioSource.close();
      }
      decoded.length = 0;

      this.onBuffering?.('');
      this.report(0.12, true);
      let frameIndex = 0;
      for (const batch of frameBatches(duration, provider.start, provider.duration)) {
        const iterator = provider.frames(batch);
        try {
          for (const plan of batch) {
            assertActive(this.signal);
            const entry = await this.step(iterator.next(), 'giải mã khung hình');
            if (entry.done || !entry.value?.canvas) {
              throw new Error('Video thiếu khung hình tại ' + plan.sourceTime.toFixed(2) + ' giây. Không lưu file bị lỗi.');
            }
            ctx.clearRect(0, 0, width, height);
            drawCover(ctx, entry.value.canvas, width, height);
            // Crucial: a frame is committed at index / 30, not performance.now().
            // Wait indefinitely within a bounded step for decoder/encoder backpressure.
            await this.step(videoSource.add(plan.timestamp, plan.duration), 'mã hóa khung hình');
            frameIndex++;
            const now = performance.now();
            if (preview && (now - this.lastPreview >= 200 || frameIndex === totalFrames)) {
              this.lastPreview = now;
              preview.drawImage(encodeCanvas, 0, 0);
            }
            this.report(0.12 + 0.84 * frameIndex / totalFrames);
            // Give the UI a turn during fast encodes; never change frame timestamps.
            if (frameIndex % 15 === 0) await this.step(new Promise(resolve => setTimeout(resolve, 0)), 'cập nhật tiến độ');
          }
        } finally {
          if (!this.signal.aborted) await this.step(iterator.return?.(), 'đóng lượt giải mã');
          else Promise.resolve(iterator.return?.()).catch(() => {});
        }
      }
      if (frameIndex !== totalFrames) throw new Error('Số khung hình xuất không khớp timeline.');
      videoSource.close();
      this.onBuffering?.('Đang hoàn tất file video…');
      this.report(0.97, true);
      await this.step(output.finalize(), 'hoàn tất file', LOAD_TIMEOUT);
      assertActive(this.signal);
      if (!output.target.buffer?.byteLength) throw new Error('File video rỗng. Vui lòng thử lại.');
      const result = new Blob([output.target.buffer], { type: codecs.mime });
      this.phase = 'closed';
      this.onBuffering?.('');
      this.report(1, true);
      this.onComplete?.(URL.createObjectURL(result), codecs.mime);
    } catch (error) {
      if (this.signal.aborted) return;
      this.phase = 'closed';
      console.error('StableVideoExport:', error);
      throw error;
    } finally {
      this.release();
    }
  }

  release() {
    if (this.output && !['finalized', 'canceled'].includes(this.output.state)) {
      Promise.resolve(this.output.cancel()).catch(() => {});
    }
    this.output = null;
    this.input?.dispose();
    this.input = null;
    if (this.nativeVideo) {
      this.nativeVideo.pause();
      this.nativeVideo.removeAttribute('src');
      this.nativeVideo.load();
      this.nativeVideo = null;
    }
    if (this.nativeUrl) URL.revokeObjectURL(this.nativeUrl);
    this.nativeUrl = null;
    this.mixer?.pause();
  }

  cancel() {
    if (this.phase === 'closed') return;
    this.phase = 'closed';
    this.abortController.abort();
    this.release();
    this.onBuffering?.('');
    this.onCancel?.();
  }
}
