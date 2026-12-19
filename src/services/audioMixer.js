// src/services/audioMixer.js
import { boundedPlayback, waitForPlayable } from './videoSyncSession.js';

export class AudioMixer {
  constructor() {
    this.audioCtx = null;
    this.dest = null;
    this.voiceAudio = null;
    this.bgmAudio = null;
    this.voiceGain = null;
    this.bgmGain = null;
  }

  init() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    this.audioCtx = new AudioContextClass();
    this.dest = this.audioCtx.createMediaStreamDestination();
  }

  setup(voiceSrc, bgmSrc, bgmVolume = 0.4, voiceVolume = 1.0, isPreview = false) {
    if (!this.audioCtx) this.init();

    // Voice setup
    if (voiceSrc) {
      this.voiceAudio = new Audio(voiceSrc);
      this.voiceAudio.preload = 'metadata';
      const voiceSource = this.audioCtx.createMediaElementSource(this.voiceAudio);
      this.voiceGain = this.audioCtx.createGain();
      this.voiceGain.gain.value = voiceVolume;

      voiceSource.connect(this.voiceGain);
      this.voiceGain.connect(this.dest);

      if (isPreview) {
        this.voiceGain.connect(this.audioCtx.destination);
      }
    }

    // BGM setup
    if (bgmSrc) {
      this.bgmAudio = new Audio(bgmSrc);
      this.bgmAudio.loop = true;
      const bgmSource = this.audioCtx.createMediaElementSource(this.bgmAudio);
      this.bgmGain = this.audioCtx.createGain();
      this.bgmGain.gain.value = bgmVolume;

      bgmSource.connect(this.bgmGain);
      this.bgmGain.connect(this.dest);

      if (isPreview) {
        this.bgmGain.connect(this.audioCtx.destination);
      }
    }

    return this.dest.stream;
  }

  // V19.61: prepare both audio tracks before the first moving video frame.
  async prepareVideoPlayback(signal) {
    const tasks = [];
    for (const audio of [this.voiceAudio, this.bgmAudio]) {
      if (!audio) continue;
      audio.preload = 'auto';
      tasks.push(waitForPlayable(audio, signal));
    }
    if (this.audioCtx?.state === 'suspended') tasks.push(boundedPlayback(this.audioCtx.resume(), signal));
    await Promise.all(tasks);
  }

  pause() {
    this.voiceAudio?.pause();
    this.bgmAudio?.pause();
  }

  async resume() {
    if (this.audioCtx?.state === 'suspended') await this.audioCtx.resume();
    if (!this.audioCtx || this.audioCtx.state === 'closed') return;
    const tasks = [];
    if (this.voiceAudio && !this.voiceAudio.ended &&
        !(Number.isFinite(this.voiceAudio.duration) && this.voiceAudio.currentTime >= this.voiceAudio.duration)) {
      tasks.push(this.voiceAudio.play());
    }
    if (this.bgmAudio) tasks.push(this.bgmAudio.play());
    await Promise.all(tasks);
  }

  async seekVideoPlayback(seconds, signal) {
    const tasks = [];
    for (const [audio, loop] of [[this.voiceAudio, false], [this.bgmAudio, true]]) {
      if (!audio) continue;
      const duration = audio.duration;
      if (!Number.isFinite(duration) || duration <= 0) continue;
      audio.currentTime = loop ? seconds % duration : Math.min(seconds, duration);
      // Ended voice stays silent; only tracks still in range need to load a frame.
      if (loop || seconds < duration) tasks.push(waitForPlayable(audio, signal));
    }
    await Promise.all(tasks);
  }

  async play() {
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      await this.audioCtx.resume();
    }
    // V19.48 START VOICE + BGM TOGETHER
    // Hai track khởi động cùng thời điểm, không đợi track trước play xong.
    const tasks = [];
    if (this.voiceAudio) tasks.push(this.voiceAudio.play());
    if (this.bgmAudio) tasks.push(this.bgmAudio.play());
    await Promise.all(tasks);
  }

  stop() {
    if (this.voiceAudio) {
      this.voiceAudio.pause();
      this.voiceAudio.currentTime = 0;
    }
    if (this.bgmAudio) {
      this.bgmAudio.pause();
      this.bgmAudio.currentTime = 0;
    }
    if (this.audioCtx && this.audioCtx.state !== 'closed') {
      this.audioCtx.close();
      this.audioCtx = null;
    }
  }

  // Đo thời lượng chuẩn của Voice (hỗ trợ cả trường hợp load bất đồng bộ)
  getVoiceDuration() {
    return new Promise((resolve) => {
      if (!this.voiceAudio) return resolve(0);

      // Nếu đã sẵn sàng
      if (!isNaN(this.voiceAudio.duration) && isFinite(this.voiceAudio.duration) && this.voiceAudio.duration > 0) {
        return resolve(this.voiceAudio.duration);
      }

      // Đợi sự kiện loadedmetadata
      const onLoaded = () => {
        cleanup();
        resolve(this.voiceAudio.duration || 0);
      };

      const onError = () => {
        cleanup();
        resolve(0);
      };

      const cleanup = () => {
        this.voiceAudio.removeEventListener('loadedmetadata', onLoaded);
        this.voiceAudio.removeEventListener('error', onError);
      };

      this.voiceAudio.addEventListener('loadedmetadata', onLoaded);
      this.voiceAudio.addEventListener('error', onError);

      // Timeout dự phòng sau 3s nếu file lỗi
      setTimeout(() => {
        cleanup();
        resolve(this.voiceAudio.duration || 0);
      }, 3000);
    });
  }
}