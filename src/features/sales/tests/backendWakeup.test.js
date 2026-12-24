import test from 'node:test';
import assert from 'node:assert/strict';
import axios from 'axios';
import { createBackendWakeup, installBackendRecovery } from '../../../services/backendWakeup.js';

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const opts = { retryMs: 2, noticeDelayMs: 1, maxWaitMs: 2000 };

test('cold start is shared by concurrent requests, waits for ready before real requests, no idle pings', async () => {
  let calls = 0, clock = 0;
  const gate = createBackendWakeup(async () => {
    calls++;
    if (calls === 1) { await pause(8); throw Error('sleeping'); }
  }, {...opts, now: () => clock, idleMs: 100});
  const states = [];
  gate.subscribe(() => states.push(gate.getSnapshot()));
  await Promise.all([gate.wait(), gate.wait(), gate.wait()]);
  assert.equal(calls,2);
  assert.deepEqual(states,[true,false]);
  await gate.wait();
  clock += 101;
  await pause(5);
  assert.equal(calls,2);
  await gate.wait();
  assert.equal(calls,3);
});

test('canceled waiter does not cancel other requests; total cold-start timeout is bounded', async () => {
  const gate = createBackendWakeup(async () => { await pause(10); }, opts);
  const controller = new AbortController();
  const canceled = gate.wait(controller.signal);
  const remaining = gate.wait();
  controller.abort();
  await assert.rejects(canceled,{code:'ERR_CANCELED'});
  await remaining;
  assert.equal(gate.getSnapshot(),false);
  const failed = createBackendWakeup(async () => { throw Error('offline'); }, {...opts,maxWaitMs:20});
  await assert.rejects(failed.wait(),{code:'BACKEND_WAKE_TIMEOUT'});
  assert.equal(failed.getSnapshot(),false);
});

test('HTTP gateway triggers one safe GET recovery; JSON DB errors do not trigger a cold-start probe; POST never replays', async () => {
  let probes = 0, requests = 0, mode = 'gateway';
  const gate = createBackendWakeup(async () => { probes++; }, opts);
  const client = axios.create({adapter: async config => {
    requests++;
    const response = {config,status:200,statusText:'OK',headers:{},data:{success:true}};
    if (mode === 'gateway' && requests === 1) return {...response,data:'<!doctype html><html>Loading...</html>',headers:{'content-type':'text/html'}};
    if (mode === 'db') {
      const failure = {...response,status:503,data:{success:false,code:'TARGET_DB_UNAVAILABLE'}};
      throw Object.assign(new Error('DB offline'), {config,response:failure});
    }
    if (mode === 'network') throw Object.assign(new Error('network'),{config,code:'ERR_NETWORK'});
    return response;
  }});
  installBackendRecovery(client,gate,()=>true);
  assert.deepEqual((await client.get('/sales/targets')).data,{success:true});
  assert.equal(probes,2); assert.equal(requests,2);
  mode = 'db';
  await assert.rejects(client.get('/sales/targets'),/DB offline/);
  assert.equal(probes,2); assert.equal(requests,3);
  mode = 'network';
  await assert.rejects(client.post('/stats/export'),/network/);
  assert.equal(requests,4);
  await assert.rejects(client.get('/stats'),/network/);
  assert.equal(requests,6); assert.equal(probes,4);
  mode = 'healthy';
  assert.equal((await client.get('/stats')).data.success,true);
});
