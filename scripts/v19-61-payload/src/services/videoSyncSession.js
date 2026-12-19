// V19.61 — one playback/recording controller for VIDEO input (not image slides).
// Decode first, draw only fresh frames, and keep the recorder + mixer on the same clock.
const FRAME_GAP_MS = 280;
const RECOVERY_LIMIT_MS = 8000;
const PROGRESS_INTERVAL_MS = 100;
const READY_LIMIT_MS = 15000;

export function boundedPlayback(promise, signal, timeout = READY_LIMIT_MS) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let timer;
    const complete = (error, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      if (error) reject(error); else resolve(value);
    };
    const abort = () => complete(new Error('Đã hủy chuẩn bị video.'));
    signal?.addEventListener('abort', abort, { once: true });
    timer = setTimeout(() => complete(new Error('Bộ phát chưa sẵn sàng. Vui lòng mở tab và thử lại.')), timeout);
    Promise.resolve(promise).then(value => complete(null, value), error => complete(error));
    if (signal?.aborted) abort();
  });
}

export function waitForPlayable(media, signal, timeout = READY_LIMIT_MS) {
  return new Promise((resolve, reject) => {
    let timer;
    let settled = false;
    const cleanup = () => {
      clearTimeout(timer);
      for (const event of ['loadeddata', 'canplay', 'seeked', 'error']) {
        media.removeEventListener(event, check);
      }
      signal?.removeEventListener('abort', check);
    };
    function check() {
      if (settled) return;
      const error = signal?.aborted ? new Error('Đã hủy chuẩn bị video.')
        : media.error ? new Error('Không thể giải mã tư liệu. Hãy thử MP4 (H.264).')
          : null;
      if (error || (media.readyState >= 2 && !media.seeking)) {
        settled = true;
        cleanup();
        if (error) reject(error); else resolve();
      }
    }
    for (const event of ['loadeddata', 'canplay', 'seeked', 'error']) {
      media.addEventListener(event, check);
    }
    signal?.addEventListener('abort', check, { once: true });
    timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Tư liệu hoặc âm thanh chưa tải xong. Vui lòng thử lại.'));
    }, timeout);
    check();
  });
}

// Separate active time from elapsed wall time: buffering and hidden-tab pauses
// cannot move the progress bar or extend the recorded voice.
export class ActiveVideoClock {
  constructor() { this.total = 0; this.from = null; }
  resume(now) { if (this.from === null) this.from = now; }
  pause(now) {
    if (this.from !== null) {
      this.total += Math.max(0, now - this.from);
      this.from = null;
    }
  }
  read(now) { return this.total + (this.from === null ? 0 : Math.max(0, now - this.from)); }
}

function recorderOptions() {
  const formats = ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4',
    'video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9', 'video/webm'];
  const mimeType = formats.find(type => MediaRecorder.isTypeSupported(type));
  return { ...(mimeType ? { mimeType } : {}), videoBitsPerSecond: 5000000 };
}

export class VideoSyncSession {
  constructor({ canvas, src, drawFrame, mixer, audioStream, totalDuration,
    recording = false, onStarted, onProgress, onBuffering, onPreviewEnd,
    onComplete, onCancel, onError }) {
    Object.assign(this, { canvas, src, drawFrame, mixer, audioStream, recording,
      onStarted, onProgress, onBuffering, onPreviewEnd, onComplete, onCancel, onError });
    this.durationMs = Math.max(0.1, Number(totalDuration) || 6) * 1000;
    this.clock = new ActiveVideoClock();
    this.abortController = new AbortController();
    this.phase = 'preparing';
    this.chunks = [];
    this.frameId = null;
    this.timer = null;
    this.lastFrameAt = -Infinity;
    this.lastDrawTime = NaN;
    this.lastMediaTime = NaN;
    this.lastPresentedFrames = null;
    this.lastProgressAt = -Infinity;
    this.recoveryAt = null;
    this.visibleRecovery = false;
    this.seekVersion = 0;
    this.seekTimer = null;
    this.playPending = null;
    this.listeners = [];
  }

  listen(target, event, handler) {
    target.addEventListener(event, handler);
    this.listeners.push(() => target.removeEventListener(event, handler));
  }

  makeVideo() {
    const video = document.createElement('video');
    video.crossOrigin = 'anonymous';
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.loop = true;
    video.playbackRate = 1;
    video.setAttribute('aria-hidden', 'true');
    // A tiny, attached element keeps the native video compositor/decoder active.
    // It never competes with the visible preview or captures input.
    Object.assign(video.style, {
      position: 'fixed', left: '0', top: '0', width: '2px', height: '2px',
      opacity: '0.01', pointerEvents: 'none', zIndex: '-1',
    });
    document.body.appendChild(video);
    this.video = video;
    video.src = this.src;
    return video;
  }

  makeRecorder() {
    if (!this.canvas.captureStream || typeof MediaRecorder === 'undefined') {
      throw new Error('Trình duyệt chưa hỗ trợ xuất video. Hãy thử Chrome hoặc Edge.');
    }
    let stream = this.canvas.captureStream(0);
    let track = stream.getVideoTracks()[0];
    this.manualCapture = typeof track?.requestFrame === 'function';
    if (!this.manualCapture) {
      track?.stop();
      stream = this.canvas.captureStream(30);
      track = stream.getVideoTracks()[0];
    }
    if (!track) throw new Error('Không tạo được luồng khung hình xuất.');
    this.captureTrack = track;
    for (const audio of this.audioStream?.getAudioTracks() || []) stream.addTrack(audio);
    const recorder = new MediaRecorder(stream, recorderOptions());
    this.recorder = recorder;
    recorder.ondataavailable = event => {
      if (this.phase !== 'closed' && event.data?.size) this.chunks.push(event.data);
    };
    recorder.onerror = event => this.fail(event.error || new Error('Bộ mã hóa video gặp lỗi.'));
    recorder.onstop = () => {
      if (this.phase !== 'finishing') {
        if (this.phase !== 'closed') this.fail(new Error('Bộ mã hóa đã dừng bất ngờ.'));
        return;
      }
      clearTimeout(this.finishTimer);
      this.releaseTrack();
      if (!this.chunks.length) {
        this.fail(new Error('Video xuất không có dữ liệu. Vui lòng thử lại.'));
        return;
      }
      const mimeType = (recorder.mimeType || this.chunks[0].type || 'video/webm').split(';')[0];
      const blob = new Blob(this.chunks, { type: mimeType });
      this.chunks = [];
      this.phase = 'closed';
      this.onComplete?.(URL.createObjectURL(blob), mimeType);
    };
  }

  capture() {
    if (this.manualCapture && this.captureTrack?.readyState === 'live') {
      this.captureTrack.requestFrame();
    }
  }

  paint() {
    this.drawFrame(this.video);
    this.capture();
  }

  // RVFC is the primary signal. A fallback uses the actual presented-frame
  // counter where available, never blindly treats a ticking currentTime as a frame.
  frameCounter() {
    const q = this.video.getVideoPlaybackQuality?.();
    return q && Number.isFinite(q.totalVideoFrames) && Number.isFinite(q.droppedVideoFrames)
      ? Math.max(0, q.totalVideoFrames - q.droppedVideoFrames) : null;
  }

  observeFrame(now, mediaTime, counter = null, fromCallback = false) {
    if (this.phase === 'closed' || this.phase === 'finishing' || this.phase === 'seeking' || this.video.readyState < 2
      || this.video.seeking || !Number.isFinite(mediaTime)) return;
    // The counter from RVFC is not interchangeable with getVideoPlaybackQuality.
    // Dedupe by media time; a callback for a looped single-frame clip is still fresh.
    const sameTime = Number.isFinite(this.lastMediaTime) &&
      Math.abs(mediaTime - this.lastMediaTime) < 0.0005;
    if (sameTime && !fromCallback) return;
    if (this.recording && this.phase === 'playing' && now - this.lastFrameAt >= FRAME_GAP_MS) {
      this.fail(new Error('Khung hình xuất bị ngắt quãng. Đã dừng để không lưu video đứng hình. Hãy thử lại hoặc giảm độ phân giải video đầu vào.'));
      return;
    }
    this.lastPresentedFrames = counter ?? this.lastPresentedFrames;
    this.lastMediaTime = mediaTime;
    this.lastFrameAt = now;
    const delta = mediaTime - this.lastDrawTime;
    // Limit >30fps inputs without wall-clock jitter dropping normal 24/25/30fps.
    // Negative delta means natural loop: paint the first new frame immediately.
    if (!Number.isFinite(this.lastDrawTime) || delta < 0 || delta >= 0.032
      || this.phase === 'buffering') {
      this.paint();
      this.lastDrawTime = mediaTime;
    }
    if (this.phase === 'buffering' && !document.hidden) {
      this.resumeFromFrame(now);
    }
  }

  scheduleFrame() {
    if (!this.useRVFC || this.phase === 'closed' || this.phase === 'finishing') return;
    this.frameId = this.video.requestVideoFrameCallback((now, metadata) => {
      this.frameId = null;
      try {
        if (this.phase !== 'closed' && this.phase !== 'finishing') {
          this.observeFrame(now, metadata.mediaTime, this.frameCounter(), true);
          this.scheduleFrame();
        }
      } catch (error) { this.fail(error); }
    });
  }

  // Pause both audio tracks and the recorder without resetting audio currentTime.
  buffer(reason, now = performance.now()) {
    if (this.phase !== 'playing' && this.phase !== 'buffering') return;
    if (this.phase === 'playing') {
      this.clock.pause(now);
      this.phase = 'buffering';
      this.recoveryAt = now;
      this.mixer.pause();
      if (this.recorder?.state === 'recording') this.recorder.pause();
    }
    this.onBuffering?.(reason);
  }

  resumeFromFrame(now) {
    if (this.phase !== 'buffering' || document.hidden) return;
    try {
      if (this.recorder?.state === 'paused') {
        this.recorder.resume();
        this.capture();
      }
      this.phase = 'playing';
      this.recoveryAt = null;
      this.visibleRecovery = false;
      this.clock.resume(now);
      this.onBuffering?.('');
      // resume() will not replay a voice track that has already ended.
      Promise.resolve(this.mixer.resume()).catch(error => {
        if (this.phase !== 'closed' && this.phase !== 'finishing') this.fail(error);
      });
    } catch (error) { this.fail(error); }
  }

  playVideo() {
    if (this.playPending) return this.playPending;
    this.playPending = boundedPlayback(this.video.play(), this.abortController.signal).finally(() => {
      this.playPending = null;
    });
    return this.playPending;
  }

  onVisibility() {
    if (this.phase !== 'playing' && this.phase !== 'buffering') return;
    if (document.hidden) {
      if (!this.visibleRecovery) {
        this.buffer('Đang tạm dừng đồng bộ — mở lại tab để tiếp tục.');
        this.visibleRecovery = true;
        this.video.pause();
      }
    } else if (this.visibleRecovery) {
      this.recoveryAt = performance.now();
      this.playVideo().catch(error => {
        if (this.phase !== 'closed' && this.phase !== 'finishing') this.fail(error);
      });
    }
  }

  tick() {
    if (this.phase !== 'playing' && this.phase !== 'buffering') return;
    const now = performance.now();
    try {
      if (document.hidden) { this.onVisibility(); return; }
      const counter = this.frameCounter();
      const since = now - this.lastFrameAt;
      // RVFC can be delayed for an offscreen decoder. Fall back only on
      // a real presented-frame advance (or legacy browsers without RVFC/counter).
      if (this.video.readyState >= 2 && !this.video.seeking && !this.video.paused &&
          (!this.useRVFC || since > 125)) {
        const fresh = counter !== null
          ? counter !== this.lastPresentedFrames
          : !this.useRVFC;
        if (fresh) this.observeFrame(now, Number(this.video.currentTime), counter);
      }
      if (this.phase === 'playing' && now - this.lastFrameAt >= FRAME_GAP_MS) {
        // A gap that wasn't signalled by waiting could already have been
        // written into the recording. Never hand that file back as a success.
        if (this.recording) {
          this.fail(new Error('Bộ giải mã không cung cấp khung hình liên tục. Đã dừng để tránh xuất video đứng hình. Hãy thử video H.264 1080p/30fps hoặc đóng bớt ứng dụng.'));
          return;
        }
        this.buffer('Đang đợi khung hình video…', now);
      }
      if (this.phase === 'buffering') {
        if (now - this.recoveryAt > RECOVERY_LIMIT_MS) {
          this.fail(new Error('Không thể phục hồi khung hình video. Hãy thử lại với tệp MP4 (H.264) hoặc giảm độ phân giải.'));
        }
        return;
      }
      if (this.phase !== 'playing') return;
      const elapsed = this.clock.read(now);
      if (elapsed >= this.durationMs) { this.finish(); return; }
      if (now - this.lastProgressAt >= PROGRESS_INTERVAL_MS) {
        this.lastProgressAt = now;
        this.onProgress?.(Math.min(1, elapsed / this.durationMs));
      }
    } catch (error) { this.fail(error); }
  }

  async start() {
    try {
      if (!this.src || !this.canvas || !this.mixer) throw new Error('Thiếu tư liệu hoặc bộ đồng bộ video.');
      const video = this.makeVideo();
      const signal = this.abortController.signal;
      await Promise.all([waitForPlayable(video, signal), this.mixer.prepareVideoPlayback(signal)]);
      if (signal.aborted) return;
      this.useRVFC = typeof video.requestVideoFrameCallback === 'function';
      this.lastPresentedFrames = this.frameCounter();
      this.paint();
      if (this.recording) this.makeRecorder();

      // Playback starts only after first picture and audio are ready.
      // Native looping replaces all repeated currentTime seeks.
      await this.playVideo();
      if (signal.aborted) return;
      this.lastFrameAt = performance.now();
      this.phase = 'playing';
      this.clock.resume(this.lastFrameAt);
      if (this.recorder) {
        this.recorder.start(1000);
        this.paint();
      }
      const onWaiting = () => {
        try { this.buffer('Đang nạp thêm khung hình video…'); } catch (error) { this.fail(error); }
      };
      this.listen(video, 'waiting', onWaiting);
      this.listen(video, 'stalled', () => {
        if (video.readyState < 2) onWaiting();
      });
      this.listen(video, 'error', () => this.fail(new Error('Lỗi giải mã video đầu vào.')));
      this.listen(document, 'visibilitychange', () => {
        try { this.onVisibility(); } catch (error) { this.fail(error); }
      });
      this.scheduleFrame();
      this.timer = setInterval(() => this.tick(), 33);
      // Start the audio as soon as the native decoder has started, before
      // notifying React; there is no extra preparation between picture and sound.
      const audioStart = boundedPlayback(this.mixer.play(), signal);
      this.onStarted?.();
      await audioStart;
      if (signal.aborted) return;
      this.onVisibility();
    } catch (error) {
      // Startup errors reach the caller's try/catch instead of an unhandled promise.
      if (this.phase === 'closed' || this.abortController.signal.aborted) return;
      this.dispose();
      throw error;
    }
  }

  // Only an explicit scrubber action seeks the native video. Ordinary playback
  // never assigns currentTime. Coalesce drag events into one synchronized seek.
  seek(seconds) {
    if (this.recording || !['playing', 'buffering', 'seeking'].includes(this.phase)) return;
    const target = Math.max(0, Math.min(this.durationMs / 1000, Number(seconds) || 0));
    const version = ++this.seekVersion;
    this.phase = 'seeking';
    this.clock.pause(performance.now());
    this.mixer.pause();
    this.video.pause();
    this.onBuffering?.('Đang tua video…');
    clearTimeout(this.seekTimer);
    this.seekTimer = setTimeout(async () => {
      const isCurrent = () => this.phase === 'seeking' && version === this.seekVersion;
      if (!isCurrent()) return;
      try {
        if (target * 1000 >= this.durationMs) {
          this.clock.total = this.durationMs;
          this.phase = 'playing';
          this.finish();
          return;
        }
        const signal = this.abortController.signal;
        const duration = this.video.duration;
        if (!Number.isFinite(duration) || duration <= 0) throw new Error('Không đọc được thời lượng video.');
        this.video.currentTime = target % duration;
        await Promise.all([waitForPlayable(this.video, signal), this.mixer.seekVideoPlayback(target, signal)]);
        if (!isCurrent()) return;
        this.paint();
        this.lastDrawTime = this.video.currentTime;
        this.lastMediaTime = this.video.currentTime;
        this.lastPresentedFrames = this.frameCounter();
        await this.playVideo();
        if (!isCurrent()) return;
        const now = performance.now();
        this.clock.total = target * 1000;
        this.clock.resume(now);
        this.lastFrameAt = now;
        this.phase = 'playing';
        this.recoveryAt = null;
        this.onProgress?.(target * 1000 / this.durationMs);
        this.onBuffering?.('');
        await this.mixer.resume();
        this.onVisibility();
      } catch (error) { if (isCurrent() || (version === this.seekVersion && this.phase === 'playing')) this.fail(error); }
    }, 90);
  }

  stopMotion() {
    this.abortController.abort();
    this.seekVersion++;
    clearTimeout(this.seekTimer);
    clearInterval(this.timer);
    this.timer = null;
    if (this.frameId != null) {
      try { this.video?.cancelVideoFrameCallback?.(this.frameId); } catch { /* no-op */ }
    }
    this.frameId = null;
    this.listeners.splice(0).forEach(remove => remove());
    if (this.video) {
      this.video.pause();
      this.video.removeAttribute('src');
      this.video.load();
      this.video.remove();
    }
    this.mixer?.pause();
  }

  releaseTrack() {
    this.captureTrack?.stop();
    this.captureTrack = null;
  }

  finish() {
    if (this.phase !== 'playing') return;
    this.phase = 'finishing';
    this.onProgress?.(1);
    if (this.recorder && this.recorder.state !== 'inactive') {
      try {
        this.capture();
        this.recorder.stop();
      } catch (error) { this.fail(error); return; }
      this.stopMotion();
      this.finishTimer = setTimeout(() => this.fail(new Error('Bộ mã hóa không hoàn tất video.')), 10000);
    } else if (!this.recording) {
      this.stopMotion();
      this.phase = 'closed';
      this.onPreviewEnd?.();
    } else {
      this.fail(new Error('Bộ mã hóa dừng trước khi hoàn thành video.'));
    }
  }

  dispose() {
    this.phase = 'closed';
    clearTimeout(this.finishTimer);
    this.stopMotion();
    if (this.recorder) {
      this.recorder.onstop = null;
      this.recorder.ondataavailable = null;
      this.recorder.onerror = null;
      if (this.recorder.state !== 'inactive') {
        try { this.recorder.stop(); } catch { /* already stopped */ }
      }
    }
    this.releaseTrack();
    this.chunks = [];
    this.mixer?.stop();
  }

  fail(error) {
    if (this.phase === 'closed') return;
    this.dispose();
    this.onBuffering?.('');
    this.onError?.(error instanceof Error ? error : new Error(String(error)));
  }

  cancel() {
    if (this.phase === 'closed') return;
    this.dispose();
    this.onBuffering?.('');
    if (this.recording) this.onCancel?.();
  }
}
