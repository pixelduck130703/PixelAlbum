'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Pool } = require('pg');
const { providerFor, connectionOptions, createSupabaseFeatureDatabase } = require('../database/featureDb');
const testURL = 'postgresql://postgres.test:fake@aws-0-test.pooler.supabase.com:5432/postgres?sslmode=no-verify&host=evil.example';

test('explicit selection, fail-closed config and verified session TLS', () => {
  assert.equal(providerFor({}), 'neon');
  assert.equal(providerFor({ SUPABASE_DATABASE_URL: testURL }), 'supabase');
  assert.equal(providerFor({ PIXELALBUM_FEATURE_DB: 'supabase' }), 'supabase');
  assert.equal(providerFor({ PIXELALBUM_FEATURE_DB: 'typo' }), 'invalid');
  assert.equal(providerFor({ PIXELALBUM_FEATURE_DB: 'neon', SUPABASE_DATABASE_URL: testURL }), 'neon');
  const opts = connectionOptions({ SUPABASE_DATABASE_URL: testURL });
  assert.equal(opts.ssl.rejectUnauthorized, true);
  assert.equal(opts.max, 3);
  assert.equal(new URL(opts.connectionString).search, '');
  assert.equal(new URL(opts.connectionString).hostname, 'aws-0-test.pooler.supabase.com');
  for (const value of ['', 'https://example.com', 'postgres://u:p@ep-test.neon.tech/postgres', testURL.replace(':5432', ':6543')]) {
    assert.throws(() => connectionOptions({ SUPABASE_DATABASE_URL: value }));
  }
});

test('missing Supabase credentials never send a request to Neon', async () => {
  const db = createSupabaseFeatureDatabase(null);
  assert.equal(db.databaseIsOffline(), true);
  assert.equal(db.shouldProbeDatabase(), false);
  await assert.rejects(db.pool.query('SELECT 1'), { code: 'DATABASE_UNAVAILABLE' });
  await db.pool.end();
});

test('health is DB-free; targets and video stats recover after Supabase outage; Pancake remains live', async () => {
  // Import config module before setting env only in the first test; reload it for the full app.
  delete require.cache[require.resolve('../database/featureDb')];
  process.env.DATABASE_URL = 'postgresql://test:test@127.0.0.1:1/test';
  process.env.SUPABASE_DATABASE_URL = testURL;
  process.env.PIXELALBUM_FEATURE_DB = 'supabase';
  process.env.PANCAKE_SHOP_ID = '123';
  process.env.PANCAKE_API_KEY = 'test-only';
  process.env.SALES_PUBLIC_READ = 'true';
  process.env.SALES_PUBLIC_TARGETS_WRITE = 'true';
  process.env.JWT_SECRET = 'test-only-secret';
  process.env.PORT = '0';
  process.env.CLOUDINARY_CLOUD_NAME = 'test-only';
  process.env.CLOUDINARY_API_KEY = 'test-only';
  process.env.CLOUDINARY_API_SECRET = 'test-only';
  const originalQuery = Pool.prototype.query, originalFetch = global.fetch, originalNow = Date.now;
  let clock = originalNow(), neonCalls = 0, supabaseCalls = 0, schemaCalls = 0, writes = 0;
  let neonDown = true, supabaseDown = false, visits = 0, exports = 0, revenue = 123400;
  const records = new Map();
  Date.now = () => clock;
  Pool.prototype.query = async function(sql, values) {
    if (new URL(this.options.connectionString).hostname === '127.0.0.1') {
      neonCalls++;
      if (neonDown) throw Object.assign(new Error('quota exceeded'), { code:'53000' });
      assert.doesNotMatch(sql, /sales_employee_targets|sales_sale_targets|app_stats/, 'legacy schema must not touch moved tables');
      return { rows: sql.includes('FROM announcements') ? [{content:'legacy announcement'}] : [] };
    }
    supabaseCalls++;
    assert.match(this.options.connectionString, /pooler\.supabase\.com/);
    assert.equal(this.options.ssl.rejectUnauthorized, true);
    if (supabaseDown) throw Object.assign(new Error('connection terminated'), { code:'08006' });
    if (sql.startsWith('\nSELECT pg_advisory_xact_lock')) {
      schemaCalls++;
      for (const table of ['app_stats', 'sales_employee_targets', 'sales_sale_targets']) {
        assert.match(sql, new RegExp('CREATE TABLE IF NOT EXISTS pixelalbum_private\\.' + table));
        assert.match(sql, new RegExp('ALTER TABLE pixelalbum_private\\.' + table + ' ENABLE ROW LEVEL SECURITY'));
      }
      assert.match(sql, /REVOKE ALL ON SCHEMA pixelalbum_private/);
      return {rows:[]};
    }
    if (sql === 'SELECT 1') return {rows:[{}]};
    assert.match(sql, /pixelalbum_private\./, 'only private feature tables on Supabase');
    if (sql.includes('app_stats')) {
      if (/INSERT INTO/.test(sql)) {
        writes++;
        if (sql.includes('SET visits')) visits++;
        else if (sql.includes('SET exports')) exports++;
        return {rows:[{exports}]};
      }
      return {rows:[{total_visits:visits,total_exports:exports,today_exports:exports}]};
    }
    const table = sql.includes('sales_sale_targets') ? 'sale' : 'marketing';
    const [shop, month] = values;
    const key = JSON.stringify([table,shop,month]);
    if (sql.includes('INSERT INTO')) {
      writes++;
      const data = records.get(key) || new Map();
      values[2].forEach((id,i)=>data.set(id,values[3][i])); records.set(key,data);
      return {rows:[]};
    }
    return {rows:[...(records.get(key)||new Map())].map(([employee_id,target_vnd])=>({employee_id,target_vnd:String(target_vnd)}))};
  };
  const day = '2025-01-01';
  global.fetch = async (url, options) => {
    const u = new URL(url);
    if (u.hostname === '127.0.0.1') return originalFetch(url, options);
    assert.equal(u.hostname,'pos.pages.fm');
    if (u.pathname.endsWith('/users')) return Response.json({success:true,data:[{user_id:'employee-1',user:{name:'A'}}]});
    if (u.pathname.endsWith('/warehouses')) return Response.json({success:true,data:[{id:'ntc',name:'NTC'}]});
    if (u.pathname.endsWith('/orders')) return Response.json({success:true,total_pages:1,total_entries:1,data:[{
      id:10,inserted_at:day+'T03:00:00Z',pke_mkter:'employee-1',assigning_seller_id:'employee-1',order_currency:'THB',total_price:revenue,total_quantity:1,status:1,
    }]});
    return Response.json({success:true,data:[{'User.id':'employee-1','Time.day':day,success:{price:revenue,shipping_fee:500,order_count:1}}]});
  };
  let server;
  try {
    server = require('../app').startServer();
    if (!server.listening) await new Promise((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject);});
    const base = 'http://127.0.0.1:'+server.address().port;
    const req = async (p, method='GET', body) => {
      const res = await fetch(base+p,{method,headers:{'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
      return {status:res.status,data:await res.json()};
    };
    const target = (team='targets',month='2025-01') => req('/api/sales/'+team+'?month='+month);
    const save = (team, amount) => req('/api/sales/'+team,'PUT',{month:'2025-01',changes:[{employeeId:'employee-1',targetVnd:amount}]});
    assert.equal(neonCalls,0); assert.equal(supabaseCalls,0);
    const health = await fetch(base+'/api/health');
    assert.equal(health.status,200);
    assert.equal(health.headers.get('cache-control'),'no-store');
    assert.deepEqual(await health.json(),{success:true,service:'pixelalbum-api'});
    assert.equal(neonCalls,0); assert.equal(supabaseCalls,0);
    const [m,s,stats] = await Promise.all([target(),target('sale-targets'),req('/api/stats')]);
    for (const r of [m,s,stats]) assert.equal(r.status,200,JSON.stringify(r.data));
    assert.deepEqual(m.data.targets,[]); assert.equal(stats.data.totalExports,0);
    assert.equal(schemaCalls,1,'one schema init on concurrent requests');
    assert.equal((await save('targets',700000)).status,200);
    assert.equal((await save('sale-targets',300000)).status,200);
    assert.deepEqual((await target()).data.targets,[{employeeId:'employee-1',targetVnd:700000}]);
    assert.deepEqual((await target('sale-targets')).data.targets,[{employeeId:'employee-1',targetVnd:300000}]);
    assert.equal((await req('/api/stats/visit','POST')).status,200);
    assert.equal((await req('/api/stats/export','POST')).data.totalExports,1);
    assert.equal((await req('/api/stats')).data.totalVisits,1);
    assert.equal(neonCalls,0,'no Neon DB queries for migrated pages');
    const report = async role => req('/api/sales/sale-report?start='+day+'&end='+day+'&role='+role);
    for(const role of ['marketer','assign']) {
      const r=await report(role); assert.equal(r.status,200); assert.equal(r.data.rows[0].salesThb,1239);
    }
    assert.equal(neonCalls,0);
    const oldError = await req('/api/announcement'); assert.equal(oldError.status,500); assert.equal(neonCalls,1);
    // The Neon outage must not mark Supabase goals offline.
    assert.equal((await target()).data.targetOffline,undefined);
    assert.equal((await target()).data.canEdit,true);
    assert.equal((await req('/api/stats')).status,200);
    const before = writes;
    supabaseDown=true;
    assert.equal((await target('targets','2025-02')).status,503);
    const cached=await target(); assert.equal(cached.data.targetOffline,true); assert.equal(cached.data.canEdit,false);
    assert.equal((await save('targets',800000)).status,503);
    assert.equal((await req('/api/stats/export','POST')).status,503);
    assert.equal(writes,before); assert.equal(neonCalls,1,'no writes/query fallback to Neon');
    revenue=245000; assert.equal((await report('marketer')).data.rows[0].salesThb,2455);
    const beforeHealth = supabaseCalls;
    assert.deepEqual((await req('/api/health')).data,{success:true,service:'pixelalbum-api'});
    assert.equal(supabaseCalls,beforeHealth,'health read does not wake either DB');
    assert.equal((await req('/api/stats')).status,503);
    supabaseDown=false; clock+=61000;
    assert.equal((await target()).data.targetOffline,undefined);
    assert.equal((await req('/api/stats')).data.totalExports,1);
    assert.equal((await save('targets',800000)).status,200);
    assert.equal((await target()).data.targets[0].targetVnd,800000);
    // Legacy core remains on Neon and does not initialize the feature tables.
    neonDown=false; clock+=61000;
    const supabaseBefore=supabaseCalls;
    assert.equal((await req('/api/announcement')).status,200);
    assert.equal(supabaseCalls,supabaseBefore);
    assert.equal(schemaCalls,1);
  } finally {
    if (server) await new Promise(resolve=>server.close(resolve));
    await require('../database/featureDb').pool.end();
    await require('../database/db').pool.end();
    Pool.prototype.query=originalQuery; global.fetch=originalFetch; Date.now=originalNow;
  }
});
