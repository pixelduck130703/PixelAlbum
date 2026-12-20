'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createDatabaseGate } = require('../database/databaseGate');
const quota = () => Object.assign(new Error('quota exceeded'), { code: '53000' });
test('missing database URL never connects to implicit local PostgreSQL', async () => {
  const gate = createDatabaseGate({ rawPool: null, initialize: () => assert.fail('must not initialize') });
  assert.equal(gate.isOffline(), true);
  await assert.rejects(gate.pool.query('SELECT 1'), { code: 'DATABASE_UNAVAILABLE' });
  await assert.rejects(gate.pool.connect(), { code: 'DATABASE_UNAVAILABLE' });
});
test('startup schema failure: lazy single flight and one-minute cooldown, recovery on next demand', async () => {
  let t = 0, inits = 0, queries = 0, fail = true;
  const gate = createDatabaseGate({
    rawPool: { query: async () => { queries++; return {rows: [1]}; } },
    initialize: async () => { inits++; if (fail) throw quota(); }, now: () => t,
  });
  assert.equal(inits, 0);
  await Promise.all(Array.from({ length: 20 }, () => assert.rejects(gate.pool.query('SELECT 1'), {code:'DATABASE_UNAVAILABLE'})));
  assert.equal(inits, 1); assert.equal(queries, 0);
  t = 59999;
  await assert.rejects(gate.pool.query('SELECT 1'), {code:'DATABASE_UNAVAILABLE'});
  assert.equal(inits, 1);
  fail = false; t = 60000;
  assert.equal(gate.shouldProbe(), true);
  await Promise.all([gate.pool.query('SELECT 1'),gate.pool.query('SELECT 1')]);
  assert.equal(inits, 2); assert.equal(queries, 2); assert.equal(gate.isOffline(), false);
});
test('runtime database failure does not replay a write; a single read probe restores service', async () => {
  let t = 0, calls = [], failing = false, inits = 0;
  const gate = createDatabaseGate({ rawPool: {
    query: async sql => { calls.push(sql); if (failing) throw quota(); return {rows:[]}; },
  }, initialize: async () => { inits++; }, now: () => t });
  await gate.pool.query('SELECT goals');
  failing = true;
  await assert.rejects(gate.pool.query('INSERT goals'), {code:'DATABASE_UNAVAILABLE'});
  await assert.rejects(gate.pool.query('SELECT goals'), {code:'DATABASE_UNAVAILABLE'});
  assert.deepEqual(calls,['SELECT goals','INSERT goals']);
  t = 60000; failing = false;
  await Promise.all([gate.pool.query('SELECT goals'),gate.pool.query('SELECT sale goals')]);
  assert.deepEqual(calls,['SELECT goals','INSERT goals','SELECT 1','SELECT goals','SELECT sale goals']);
  assert.equal(inits,1);
  assert.equal(gate.isOffline(),false);
});
test('SQL validation failures do not incorrectly put entire database offline', async () => {
  const gate = createDatabaseGate({ rawPool: {query:async()=>{throw Object.assign(new Error('constraint'),{code:'23505'});}}, initialize:async()=>{} });
  await assert.rejects(gate.pool.query('INSERT goals'),{code:'23505'});
  assert.equal(gate.isOffline(),false);
});
