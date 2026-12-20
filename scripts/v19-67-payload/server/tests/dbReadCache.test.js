'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { createDbReadCache } = require('../services/dbReadCache');
const { createSalesTargetStore } = require('../services/salesTargets');
const { createSaleTargetStore } = require('../services/saleTargets');

test('720 minute refreshes, including overlapping requests, read the same cached month once until 12-hour expiry', async () => {
  let time = 0, reads = 0;
  const cache = createDbReadCache({ now: () => time });
  const load = async () => { reads++; return [{ employeeId: 'a', targetVnd: 120 }]; };
  for (let i = 0; i < 720; i++) {
    const values = await Promise.all(Array.from({length: 6}, () => cache.read('marketing:1:2026-12', load)));
    assert.equal(values[0][0].targetVnd, 120);
    time += 60_000;
  }
  assert.equal(reads, 1);
  await cache.read('marketing:1:2026-12', load);
  assert.equal(reads, 2);
});

test('errors are not returned as zero goals or stale success; retry is bounded to one attempt per minute', async () => {
  let time = 0, reads = 0;
  const cache = createDbReadCache({ now: () => time, ttlMs: 100, errorTtlMs: 60_000 });
  let failing = false;
  const load = async () => {
    reads++;
    if (failing) throw Object.assign(new Error('quota exceeded'), { code: '53000' });
    return ['ok'];
  };
  assert.deepEqual(await cache.read('m',load), ['ok']);
  time = 100;
  failing = true;
  await Promise.all(Array.from({length:10}, () => assert.rejects(cache.read('m',load), {code:'53000'})));
  assert.equal(reads, 2);
  time += 59_999;
  await assert.rejects(cache.read('m',load), {code:'53000'});
  assert.equal(reads, 2);
  failing = false;
  time += 1;
  assert.deepEqual(await cache.read('m',load), ['ok']);
  assert.equal(reads, 3);
});

test('invalidation cannot be repopulated by a late in-flight read', async () => {
  const cache = createDbReadCache();
  let resolveOld;
  const pending = cache.read('m', () => new Promise(resolve => { resolveOld = resolve; }));
  await Promise.resolve();
  cache.invalidate('m');
  assert.equal(await cache.read('m',async()=>200), 200);
  resolveOld(100);
  assert.equal(await pending, 100);
  assert.equal(await cache.read('m',async()=>300), 200);
});

test('cache is bounded by LRU and isolates distinct keys', async () => {
  let reads = 0;
  const cache = createDbReadCache({ maxEntries: 2 });
  const read = key => cache.read(key, async()=>++reads);
  assert.equal(await read('a'),1);
  assert.equal(await read('b'),2);
  assert.equal(await read('a'),1);
  assert.equal(await read('c'),3);
  assert.equal(await read('b'),4);
});

function fakePool() {
  const records = new Map();
  const calls = [];
  let failSave = false, failRead = false;
  return {
    calls, failSave(value) { failSave = value; }, failRead(value) { failRead = value; },
    async query(sql, params = []) {
      const kind = sql.trim().split(/\s+/)[0].toUpperCase();
      const table = sql.includes('sales_sale_targets') ? 'sale' : 'marketing';
      calls.push({kind, table, params});
      if (kind === 'CREATE') return {rows:[]};
      const [shop,date,employees,amounts] = params;
      const key = JSON.stringify([table,shop,date]);
      const data = records.get(key) || new Map();
      if (kind === 'SELECT') {
        if (failRead) throw new Error('read unavailable');
        return {rows:[...data].sort().map(([employee_id, amount])=>({employee_id,target_vnd:String(amount)}))};
      }
      if (kind === 'INSERT') {
        if (failSave) throw new Error('write unavailable');
        employees.forEach((employee,index)=>data.set(employee,amounts[index]));
        records.set(key,data);
        return {rows:[]};
      }
      throw new Error('Unexpected SQL: '+sql);
    },
  };
}

test('real Marketing and Sale stores share repeated reads per shop/month, isolate roles, and invalidate only committed writes', async () => {
  const pool = fakePool();
  let shop = '1', time = 0;
  const options = { now: () => time };
  const marketing = createSalesTargetStore(pool, () => shop, options);
  const sale = createSaleTargetStore(pool, () => shop, options);
  const month = '2026-12';
  await marketing.save(month,[{employeeId:'a',targetVnd:700},{employeeId:'b',targetVnd:800}]);
  await sale.save(month,[{employeeId:'a',targetVnd:500}]);
  const [m,s] = await Promise.all([marketing.list(month),sale.list(month)]);
  assert.deepEqual(m,[{employeeId:'a',targetVnd:700},{employeeId:'b',targetVnd:800}]);
  assert.deepEqual(s,[{employeeId:'a',targetVnd:500}]);
  const count = () => pool.calls.filter(c=>c.kind==='SELECT').length;
  assert.equal(count(),2);
  await Promise.all([marketing.list(month),marketing.list(month),sale.list(month)]);
  assert.equal(count(),2);
  // A failed write cannot publish a new target or invalidate a valid cached read.
  pool.failSave(true);
  await assert.rejects(marketing.save(month,[{employeeId:'a',targetVnd:900}]),/write unavailable/);
  assert.deepEqual(await marketing.list(month),m);
  assert.equal(count(),2);
  pool.failSave(false);
  await marketing.save(month,[{employeeId:'a',targetVnd:900}]);
  assert.deepEqual(await marketing.list(month),[{employeeId:'a',targetVnd:900},{employeeId:'b',targetVnd:800}]);
  assert.deepEqual(await sale.list(month),s);
  assert.equal(count(),3);
  // Negative values invalid, and empty months/other shops stay separate.
  await assert.rejects(sale.save(month,[{employeeId:'a',targetVnd:-1}]));
  assert.deepEqual(await marketing.list('2026-11'),[]);
  shop = '2';
  assert.deepEqual(await marketing.list(month),[]);
  assert.deepEqual(await sale.list(month),[]);
  assert.equal(count(),6);
  shop = '1';
  assert.deepEqual(await sale.list(month),s);
  assert.equal(count(),6);
  // Zero is a real database value and must not affect the Marketing target.
  await sale.save(month,[{employeeId:'a',targetVnd:0}]);
  assert.deepEqual(await sale.list(month),[{employeeId:'a',targetVnd:0}]);
  assert.equal(count(),7);
  assert.equal(pool.calls.filter(c=>c.kind==='CREATE'&&c.table==='sale').length,1);
  time += 12*60*60*1000;
  pool.failRead(true);
  await assert.rejects(marketing.list(month),/read unavailable/);
  await assert.rejects(sale.list(month),/read unavailable/);
  assert.equal(count(),9);
});

test('last authoritative data is accessible only as labeled offline fallback; forced probe deduplicates', async () => {
  let time = 0, calls = 0;
  const cache = createDbReadCache({ now: () => time });
  assert.deepEqual(await cache.read('shop:month', async () => [{targetVnd:700}]), [{targetVnd:700}]);
  const fail = async () => { calls++; throw Object.assign(new Error('unavailable'),{code:'DATABASE_UNAVAILABLE'}); };
  await Promise.all(Array.from({length:8},()=>assert.rejects(cache.read('shop:month',fail,{force:true}),{code:'DATABASE_UNAVAILABLE'})));
  assert.equal(calls,1);
  assert.deepEqual(cache.peek('shop:month'),[{targetVnd:700}]);
  assert.equal(cache.peek('other:month'),undefined);
  assert.equal(cache.peek('shop:other'),undefined);
  await assert.rejects(cache.read('shop:month',fail),{code:'DATABASE_UNAVAILABLE'});
  time += 60000;
  assert.deepEqual(await cache.read('shop:month',async()=>[{targetVnd:800}]),[{targetVnd:800}]);
  assert.deepEqual(cache.peek('shop:month'),[{targetVnd:800}]);
  cache.invalidate('shop:month');
  assert.equal(cache.peek('shop:month'),undefined);
});
