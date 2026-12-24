import test from 'node:test';
import assert from 'node:assert/strict';
import { parseVersion, watchAppVersion, isUpdateVisible, getUpdateAction, SNOOZE_INTERVAL } from './versionWatcher.js';

const OLD = 'old-build-123';
const NEW = 'new-build-456';
function fake() {
  let time = 0, serial = 0;
  const timers = new Map();
  const documentRef = new EventTarget();
  documentRef.hidden = false;
  const windowRef = new EventTarget();
  const tick = async ms => {
    const end = time + ms;
    while (true) {
      const due = [...timers].filter(([,t]) => t.at <= end).sort((a,b)=>a[1].at-b[1].at)[0];
      if (!due) break;
      time = due[1].at; timers.delete(due[0]); due[1].fn();
      await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    }
    time = end;
    await Promise.resolve(); await Promise.resolve();
  };
  const opts = {
    documentRef, windowRef, now: () => time,
    setTimer(fn, ms) { const id=++serial; timers.set(id,{fn,at:time+ms}); return id; },
    clearTimer(id) { timers.delete(id); },
  };
  const visibility = hidden => {
    documentRef.hidden = hidden;
    documentRef.dispatchEvent(new Event('visibilitychange'));
  };
  return { opts, tick, visibility, timers, documentRef, windowRef };
}
const json = buildId => ({ ok:true, json:async()=>({schema:1,buildId}) });

test('validate manifest instead of treating old SPA HTML or malformed JSON as update', () => {
  assert.deepEqual(parseVersion({schema:1,buildId:NEW}),{buildId:NEW});
  for (const value of [null, {}, '<html>', {schema:2,buildId:NEW}, {schema:1,buildId:'<script>'}, {schema:1,buildId:17}]) {
    assert.equal(parseVersion(value),null);
  }
});

test('same build stays quiet; next deployment detected in one minute; rollback to current clears notice', async () => {
  const f = fake(); let remote = OLD, calls = 0; const seen = [];
  const stop = watchAppVersion({...f.opts, currentBuildId:OLD,
    onVersion:value=>seen.push(value), fetchImpl:async (url, init)=>{
      calls++; assert.match(url,/^\/version\.json\?t=\d+$/);
      assert.equal(init.cache,'no-store'); assert.equal(init.method,'GET');
      return json(remote);
    }});
  await f.tick(0);
  assert.deepEqual(seen,[null]); assert.equal(calls,1);
  remote=NEW; await f.tick(59_999); assert.equal(calls,1);
  await f.tick(1); assert.deepEqual(seen,[null,{buildId:NEW}]);
  remote=OLD; await f.tick(60_000); assert.equal(seen.at(-1),null);
  stop(); await f.tick(120_000); assert.equal(calls,3);
  assert.equal(f.timers.size,0);
});

test('hidden tab does not poll, returning checks immediately and concurrent focus is deduplicated', async () => {
  const f=fake(); let calls=0; const seen=[];
  f.visibility(true);
  const stop=watchAppVersion({...f.opts,currentBuildId:OLD,onVersion:v=>seen.push(v),fetchImpl:async()=>{calls++;return json(NEW);}});
  await f.tick(3600_000); assert.equal(calls,0);
  f.visibility(false); f.windowRef.dispatchEvent(new Event('focus'));
  await f.tick(0); assert.equal(calls,1); assert.deepEqual(seen,[{buildId:NEW}]);
  f.visibility(true); await f.tick(3600_000); assert.equal(calls,1);
  f.visibility(false); await f.tick(0); assert.equal(calls,2);
  stop(); f.windowRef.dispatchEvent(new Event('focus')); await f.tick(60_000);
  assert.equal(calls,2);
});

test('404/HTML/network failure silently ignored, retry works',async()=>{
  const f=fake(); let calls=0;const seen=[];
  const stop=watchAppVersion({...f.opts,currentBuildId:OLD,onVersion:v=>seen.push(v),fetchImpl:async()=>{
    calls++;
    if(calls===1)return {ok:false};
    if(calls===2)return {ok:true,json:async()=>{throw new Error('HTML');}};
    if(calls===3)throw new Error('offline');
    return json(NEW);
  }});
  await f.tick(0); await f.tick(180_000); assert.equal(calls,4); assert.deepEqual(seen,[{buildId:NEW}]); stop();
});

test('slow request canceled on hiding, stale late response ignored; request times out and retries',async()=>{
  const f=fake(); const seen=[]; let calls=0, resolveOld, firstSignal;
  const stop=watchAppVersion({...f.opts,currentBuildId:OLD,onVersion:v=>seen.push(v),fetchImpl:async(_url,{signal})=>{
    calls++;
    if(calls===1){firstSignal=signal;return new Promise(r=>resolveOld=r);}
    if(calls===2)return new Promise(()=>{});
    return json(NEW);
  }});
  f.visibility(true); assert.equal(firstSignal.aborted,true);
  f.visibility(false); resolveOld(json('stale-build-789'));
  await f.tick(10_000); assert.deepEqual(seen,[]);
  await f.tick(60_000); assert.equal(calls,3); assert.deepEqual(seen,[{buildId:NEW}]); stop();
});

test('development monitor is disabled, no timers or requests', async()=>{
  const f=fake();let calls=0;const stop=watchAppVersion({...f.opts,currentBuildId:'development',onVersion:()=>{},fetchImpl:()=>{calls++;}});
  await f.tick(3600_000);assert.equal(calls,0);assert.equal(f.timers.size,0);stop();
});

test('later is scoped to the dismissed version and expires; active video cannot reload even after confirmation',()=>{
  const snooze={buildId:NEW,until:SNOOZE_INTERVAL};
  assert.equal(isUpdateVisible({buildId:NEW},snooze,100),false);
  assert.equal(isUpdateVisible({buildId:NEW},snooze,SNOOZE_INTERVAL),true);
  assert.equal(isUpdateVisible({buildId:'another-build-123'},snooze,100),true);
  assert.equal(isUpdateVisible(null,snooze,100),false);
  assert.equal(getUpdateAction({busy:true,hasDraft:true},true),'wait');
  assert.equal(getUpdateAction({busy:true},false),'wait');
  assert.equal(getUpdateAction({busy:false,hasDraft:true},false),'confirm');
  assert.equal(getUpdateAction({busy:false,hasDraft:true},true),'reload');
  assert.equal(getUpdateAction(null,false),'reload');
});

test('actual React notification card shows busy disabled, warning and explicit reload confirmation', async () => {
  const { createServer } = await import('vite');
  const React = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const vite = await createServer({ server: { middlewareMode:true, watch:null, ws:false }, appType:'custom' });
  try {
    const { UpdateNoticeCard } = await vite.ssrLoadModule('/src/features/app-update/AppUpdateNotice.jsx');
    const markup = props => renderToStaticMarkup(React.createElement(UpdateNoticeCard,props));
    assert.match(markup({}),/Đã có phiên bản mới!/);
    assert.match(markup({busy:true}),/disabled=""[^>]*>Cập nhật ngay/);
    assert.match(markup({busy:true}),/Đợi xử lý video hoàn tất/);
    assert.match(markup({hasDraft:true}),/Hãy lưu video và tư liệu/);
    assert.match(markup({hasDraft:true,confirming:true}),/Tải lại sẽ mất tư liệu và kết quả chưa lưu/);
    assert.match(markup({hasDraft:true,confirming:true}),/Vẫn tải lại/);
    assert.match(markup({hasDraft:true,confirming:true}),/Quay lại/);
  } finally {
    await vite.close();
  }
});
