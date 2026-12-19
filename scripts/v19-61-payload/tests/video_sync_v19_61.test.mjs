import test from 'node:test';
import assert from 'node:assert/strict';
import { ActiveVideoClock, VideoSyncSession, boundedPlayback, waitForPlayable } from '../src/services/videoSyncSession.js';
import { AudioMixer } from '../src/services/audioMixer.js';

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
class FakeVideo extends EventTarget {
  constructor(ready = 4) {
    super();
    this.readyState = ready;
    this.paused = true;
    this.seeking = false;
    this.duration = 1.2;
    this.style = {};
    this.count = 0;
    this.seeks = [];
    this._time = 0;
    this.callbacks = new Map();
    this.id = 0;
  }
  get currentTime() { return this._time; }
  set currentTime(v) { this._time = v; this.seeks.push(v); }
  setAttribute() {}
  removeAttribute() {}
  load() {}
  remove() { this.removed = true; }
  async play() { this.paused = false; }
  pause() { this.paused = true; }
  getVideoPlaybackQuality() { return {totalVideoFrames:this.count,droppedVideoFrames:0}; }
  requestVideoFrameCallback(fn) { const id=++this.id;this.callbacks.set(id,fn);return id; }
  cancelVideoFrameCallback(id) { this.callbacks.delete(id); }
  frame(value, now = performance.now()) {
    this._time = value; this.count++;
    const callbacks = [...this.callbacks.values()];this.callbacks.clear();
    for (const cb of callbacks) cb(now,{mediaTime:value,presentedFrames:this.count});
  }
}
class FakeRecorder {
  static isTypeSupported() { return true; }
  constructor() { this.state='inactive';this.mimeType='video/mp4';this.events=[]; }
  start() { this.events.push('start');this.state='recording'; }
  pause() { this.events.push('pause');this.state='paused'; }
  resume() { this.events.push('resume');this.state='recording'; }
  stop() {
    this.events.push('stop');this.state='inactive';
    queueMicrotask(()=>{
      this.ondataavailable?.({data:new Blob(['test data'],{type:'video/mp4'})});
      this.onstop?.();
    });
  }
}
function setup(options={}) {
  const video=new FakeVideo(options.ready??4);
  const doc=new EventTarget();
  doc.hidden=false;
  doc.createElement=()=>video;
  doc.body={appendChild(){}};
  globalThis.document=doc;
  globalThis.MediaRecorder=FakeRecorder;
  const events=[];
  const track={readyState:'live',requests:0,requestFrame(){this.requests++},stop(){this.readyState='ended'}};
  const mixer={
    async prepareVideoPlayback(){events.push('audio-ready')},
    async play(){events.push('play');this.paused=false},
    pause(){events.push('pause');this.paused=true},
    async resume(){events.push('resume');this.paused=false},
    async seekVideoPlayback(seconds){events.push('audio-seek:'+seconds)},
    stop(){events.push('stop');this.paused=true},
  };
  const session=new VideoSyncSession({
    canvas:{captureStream:()=>({getVideoTracks:()=>[track],addTrack(){}})},
    mixer, audioStream:{getAudioTracks:()=>[]},src:'blob:video',totalDuration:10,
    recording:options.recording??false,
    drawFrame:()=>events.push('frame'),
    onStarted:()=>events.push('started'),
    onProgress:p=>events.push('progress:'+p),
    onBuffering:m=>events.push(m?'buffering':'recovered'),
    onPreviewEnd:()=>events.push('preview-end'),
    onComplete:(url,mime)=>{events.push('complete:'+mime);URL.revokeObjectURL(url);},
    onCancel:()=>events.push('cancel'),
    onError:err=>events.push('error:'+err.message),
  });
  // Keep tests deterministic; drive the watchdog/frame callbacks ourselves.
  const start=async()=>{await session.start();clearInterval(session.timer);session.timer=null;};
  return {session,video,doc,track,mixer,events,start};
}

test('active clock excludes buffering and resumes without drift',()=>{
  const clock=new ActiveVideoClock();clock.resume(100);clock.pause(400);
  assert.equal(clock.read(1300),300);clock.resume(1500);assert.equal(clock.read(1700),500);
  clock.pause(1700);clock.pause(2000);assert.equal(clock.read(2500),500);
});
test('readiness waits for a usable frame; cancellation rejects',async()=>{
  const video=new FakeVideo(1);const abort=new AbortController();
  let ready=false;const p=waitForPlayable(video,abort.signal,1000).then(()=>ready=true);
  await Promise.resolve();assert.equal(ready,false);
  video.readyState=2;video.dispatchEvent(new Event('loadeddata'));await p;assert.equal(ready,true);
  video.readyState=1;const canceled=waitForPlayable(video,abort.signal,1000);
  abort.abort();await assert.rejects(canceled,/hủy/);
});
test('preview decodes before audio plays and does not seek during ordinary playback',async()=>{
  const h=setup();await h.start();
  try{
    assert(h.events.indexOf('frame')<h.events.indexOf('play'));
    assert(h.events.indexOf('audio-ready')<h.events.indexOf('play'));
    assert.equal(h.video.loop,true);
    const t=performance.now();
    for(let i=0;i<40;i++) h.video.frame((i/30)%1.2,t+i*33.33);
    assert.equal(h.video.seeks.length,0);
    assert(h.events.filter(x=>x==='frame').length>=38);
  }finally{h.session.cancel()}
});
test('export waits and pauses both recorder and mixer while the decoder buffers',async()=>{
  const h=setup({recording:true});await h.start();
  try{
    h.video.dispatchEvent(new Event('waiting'));
    assert.equal(h.session.phase,'buffering');assert.equal(h.mixer.paused,true);
    assert.equal(h.session.recorder.state,'paused');
    const elapsed=h.session.clock.read(performance.now());
    assert.equal(h.session.clock.read(performance.now()+1000),elapsed);
    h.video.frame(.04);
    assert.equal(h.session.phase,'playing');assert.equal(h.mixer.paused,false);
    assert.deepEqual(h.session.recorder.events,['start','pause','resume']);
    assert(h.track.requests>=2);
  }finally{h.session.cancel()}
});
test('preview waits for frame rather than continuing sound through decoder starvation',async()=>{
  const h=setup();await h.start();
  try{
    h.session.lastFrameAt=performance.now()-1000;h.session.tick();
    assert.equal(h.session.phase,'buffering');assert.equal(h.mixer.paused,true);
    h.video.frame(.04);
    assert.equal(h.session.phase,'playing');assert.equal(h.mixer.paused,false);
  }finally{h.session.cancel()}
});
test('unreported recording frame starvation fails, never publishes frozen file',async()=>{
  const h=setup({recording:true});await h.start();
  h.session.lastFrameAt=performance.now()-1000;h.session.tick();await Promise.resolve();
  assert.equal(h.session.phase,'closed');assert.equal(h.track.readyState,'ended');
  assert(h.events.some(x=>x.startsWith('error:')));assert(!h.events.some(x=>x.startsWith('complete:')));
});
test('long unexpected gap on next frame also rejects recording',async()=>{
  const h=setup({recording:true});await h.start();
  h.video.frame(.7,h.session.lastFrameAt+400);
  assert.equal(h.session.phase,'closed');assert(h.events.some(x=>x.startsWith('error:')));
});
test('background tab pauses video/audio/recording; foreground resumes on decoded frame',async()=>{
  const h=setup({recording:true});await h.start();
  try{
    h.doc.hidden=true;h.doc.dispatchEvent(new Event('visibilitychange'));
    assert.equal(h.video.paused,true);assert.equal(h.mixer.paused,true);
    assert.equal(h.session.recorder.state,'paused');
    h.doc.hidden=false;h.doc.dispatchEvent(new Event('visibilitychange'));
    await Promise.resolve();assert.equal(h.video.paused,false);
    assert.equal(h.mixer.paused,true);
    h.video.frame(.04);assert.equal(h.session.recorder.state,'recording');assert.equal(h.mixer.paused,false);
  }finally{h.session.cancel()}
});
test('correct loop/frame pacing: 60 fps sources draw ~30 frames/s without repeated seeks',async()=>{
  const h=setup();await h.start();
  try{
    const t=performance.now();
    for(let i=0;i<60;i++) h.video.frame(i/60,t+i*(1000/60));
    const draws=h.events.filter(x=>x==='frame').length;
    assert(draws>=29&&draws<=33,`draws ${draws}`);
    assert.equal(h.video.seeks.length,0);
  }finally{h.session.cancel()}
});
test('explicit seek coalesces drag events and aligns video loop/audio clock',async()=>{
  const h=setup();await h.start();
  try{
    h.session.seek(1.8);h.session.seek(2.7);await wait(150);
    assert.equal(h.video.seeks.length,1);
    assert(Math.abs(h.video.seeks[0]-.3)<1e-6);
    assert(h.events.includes('audio-seek:2.7'));
    assert.equal(h.session.phase,'playing');
    assert(h.session.clock.read(performance.now())>=2700);
  }finally{h.session.cancel()}
});
test('recorder completion releases capture track and reports real MIME format once',async()=>{
  const h=setup({recording:true});await h.start();
  h.session.finish();await Promise.resolve();
  assert.equal(h.session.phase,'closed');assert.equal(h.track.readyState,'ended');
  assert.equal(h.events.filter(x=>x==='complete:video/mp4').length,1);
  assert.equal(h.video.removed,true);
});
test('cancel cleans up decoder/frame callback/track and does not return partial recording',async()=>{
  const h=setup({recording:true});await h.start();
  h.session.cancel();h.session.cancel();await Promise.resolve();
  assert.equal(h.session.phase,'closed');assert.equal(h.track.readyState,'ended');
  assert.equal(h.video.callbacks.size,0);assert.equal(h.video.removed,true);
  assert.equal(h.events.filter(x=>x==='cancel').length,1);
  assert(!h.events.some(x=>x.startsWith('complete:')));
});
test('cancel during media preparation does not restart audio or recording',async()=>{
  const h=setup({ready:1,recording:true});
  const p=h.session.start();h.session.cancel();await p;
  assert(!h.events.includes('play'));assert.equal(h.session.phase,'closed');
});
test('unexpected recorder stop fails without publishing output',async()=>{
  const h=setup({recording:true});await h.start();h.session.recorder.stop();await Promise.resolve();await Promise.resolve();
  assert.equal(h.session.phase,'closed');assert(h.events.some(x=>x.startsWith('error:')));
  assert(!h.events.some(x=>x.startsWith('complete:')));
});
test('resume does not replay an ended voice while BGM continues',async()=>{
  const mixer=new AudioMixer();mixer.audioCtx={state:'running'};
  let voicePlays=0,bgmPlays=0;
  mixer.voiceAudio={ended:true,duration:4,currentTime:4,play(){voicePlays++;return Promise.resolve()}};
  mixer.bgmAudio={play(){bgmPlays++;return Promise.resolve()}};
  await mixer.resume();assert.equal(voicePlays,0);assert.equal(bgmPlays,1);
});

test('startup promise timeout and cancellation are bounded',async()=>{
  await assert.rejects(boundedPlayback(new Promise(()=>{}),null,5),/chưa sẵn sàng/);
  const abort=new AbortController();
  const p=boundedPlayback(new Promise(()=>{}),abort.signal,1000);
  abort.abort();await assert.rejects(p,/hủy/);
});
