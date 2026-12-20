import assert from 'node:assert/strict';
import test from 'node:test';
import { startVisibleRefresh } from '../../dashboard-shared/visibleRefresh.js';

function clock(initiallyHidden = false) {
  let time = 0, next = 0;
  const timers = new Map(), events = new Set();
  const doc = {
    hidden: initiallyHidden,
    addEventListener(name, fn) { assert.equal(name,'visibilitychange'); events.add(fn); },
    removeEventListener(name, fn) { assert.equal(name,'visibilitychange'); events.delete(fn); },
  };
  const options = {
    documentRef: doc, now: () => time,
    setTimer(fn, delay) { const id = ++next; timers.set(id,{fn,at:time+delay}); return id; },
    clearTimer(id) { timers.delete(id); },
  };
  function advance(delta) {
    const end = time + delta;
    while (true) {
      const due = [...timers].filter(([,item]) => item.at <= end).sort((a,b)=>a[1].at-b[1].at)[0];
      if (!due) break;
      time = due[1].at;
      timers.delete(due[0]);
      due[1].fn();
    }
    time = end;
  }
  function hidden(value) { doc.hidden=value; for(const event of events) event(); }
  return { options, advance, hidden, timers, events };
}
test('visible dashboard refreshes every minute; hidden 12 hours produces zero background refreshes; return catches up once', () => {
  const c = clock();
  let count=0;
  const stop = startVisibleRefresh(() => count++, c.options);
  c.advance(59_999);
  assert.equal(count,0);
  c.advance(1);
  assert.equal(count,1);
  c.advance(120_000);
  assert.equal(count,3);
  c.hidden(true);
  assert.equal(c.timers.size,0);
  c.advance(12*60*60*1000);
  assert.equal(count,3);
  c.hidden(false);
  c.advance(0);
  assert.equal(count,4);
  c.advance(59_999);
  assert.equal(count,4);
  c.advance(1);
  assert.equal(count,5);
  stop();
  c.advance(120_000);
  assert.equal(count,5);
  assert.equal(c.events.size,0);
});
test('brief tab switches do not trigger extra requests and a page initially hidden does not poll', () => {
  const c = clock(true);
  let count=0;
  const stop = startVisibleRefresh(() => count++,c.options);
  c.advance(30_000);
  assert.equal(count,0);
  c.hidden(false);
  c.advance(10_000);
  c.hidden(true);
  c.advance(10_000);
  c.hidden(false);
  c.advance(9_999);
  assert.equal(count,0);
  c.advance(1);
  assert.equal(count,1);
  stop();
});
