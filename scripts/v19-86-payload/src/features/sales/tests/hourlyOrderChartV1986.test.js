import test from 'node:test';
import assert from 'node:assert/strict';
import {hourlyOrderStats,orderHour} from '../models/hourlyOrderModel.js';
const order=(time,amountThb)=>({createdAtMs:Date.parse(time),amountThb});
test('Bangkok midnight boundary and no invalid-time phantom order',()=>{
  assert.equal(orderHour(order('2026-12-28T17:00:00Z',0)),0);
  assert.equal(orderHour(order('2026-12-29T16:59:59Z',0)),23);
  for(const value of [null,undefined,'',NaN,Infinity,9e15]) assert.equal(orderHour({createdAtMs:value}),null);
});
test('all 24 hours; accurate common bar height; missing price distinct from zero',()=>{
  const stats=hourlyOrderStats([order('2026-12-29T00:02:00+07:00',599),order('2026-12-29T00:59:59+07:00',599),order('2026-12-29T01:00:00+07:00',599),order('2026-12-29T01:01:00+07:00',null),order('2026-12-29T23:00:00+07:00',0),{createdAtMs:null,amountThb:999}]);
  assert.equal(stats.hours.length,24);assert.equal(stats.zero,100);
  assert.deepEqual(stats.hours[0],{hour:0,count:2,amount:1198,missing:0,top:0,height:100});
  assert.deepEqual(stats.hours[1],{hour:1,count:2,amount:599,missing:1,top:50,height:50});
  assert.equal(stats.hours[23].count,1);assert.equal(stats.hours[23].height,0);
  assert.equal(stats.hours[2].count,0);assert.equal(stats.unknownTime,1);assert.equal(stats.missing,1);
});
test('negative order totals use same signed scale; empty result is stable',()=>{
  const {hours,zero}=hourlyOrderStats([order('2026-12-29T05:00:00+07:00',600),order('2026-12-29T06:00:00+07:00',-200)]);
  assert.equal(zero,75);assert.equal(hours[5].height,75);assert.equal(hours[6].top,75);assert.equal(hours[6].height,25);
  assert.equal(hourlyOrderStats([]).zero,100);
});
