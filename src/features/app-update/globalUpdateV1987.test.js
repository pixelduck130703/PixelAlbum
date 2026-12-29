import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import postcss from 'postcss';
import {watchAppVersion,ROUTE_CHECK_MIN_INTERVAL} from './versionWatcher.js';
const source=rel=>readFileSync(new URL(rel,import.meta.url),'utf8');

test('one root update monitor outside route tree; portaled above existing page overlays',()=>{
  const app=source('../../App.jsx');
  const notice=source('./AppUpdateNotice.jsx');
  assert.equal((app.match(/<AppUpdateNotice\b/g)||[]).length,1);
  assert.ok(app.indexOf('<AppUpdateNotice')<app.indexOf('<Routes>'));
  assert.match(app,/routeKey=\{location\.pathname \+ location\.search\}/);
  assert.match(notice,/createPortal\(<UpdateNoticeCard[\s\S]*document\.body\)/);
  assert.match(notice,/monitorRef\.current\?\.checkNow\?\.\(\)/);
  assert.match(notice,/guard/);
  const css=postcss.parse(source('./AppUpdateNotice.css'));
  const z=Number(css.nodes.find(n=>n.selector==='.pa-update-card').nodes.find(n=>n.prop==='z-index').value);
  assert.ok(z>2147483000,'above date picker and dashboard error portal');
});

test('route checks share current watcher, throttle bursts and do not run while hidden or after dispose',async()=>{
  let now=0,calls=0,serial=0,finish;
  const seen=[],timers=new Map();
  const documentRef=new EventTarget();documentRef.hidden=false;
  const windowRef=new EventTarget();
  const settle=async()=>{for(let i=0;i<6;i++)await Promise.resolve();};
  const stop=watchAppVersion({currentBuildId:'old-build-123',onVersion:v=>seen.push(v),
    documentRef,windowRef,now:()=>now,
    setTimer(fn,ms){timers.set(++serial,{fn,ms});return serial;},clearTimer(id){timers.delete(id);},
    fetchImpl:async()=>{calls++;if(calls===2)return new Promise(r=>finish=r);
      return {ok:true,json:async()=>({schema:1,buildId:'old-build-123'})};}
  });
  await settle();assert.equal(calls,1);assert.deepEqual(seen,[null]);
  stop.checkNow();now=ROUTE_CHECK_MIN_INTERVAL-1;stop.checkNow();assert.equal(calls,1);
  now=ROUTE_CHECK_MIN_INTERVAL;stop.checkNow();assert.equal(calls,2);
  now+=ROUTE_CHECK_MIN_INTERVAL;stop.checkNow();assert.equal(calls,2,'same in-flight');
  finish({ok:true,json:async()=>({schema:1,buildId:'new-build-456'})});
  await settle();assert.deepEqual(seen.at(-1),{buildId:'new-build-456'});
  documentRef.hidden=true;documentRef.dispatchEvent(new Event('visibilitychange'));
  now+=60_000;stop.checkNow();assert.equal(calls,2);
  documentRef.hidden=false;documentRef.dispatchEvent(new Event('visibilitychange'));
  await settle();assert.equal(calls,3);
  stop();now+=60_000;stop.checkNow();assert.equal(calls,3);assert.equal(timers.size,0);
});
