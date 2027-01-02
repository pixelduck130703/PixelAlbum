import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CAMPAIGN_MOBILE_QUERY,startCampaignLandscape} from '../models/valleyCampaignLandscape.js';
const source=name=>readFileSync(new URL('../components/'+name,import.meta.url),'utf8');
function fixture({failRequest=false,failLock=false,holdRequest=false,holdLock=false}={}){
  const calls=[];
  let resolveRequest,resolveLock;
  const doc={fullscreenElement:null,fullscreenEnabled:true};
  doc.documentElement={requestFullscreen(){
    calls.push('request');
    if(failRequest)return Promise.reject(new Error('denied'));
    if(holdRequest)return new Promise(resolve=>{resolveRequest=()=>{doc.fullscreenElement=doc.documentElement;resolve();};});
    doc.fullscreenElement=doc.documentElement;return Promise.resolve();
  }};
  doc.exitFullscreen=async()=>{calls.push('exit');doc.fullscreenElement=null;};
  const screen={orientation:{lock(value){
    calls.push(value);
    if(failLock)return Promise.reject(new Error('unsupported'));
    if(holdLock)return new Promise(resolve=>{resolveLock=resolve;});
    return Promise.resolve();
  },unlock(){calls.push('unlock');}}};
  return {doc,screen,calls,resolveRequest:()=>resolveRequest(),resolveLock:()=>resolveLock()};
}
test('landscape enhancement requests fullscreen in click stack and owns/unlocks it on exit',async()=>{
  const f=fixture();
  const session=startCampaignLandscape(f.doc,f.screen);
  assert.deepEqual(f.calls,['request']);
  await session.ready;
  assert.deepEqual(f.calls,['request','landscape']);
  await Promise.all([session.stop(),session.stop()]);
  assert.deepEqual(f.calls,['request','landscape','unlock','exit']);
  assert.equal(f.doc.fullscreenElement,null);
});
test('unsupported/denied native fullscreen or orientation keeps manual rotation available',async()=>{
  const a=fixture(),b=fixture({failRequest:true}),c=fixture({failLock:true});
  assert.equal(startCampaignLandscape(a.doc,{}),null);
  a.doc.fullscreenEnabled=false;assert.equal(startCampaignLandscape(a.doc,a.screen),null);
  assert.deepEqual(a.calls,[]);
  const denied=startCampaignLandscape(b.doc,b.screen);await denied.ready;await denied.stop();
  assert.deepEqual(b.calls,['request']);
  const fallback=startCampaignLandscape(c.doc,c.screen);await fallback.ready;await fallback.stop();
  assert.deepEqual(c.calls,['request','landscape','exit']);
  assert.equal(c.doc.fullscreenElement,null);
});
test('closing quickly, including while pending native request/lock, never leaves a lock or fullscreen open',async()=>{
  const a=fixture({holdRequest:true}),b=fixture({holdLock:true});
  const first=startCampaignLandscape(a.doc,a.screen),stopping=first.stop();
  a.resolveRequest();await stopping;
  assert.deepEqual(a.calls,['request','exit']);
  const second=startCampaignLandscape(b.doc,b.screen);await Promise.resolve();
  const closing=second.stop();b.resolveLock();await closing;
  assert.deepEqual(b.calls,['request','landscape','unlock','exit']);
});
test('does not disturb an already fullscreen page; no desktop expand control, manual orientation hint, mobile landscape breakpoint',()=>{
  const f=fixture();f.doc.fullscreenElement={};assert.equal(startCampaignLandscape(f.doc,f.screen),null);assert.deepEqual(f.calls,[]);
  assert.match(CAMPAIGN_MOBILE_QUERY,/767px/);
  assert.match(CAMPAIGN_MOBILE_QUERY,/orientation: landscape.*hover: none.*pointer: coarse/);
  const main=source('ValleyCampaignDialog.jsx'),mobile=source('ValleyCampaignMobile.jsx'),css=source('ValleyCampaignMobile.css');
  assert.match(main,/\{\(mobile\|\|expanded\)&&<button ref=\{expandButton\}/);
  assert.match(main,/\{!mobile&&<button className="vcd-primary vcd-export-excel"/);
  assert.match(main,/if\(!mobile\)return;[\s\S]*?startCampaignLandscape\(document,window.screen\)/);
  assert.match(main,/expanded&&mobile&&<p className="vcd-landscape-hint"/);
  assert.match(main,/if\(expanded&&!mobile\)setExpanded\(false\)/);
  assert.match(mobile,/CAMPAIGN_MOBILE_QUERY as MOBILE_QUERY/);
  assert.match(css,/\(max-width:1100px\) and \(orientation:landscape\) and \(hover:none\) and \(pointer:coarse\)/);
  assert.match(css,/\.vcd-landscape-hint\{display:none\}/);
});
