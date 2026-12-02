'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { normalizeDailyRanks } = require('../services/dailyEmployeeRanks');

test('ranks employees by daily price, same price same rank, skips unassigned and zero', () => {
  const rows = [
    { 'Time.day':'2026-12-02','User.id':'alice',success:{price:180000}},
    { 'Time.day':'2026-12-02','User.id':'bob',success:{price:2842600}},
    { 'Time.day':'2026-12-02','User.id':'clara',success:{price:2842600}},
    { 'Time.day':'2026-12-02','User.id':'alice',success:{price:50000}},
    { 'Time.day':'2026-12-02','User.id':'__unassigned__',success:{price:99999999}},
    { 'Time.day':'2026-12-01','User.id':'alice',success:{price:100000}},
    { 'Time.day':'2026-12-01','User.id':'bob',success:{price:0}},
  ];
  const byDay = normalizeDailyRanks(rows,'2026-12-01','2026-12-31');
  assert.equal(byDay.get('2026-12-02').get('bob'),1);
  assert.equal(byDay.get('2026-12-02').get('clara'),1);
  assert.equal(byDay.get('2026-12-02').get('alice'),3);
  assert.equal(byDay.get('2026-12-01').get('alice'),1);
  assert.equal(byDay.get('2026-12-01').has('bob'),false);
});
test('date leaking outside selected range is rejected', () => {
  assert.throws(() => normalizeDailyRanks([{'Time.day':'2026-11-30','User.id':'a',success:{price:1}}],'2026-12-01','2026-12-31'));
});
