'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { mondayOf, normalizeWeeklyRanks } = require('../server/services/weeklyEmployeeRanks');

test('tuần Thứ Hai–Chủ Nhật đi qua ranh giới tháng', () => {
  assert.equal(mondayOf('2026-12-01'), '2026-11-30');
  assert.equal(mondayOf('2026-12-06'), '2026-11-30');
  assert.equal(mondayOf('2026-12-07'), '2026-12-07');
  const rows = [
    { 'Time.day': '2026-11-30', 'User.id':'a', success:{price:1500} },
    { 'Time.day': '2026-12-01', 'User.id':'a', success:{price:3000} },
    { 'Time.day': '2026-12-01', 'User.id':'b', success:{price:4400} },
    { 'Time.day': '2026-12-06', 'User.id':'b', success:{price:1000} },
    { 'Time.day': '2026-12-07', 'User.id':'a', success:{price:200} },
  ];
  const result=normalizeWeeklyRanks(rows,'2026-11-30','2026-12-13');
  assert.equal(result.get('2026-11-30').get('b'), 1);
  assert.equal(result.get('2026-11-30').get('a'), 2);
  assert.equal(result.get('2026-12-07').get('a'), 1);
});

test('hai người bằng tiền hàng nhận cùng hạng, không cộng đơn chưa chốt', () => {
  const rows=[
    { 'Time.day':'2026-12-07', 'User.id':{id:'a'}, success:{price:1000} },
    { 'Time.day':'2026-12-08', 'User.id':'b', success:{price:1000} },
    { 'Time.day':'2026-12-09', 'User.id':'c', success:{price:300} },
    { 'Time.day':'2026-12-09', 'User.id':'d', success:null },
    { 'Time.day':'2026-12-10', 'User.id':'z', success:{price:0} },
  ];
  const ranks=normalizeWeeklyRanks(rows,'2026-12-07','2026-12-13').get('2026-12-07');
  assert.deepEqual({a:ranks.get('a'),b:ranks.get('b'),c:ranks.get('c'), d:ranks.get('d'),z:ranks.get('z')},{a:1,b:1,c:3,d:undefined,z:undefined});
});

test('không nhận ngày nằm ngoài khoảng truy vấn', () => {
  assert.throws(()=>normalizeWeeklyRanks([{'Time.day':'2026-12-14','User.id':'a',success:{price:100}}],'2026-12-07','2026-12-13'),/ngoài kỳ/);
});
