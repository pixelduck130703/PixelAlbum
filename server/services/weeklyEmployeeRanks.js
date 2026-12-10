'use strict';
// Xếp hạng theo tuần Thứ Hai–Chủ Nhật, tính trên Tiền hàng gốc (success.price).
// Một truy vấn analytics/sale bao phủ cả các ngày giáp hai tháng, không cộng dự báo.
const { monthRange } = require('./pancakeSales');
const cache = new Map();
const pending = new Map();
const CACHE_MS = 60_000;

function badInput(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}
function addDays(date, offset) {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + offset);
  return value.toISOString().slice(0, 10);
}
function mondayOf(date) {
  const weekday = new Date(`${date}T00:00:00.000Z`).getUTCDay();
  return addDays(date, -((weekday + 6) % 7));
}
function employeeIdOf(value) {
  if (value == null || value === '') return '';
  return typeof value === 'object' ? String(value.id ?? value.user_id ?? '') : String(value);
}

// Pure transformer dùng được trong unit tests. Cùng tiền hàng gốc với ranking/ngày.
function normalizeWeeklyRanks(rows, start, end) {
  if (!Array.isArray(rows)) throw new Error('Pancake không trả dữ liệu xếp hạng tuần hợp lệ.');
  const byWeek = new Map();
  for (const row of rows) {
    const date = row?.['Time.day'];
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        date < start || date > end || !Number.isFinite(Date.parse(`${date}T00:00:00.000Z`))) {
      throw new Error('Pancake trả ngày ngoài kỳ xếp hạng tuần.');
    }
    const id = employeeIdOf(row['User.id']);
    if (!id || id === '__unassigned__' || row.success == null) continue;
    const cents = Number.isFinite(row.success.price) && Number.isFinite(row.success.shipping_fee)
      ? row.success.price + row.success.shipping_fee : Number.NaN;
    if (typeof cents !== 'number' || !Number.isFinite(cents) || Math.abs(cents) > 1e14) {
      throw new Error('Pancake trả tiền hàng tuần không hợp lệ.');
    }
    const weekStart = mondayOf(date);
    if (!byWeek.has(weekStart)) byWeek.set(weekStart, new Map());
    const amounts = byWeek.get(weekStart);
    const total = (amounts.get(id) || 0) + cents;
    if (!Number.isFinite(total) || Math.abs(total) > 1e15) {
      throw new Error('Tiền hàng tuần vượt phạm vi xử lý.');
    }
    amounts.set(id, total);
  }
  const ranks = new Map();
  for (const [weekStart, amounts] of byWeek) {
    const sorted = [...amounts.entries()]
      .filter(([, amount]) => amount > 0)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const byEmployee = new Map();
    let priorAmount = null;
    let priorRank = 0;
    sorted.forEach(([id, amount], index) => {
      if (amount !== priorAmount) { priorAmount = amount; priorRank = index + 1; }
      byEmployee.set(id, priorRank);
    });
    ranks.set(weekStart, byEmployee);
  }
  return ranks;
}

async function getWeeklyEmployeeRanks(month, employeeId, team, options = {}) {
  if (team !== 'marketing' && team !== 'sale') throw badInput('Loại nhân viên không hợp lệ.');
  if (typeof employeeId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(employeeId))
    throw badInput('Mã nhân viên không hợp lệ.');
  const now = options.now || new Date();
  const { first, last, today } = monthRange(month, now);
  if (first > today) return {};

  const weekStart = mondayOf(first);
  const weekEnd = addDays(mondayOf(last), 6);
  const end = weekEnd < today ? weekEnd : today;
  const key = `${team}:${month}:${end}`;
  let stored = cache.get(key);
  if (!stored || stored.expires <= Date.now()) {
    let task = pending.get(key);
    if (!task) {
      task = (async () => {
        const { requestPancakeAnalytics } = require('./pancakeSales');
        const data = await requestPancakeAnalytics('analytics/sale', [
          ['since', new Date(`${weekStart}T00:00:00+07:00`).toISOString()],
          ['until', new Date(Math.min(now.getTime(), new Date(`${end}T23:59:59+07:00`).getTime())).toISOString()],
          ['split_by[]', 'User.id'], ['split_by[]', 'Time.day'],
          ['select_fields[]', 'price'], ['select_fields[]', 'shipping_fee'], ['select_fields[]', 'order_count'],
          ['user_type', team === 'sale' ? 'assign' : 'marketer'],
          ['success_status', '1'], ['success_record', 'inserted_at'],
        ]);
        return normalizeWeeklyRanks(data, weekStart, end);
      })();
      pending.set(key, task);
    }
    try {
      const data = await task;
      if (cache.size >= 24) cache.delete(cache.keys().next().value);
      stored = { data, expires: Date.now() + CACHE_MS };
      cache.set(key, stored);
    } finally { pending.delete(key); }
  }
  const result = {};
  for (const [week, ranks] of stored.data) {
    if (ranks.has(employeeId)) result[week] = ranks.get(employeeId);
  }
  return result;
}
module.exports = { mondayOf, normalizeWeeklyRanks, getWeeklyEmployeeRanks };
