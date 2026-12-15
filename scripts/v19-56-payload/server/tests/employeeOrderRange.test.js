'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createEmployeeOrderRangeService, validateEmployeeRange, dayStartSeconds } = require('../services/employeeOrderRange');

const from = '2026-12-10', to = '2026-12-12', employeeId = 'mkt-001';
const NOW = () => new Date('2026-12-14T08:00:00Z');
function order(id, inserted_at, staff = employeeId, others = {}) {
  return { id, inserted_at, pke_mkter: staff, assigning_seller_id: staff,
    order_currency: 'THB', total_price: 199900, status: 1,
    total_quantity: 2, bill_phone_number: '123456789', bill_full_name: 'Private Customer', ...others };
}
function mockPages(pages, log = []) {
  return async url => {
    const query = new URL(url);
    log.push(query);
    const pageNo = Number(query.searchParams.get('page_number'));
    const p = pages[pageNo];
    assert(p, `Missing mock page ${pageNo}`);
    return { ok: true, status: 200, json: async () => p };
  };
}
const wrap = (orders, pages = 1) => ({ success: true, data: orders, total_pages: pages, total_entries: orders.length });
test('range validation and Bangkok boundaries', () => {
  assert.equal(dayStartSeconds(from), Date.parse('2026-12-10T00:00:00+07:00') / 1000);
  assert.equal(validateEmployeeRange({ start: from, end: to, employeeId, team: 'marketing' }, NOW()).effectiveEnd, to);
  assert.throws(() => validateEmployeeRange({ start: to, end: from, employeeId, team: 'sale' }, NOW()), /Khoảng ngày không hợp lệ/);
  assert.throws(() => validateEmployeeRange({ start: '2025-01-01', end: to, employeeId, team: 'sale' }, NOW()), /366 ngày/);
});
test('marketing: returns exact employee orders within date range, without customer PII', async () => {
  const oldShop = process.env.PANCAKE_SHOP_ID, oldKey = process.env.PANCAKE_API_KEY;
  process.env.PANCAKE_SHOP_ID = '12345'; process.env.PANCAKE_API_KEY = 'fake';
  try {
    const requests = [];
    const api = createEmployeeOrderRangeService({ now: NOW, fetchImpl: mockPages({1:wrap([
      order('a','2026-12-10T02:00:00Z'),
      order('b','2026-12-12T16:59:00Z'),
      order('c','2026-12-13T03:00:00Z'),
      order('d','2026-12-10T05:00:00Z','another-person'),
      order('e','2026-12-09T16:00:00Z'),
    ])}, requests) });
    const result = await api.load({ start: from, end: to, employeeId, team: 'marketing' });
    assert.deepEqual(result.orders.map(r => r.id), ['b','a']);
    assert.equal(result.truncated, false);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].searchParams.get('updateStatus'), 'inserted_at');
    assert.equal(requests[0].searchParams.get('endDateTime'), String(dayStartSeconds(to) + 86400 - 1));
    assert(!('bill_phone_number' in result.orders[0]));
    assert(!('bill_full_name' in result.orders[0]));
  } finally {
    if (oldShop === undefined) delete process.env.PANCAKE_SHOP_ID; else process.env.PANCAKE_SHOP_ID = oldShop;
    if (oldKey === undefined) delete process.env.PANCAKE_API_KEY; else process.env.PANCAKE_API_KEY = oldKey;
  }
});
test('sale: matches assigned seller and flags truncated pagination', async () => {
  const oldShop=process.env.PANCAKE_SHOP_ID, oldKey=process.env.PANCAKE_API_KEY;
  process.env.PANCAKE_SHOP_ID='12345'; process.env.PANCAKE_API_KEY='fake';
  try {
    const api = createEmployeeOrderRangeService({ now: NOW, maxPages: 1, fetchImpl: mockPages({1:wrap([
      order('sale','2026-12-11T12:00:00Z','else',{assigning_seller_id:employeeId}),
      order('other','2026-12-11T12:00:00Z','else'),
    ],3)}) });
    const result = await api.load({ start: from, end: to, employeeId, team:'sale' });
    assert.deepEqual(result.orders.map(r=>r.id), ['sale']);
    assert.equal(result.truncated, true);
  } finally {
    if (oldShop === undefined) delete process.env.PANCAKE_SHOP_ID; else process.env.PANCAKE_SHOP_ID = oldShop;
    if (oldKey === undefined) delete process.env.PANCAKE_API_KEY; else process.env.PANCAKE_API_KEY = oldKey;
  }
});
test('future range produces no external requests', async () => {
  const api = createEmployeeOrderRangeService({ now: NOW, fetchImpl: () => { throw new Error('unexpected request'); } });
  const result = await api.load({ start:'2026-12-20',end:'2026-12-22',employeeId,team:'marketing' });
  assert.equal(result.future,true);
  assert.deepEqual(result.orders,[]);
});
