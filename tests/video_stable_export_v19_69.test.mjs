import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { frameBatches, framePlan, outputFrameCount, audioSegments, mixerTracks,
  selectExportCodecs, awaitExportStep, StableVideoExport } from '../src/services/stableVideoExport.js';

test('30fps timeline is fixed and exactly 3.2 seconds despite decoder delays', () => {
  const frames=[...frameBatches(3.2,0,1.5)].flat();
  assert.equal(frames.length,96);
  for(let i=0;i<frames.length;i++) {
    assert.equal(frames[i].timestamp,i/30);
    assert(frames[i].sourceTime>=0 && frames[i].sourceTime<1.5);
    if(i) assert(Math.abs(frames[i].timestamp-frames[i-1].timestamp-1/30)<1e-9);
  }
  assert(Math.abs(frames.at(-1).timestamp+frames.at(-1).duration-3.2)<1e-9);
  assert.equal(frames[45].sourceTime,0);
  assert.equal(frames[90].sourceTime,0);
});

test('non-integer duration has a precise last frame rather than extending audio',()=>{
  const duration=2.019;
  const frames=[...frameBatches(duration,0.25,.71)].flat();
  assert.equal(frames.length,61);
  assert(Math.abs(frames.at(-1).timestamp+frames.at(-1).duration-duration)<1e-9);
  assert(frames.at(-1).duration>0&&frames.at(-1).duration<1/30);
  assert(frames.every(f=>f.sourceTime>=.25&&f.sourceTime<.96));
});

test('every source batch is monotonic and never seeks past source end',()=>{
  for(const batch of frameBatches(7.137,.045,1.037)) {
    assert(batch.every((f,i)=>i===0||f.sourceTime>=batch[i-1].sourceTime));
    assert(batch.every(f=>f.loop===batch[0].loop));
    assert(batch.every(f=>f.sourceTime<1.082));
  }
  assert.equal(framePlan(3,1,0,.1).sourceTime,0);
  assert.equal(outputFrameCount(.1),3);
  assert.throws(()=>outputFrameCount(NaN),/Thời lượng/);
  assert.throws(()=>[...frameBatches(1,0,0)],/thời lượng/);
});

test('offline voice is non-looping and music loops at the exact UI gains',()=>{
  const tracks=mixerTracks({voiceAudio:{src:'blob:voice'},voiceGain:{gain:{value:.8}},
    bgmAudio:{src:'blob:bgm'},bgmGain:{gain:{value:.3}}});
  assert.deepEqual(tracks.map(({src,gain,loop})=>({src,gain,loop})),[
    {src:'blob:voice',gain:.8,loop:false},{src:'blob:bgm',gain:.3,loop:true}]);
  assert.deepEqual(mixerTracks({voiceAudio:{src:'blob:silent'},voiceGain:{gain:{value:0}}}),[]);
});

test('audio segments span the entire timeline in contiguous 48kHz sample ranges',()=>{
  const duration=25.12345;
  const segments=[...audioSegments(duration)];
  assert.equal(segments.length,3);
  assert.equal(segments[0].length,480000);
  assert.equal(segments[1].offset,10);
  assert.equal(segments[2].offset,20);
  assert.equal(segments.reduce((sum,s)=>sum+s.length,0),Math.round(duration*48000));
});

test('prefer MP4 H264/AAC; use correct WebM format on unsupported AAC',async()=>{
  const api={canEncodeVideo:async()=>true,canEncodeAudio:async codec=>codec==='aac'};
  assert.deepEqual(await selectExportCodecs(api,720,1280,true),{video:'avc',audio:'aac',mime:'video/mp4'});
  api.canEncodeAudio=async codec=>codec==='opus';
  assert.deepEqual(await selectExportCodecs(api,720,1280,true),{video:'vp8',audio:'opus',mime:'video/webm'});
  assert.equal((await selectExportCodecs(api,720,1280,false)).mime,'video/mp4');
  api.canEncodeVideo=async()=>false;
  await assert.rejects(selectExportCodecs(api,720,1280,true),/không hỗ trợ/);
});

test('encoder backpressure may delay a frame without changing its output timestamp',async()=>{
  const f=framePlan(10,2,0,1);
  const signal=new AbortController().signal;
  const encoded=await awaitExportStep(new Promise(resolve=>setTimeout(()=>resolve(f.timestamp),320)),signal,2000);
  assert.equal(encoded,10/30);
  assert(Math.abs(f.duration-1/30)<1e-9);
});

test('stalled APIs time out and cancellation does not wait indefinitely',async()=>{
  await assert.rejects(awaitExportStep(new Promise(()=>{}),null,5,'kiểm tra'),/kiểm tra/);
  const controller=new AbortController();
  const p=awaitExportStep(new Promise(()=>{}),controller.signal,10000);
  controller.abort();
  await assert.rejects(p,{name:'AbortError'});
});

test('cancellation releases state once and never completes a partial export',()=>{
  let canceled=0,completed=0,paused=0;
  const session=new StableVideoExport({mixer:{pause(){paused++}},onCancel:()=>canceled++,onComplete:()=>completed++});
  session.cancel();session.cancel();
  assert.equal(canceled,1);assert.equal(completed,0);assert.equal(paused,1);
  assert.equal(session.signal.aborted,true);assert.equal(session.phase,'closed');
});

test('real renderer uses offline export only for video input and preserves preview/slideshow + original filenames',()=>{
  const renderer=fs.readFileSync(new URL('../src/services/videoRenderer.js',import.meta.url),'utf8');
  const preview=renderer.slice(renderer.indexOf('async startPreview('),renderer.indexOf('async startRender('));
  const render=renderer.slice(renderer.indexOf('async startRender('));
  assert.match(preview,/startSyncedVideo\([\s\S]*?recording: false/);
  assert.match(render,/if \(isVideoInput\) \{[\s\S]*?new StableVideoExport\([\s\S]*?await session\.start\(\);\s*return;/);
  assert.match(render,/preloadImages\(/);assert.match(render,/new MediaRecorder\(/);
  const page=fs.readFileSync(new URL('../src/pages/VideoCreator.jsx',import.meta.url),'utf8');
  assert.match(page,/videoDownloadName\(sourceName, mimeType\)/);
  assert.match(page,/if \(isVideoInput\) setVideoExportError\(err\.message/);
  assert.match(page,/videoExportError && !rendering/);
});

test('when native AAC is unavailable, enable the lazy AAC extension before falling back to WebM',async()=>{
  let registered=false;
  const api={canEncodeVideo:async()=>true,canEncodeAudio:async codec=>codec==='opus'||registered};
  const selected=await selectExportCodecs(api,720,1280,true,null,async()=>{registered=true});
  assert(registered);assert.equal(selected.mime,'video/mp4');
});
