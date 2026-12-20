'use strict';
// Real Express app, routing and Pancake normalization, with isolated test fakes
// for PostgreSQL and Pancake. No live credentials, network or data writes.
const test = require('node:test');
const assert = require('node:assert/strict');
const { Pool } = require('pg');
test('Render app starts with quota exhausted; Pancake works; targets recover, stale cache is read-only, DB writes never replay', async () => {
  const originalQuery = Pool.prototype.query;
  const originalFetch = global.fetch;
  const originalNow = Date.now;
  let clock = originalNow(), dbCalls = 0, writeCalls = 0, offline = true, amount = 700000, revenue = 123400;
  Date.now = () => clock;
  process.env.DATABASE_URL = 'postgresql://test:test@127.0.0.1:1/test';
  process.env.PANCAKE_SHOP_ID = '123';
  process.env.PANCAKE_API_KEY = 'test-only';
  process.env.SALES_PUBLIC_READ = 'true';
  process.env.SALES_PUBLIC_TARGETS_WRITE = 'true';
  process.env.JWT_SECRET = 'test-only-secret';
  process.env.PORT = '0';
  process.env.CLOUDINARY_CLOUD_NAME = 'test-only';
  process.env.CLOUDINARY_API_KEY = 'test-only';
  process.env.CLOUDINARY_API_SECRET = 'test-only';
  Pool.prototype.query = async function(sql, values) {
    dbCalls++;
    if (sql.includes('INSERT INTO sales_employee_targets') || sql.includes('INSERT INTO sales_sale_targets')) writeCalls++;
    if (offline) throw Object.assign(new Error('Your account or project has exceeded the quota'),{code:'53000'});
    if (/SELECT employee_id, target_vnd/.test(sql)) {
      return { rows: [{employee_id:'employee-1',target_vnd:String(amount)}] };
    }
    if (sql.includes('INSERT INTO sales_employee_targets') || sql.includes('INSERT INTO sales_sale_targets')) amount = values[3][0];
    return { rows: [] };
  };
  const day = '2025-01-01';
  global.fetch = async (url, options) => {
    const u = new URL(url);
    if (u.hostname === '127.0.0.1') return originalFetch(url, options);
    assert.equal(u.hostname,'pos.pages.fm','never use real network in test');
    if (u.pathname.endsWith('/users')) return Response.json({success:true,data:[{user_id:'employee-1',user:{name:'A'}}]});
    if (u.pathname.endsWith('/warehouses')) return Response.json({success:true,data:[{id:'ntc',name:'NTC'}]});
    if (u.pathname.endsWith('/orders')) return Response.json({success:true,total_pages:1,total_entries:1,data:[{
      id:10,inserted_at:day+'T03:00:00Z',pke_mkter:'employee-1',assigning_seller_id:'employee-1',order_currency:'THB',total_price:revenue,total_quantity:1,status:1,
    }]});
    const warehouse = u.searchParams.get('filter[Order.warehouse_id][]');
    return Response.json({success:true,data:[{'User.id':'employee-1','Time.day':day,...(warehouse?{'Order.warehouse_id':warehouse}:{}),success:{price:revenue,shipping_fee:500,order_count:1}}]});
  };
  let server;
  try {
    const { startServer } = require('../app');
    server = startServer();
    if (!server.listening) await new Promise((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject);});
    const base = 'http://127.0.0.1:'+server.address().port;
    const read = async path => {const response=await fetch(base+path);return {status:response.status,data:await response.json()};};
    const target = (team='targets',month='2025-01') => read('/api/sales/'+team+'?month='+month);
    const save = async () => {
      const r=await fetch(base+'/api/sales/targets',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({month:'2025-01',changes:[{employeeId:'employee-1',targetVnd:800000}]})});
      return {status:r.status,data:await r.json()};
    };
    assert.equal((await fetch(base+'/')).status,200);
    assert.equal(dbCalls,0,'no Neon calls on boot');
    const reports = async expected => {
      for (const role of ['marketer','assign']) {
        const r=await read('/api/sales/sale-report?start='+day+'&end='+day+'&role='+role);
        assert.equal(r.status,200,JSON.stringify(r.data)); assert.equal(r.data.rows[0].salesThb,expected);
      }
      assert.equal((await read('/api/sales/warehouses')).data.warehouses[0].id,'ntc');
      assert.equal((await read('/api/sales/employees')).data.employees[0].id,'employee-1');
      const orders=await read('/api/sales/employee-orders?start='+day+'&end='+day+'&employeeId=employee-1&team=marketing');
      assert.equal(orders.status,200,JSON.stringify(orders.data));
      assert.equal(orders.data.orders[0].id,'10');
      const daily=await read('/api/sales/day-orders?date='+day+'&employeeId=employee-1&team=marketing');
      assert.equal(daily.status,200,JSON.stringify(daily.data)); assert.equal(daily.data.orders[0].id,'10');
    };
    await reports(1239);
    assert.equal(dbCalls,0,'Pancake calls do not touch PostgreSQL');
    const [m,s]=await Promise.all([target(),target('sale-targets')]);
    assert.equal(m.status,503); assert.equal(s.status,503);
    assert.equal(m.data.code,'TARGET_DB_UNAVAILABLE'); assert.equal(s.data.code,'TARGET_DB_UNAVAILABLE');
    assert.equal(dbCalls,1,'single schema attempt despite parallel requests');
    assert.equal((await save()).status,503); assert.equal(writeCalls,0);
    revenue=245000;
    await reports(2455);
    assert.equal(dbCalls,1,'Pancake changed while Neon unavailable');
    offline=false; clock+=61000;
    const recovered=await target();
    assert.equal(recovered.status,200,JSON.stringify(recovered.data));assert.equal(recovered.data.canEdit,true);
    assert.deepEqual(recovered.data.targets,[{employeeId:'employee-1',targetVnd:700000}]);
    assert.equal((await target('sale-targets')).data.canEdit,true);
    offline=true;
    // Another (uncached) month actively discovers outage; cached month remains view-only.
    assert.equal((await target('targets','2025-02')).status,503);
    const stale=await target();
    assert.equal(stale.status,200);assert.equal(stale.data.targetOffline,true);assert.equal(stale.data.canEdit,false);
    assert.equal(stale.data.targets[0].targetVnd,700000);
    assert.equal((await save()).status,503);assert.equal(writeCalls,0);
    clock+=61000;
    const stillStale=await target();
    assert.equal(stillStale.data.targetOffline,true); assert.equal(stillStale.data.targets[0].targetVnd,700000);
    offline=false; clock+=61000;
    const fresh=await target();
    assert.equal(fresh.status,200);assert.equal(fresh.data.targetOffline,undefined);assert.equal(fresh.data.canEdit,true);
    assert.equal((await save()).status,200);assert.equal(writeCalls,1);
    assert.equal((await target()).data.targets[0].targetVnd,800000);
    // No credentials are exposed in an actual failed target response.
    assert.equal(JSON.stringify(m.data).includes('test:test'),false);
  } finally {
    if(server) await new Promise(resolve=>server.close(resolve));
    await require('../database/db').pool.end();
    global.fetch=originalFetch; Date.now=originalNow; Pool.prototype.query=originalQuery;
  }
});
