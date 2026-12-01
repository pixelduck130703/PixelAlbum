'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeDailySales, normalizeRanking, getDailySales, getRanking } = require('../server/services/pancakeSales');
const { normalizeSaleReport } = require('../server/services/saleReport');

const marketingId = 'test_mkt_14';
const saleId = 'test_sale_14';
const day = '2026-11-24';
const money = {price:1_465_900,discount:78_500,shipping_fee:30_000,revenue:1_417_400,order_count:15,product_count:15,avg_price:94_493};
const analyticsRow = (id = marketingId) => ({'Time.day':day,'User.id':id,success:money});

test('Marketing ngay: lay revenue, khong nham sang price/sales', () => {
  const rows=normalizeDailySales([analyticsRow()],marketingId,day,day);
  assert.deepEqual(rows,[{date:day,orders:15,revenueThb:14_174}]);
  assert.equal(rows[0].revenueThb, (money.price + money.shipping_fee - money.discount)/100);
});
test('Marketing xep hang: cung mot doanh thu va chua ghi nhan giu nguyen zero', () => {
  const rows=normalizeRanking([analyticsRow()], [{id:marketingId,name:'Marketing A'}, {id:'zero',name:'Nhan vien B'}]);
  assert.deepEqual(rows,[{employeeId:marketingId,name:'Marketing A',orders:15,revenueThb:14_174},{employeeId:'zero',name:'Nhan vien B',orders:0,revenueThb:0}]);
});
test('Khong du revenue tu Pancake: bao loi, KHONG quay ve Tien hang', () => {
  const withoutRevenue = {'Time.day':day,'User.id':marketingId,success:{price:money.price,order_count:15}};
  assert.throws(()=>normalizeDailySales([withoutRevenue],marketingId,day,day));
  assert.throws(()=>normalizeRanking([withoutRevenue],[{id:marketingId,name:'A'}]));
  assert.throws(()=>normalizeSaleReport([withoutRevenue],[{id:marketingId,name:'A'}],{start:day,end:day}));
});
test('Sale: nhan vien, ngay, tong don dung revenue cua Pancake', () => {
  const report=normalizeSaleReport([analyticsRow(saleId)], [{id:saleId,name:'Sale A'}],{start:day,end:day});
  assert.equal(report.rows[0].revenueThb,14_174);
  assert.equal(report.rows[0].salesThb,14_959); // Doanh số, không phải doanh thu
  assert.equal(report.daily[0].revenueThb,14_174);
  assert.equal(report.employeeDaily[0].revenueThb,14_174);
  assert.equal(report.totals.revenueThb,14_174);
  assert.equal(report.totals.orders,15);
});
test('API Marketing request revenue, giữ cách ghi nhận và ID lọc', async () => {
  process.env.PANCAKE_SHOP_ID='123456';
  process.env.PANCAKE_API_KEY='TEST_ONLY_NOT_REAL';
  const original=global.fetch;
  const now = new Date('2026-11-24T10:00:00Z');
  let analytics=0;
  global.fetch=async url=>{
    const u=new URL(url);
    if(u.pathname.endsWith('/users')) return Response.json({success:true,data:[{user_id:marketingId,user:{name:'MKT A'}}]});
    assert.ok(u.pathname.endsWith('/analytics/sale'));
    analytics++;
    assert.ok(u.searchParams.getAll('select_fields[]').includes('revenue'));
    assert.equal(u.searchParams.get('user_type'),'marketer');
    assert.equal(u.searchParams.get('success_record'),'inserted_at');
    assert.equal(u.searchParams.get('success_status'),'1');
    return Response.json({success:true,data:[analyticsRow()]});
  };
  try {
    const daily=await getDailySales('2026-11',marketingId,now);
    const ranking=await getRanking(day,day,now);
    assert.equal(daily[0].revenueThb,14_174);
    assert.equal(ranking[0].revenueThb,14_174);
    assert.equal(analytics,2);
  } finally {global.fetch=original;}
});
