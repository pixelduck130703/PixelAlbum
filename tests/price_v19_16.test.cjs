'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {normalizeDailySales,normalizeRanking}=require('../server/services/pancakeSales');
const {normalizeSaleReport}=require('../server/services/saleReport');
const date='2026-12-02';
const person='test_warehouse_marketer';
const item={
  'Time.day':date, 'User.id':person,
  success:{order_count:27,price:2_842_600,revenue:2_793_600,shipping_fee:30_000,discount:79_000,product_count:35,avg_price:105_281}
};
test('Marketing: lấy tiền hàng (price) 28.426 THB, không lấy revenue',()=>{
  const rows=normalizeDailySales([item],person,date,date);
  assert.equal(rows.length,1);
  assert.equal(rows[0].orders,27);
  assert.equal(rows[0].revenueThb,28426);
  assert.notEqual(rows[0].revenueThb,item.success.revenue/100);
});
test('Marketing: bảng xếp hạng dùng tiền hàng giống bảng ngày',()=>{
  const rows=normalizeRanking([item],[{id:person,name:'HÙNG MKT VALLEY'}]);
  assert.equal(rows[0].revenueThb,28426);
  assert.equal(rows[0].orders,27);
});
test('Sale: bảng nhân viên, bảng ngày và tổng cùng lấy price',()=>{
  const rows=normalizeSaleReport([item],[{id:person,name:'HÙNG MKT VALLEY'}],{start:date,end:date});
  assert.equal(rows.rows[0].revenueThb,28426);
  assert.equal(rows.daily[0].revenueThb,28426);
  assert.equal(rows.employeeDaily[0].revenueThb,28426);
  assert.equal(rows.totals.revenueThb,28426);
  assert.equal(rows.rows[0].orders,27);
});
test('Thiếu revenue vẫn tính tiền hàng bằng price',()=>{
  const raw={...item,success:{order_count:27,price:2_842_600}};
  assert.equal(normalizeDailySales([raw],person,date,date)[0].revenueThb,28426);
  assert.equal(normalizeSaleReport([raw],[{id:person,name:'A'}],{start:date,end:date}).totals.revenueThb,28426);
});
test('Giao diện dùng nhãn Tiền hàng; bản V19.15 được giữ',()=>{
  const root=path.join(__dirname,'..');
  const jsx=fs.readFileSync(path.join(root,'src/features/sales/SalesDashboard.jsx'),'utf8');
  const ranking=fs.readFileSync(path.join(root,'src/features/sales/components/SalesRanking.jsx'),'utf8');
  const model=fs.readFileSync(path.join(root,'src/features/sale/saleMarketingModel.js'),'utf8');
  assert.match(jsx,/Tiền hàng từng ngày/);
  assert.match(ranking,/measureLabel = 'Tiền hàng'/);
  assert.match(model,/measureLabel = 'Tiền hàng'/);
  const guides=fs.readFileSync(path.join(root,'src/features/sales/models/salesChartGuides.js'),'utf8');
  assert.ok(guides.includes('exclude')||guides.includes('average')||guides.includes('averageActual')||guides.includes('historical'));
});
