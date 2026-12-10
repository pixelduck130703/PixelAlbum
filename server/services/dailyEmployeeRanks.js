'use strict';
// Thứ hạng Tiền hàng (success.price) từng ngày, tính cho tất cả nhân viên.
// Một truy vấn analytics/sale theo User.id + Time.day cho mỗi tháng/loại nhân viên,
// sau đó chỉ trả thứ hạng của employeeId được yêu cầu.
const { monthRange } = require('./pancakeSales');

const cache = new Map();
const pending = new Map();
const TZ = '+07:00';
const CACHE_MS = 60_000;

function invalid(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}
function employeeIdOf(value) {
  if (value === null || value === undefined || value === '') return '';
  return typeof value === 'object' ? String(value.id ?? value.user_id ?? '') : String(value);
}
function normalizeDailyRanks(rows, start, end) {
  if (!Array.isArray(rows)) throw new Error('Pancake không trả dữ liệu xếp hạng theo ngày hợp lệ.');
  const all = new Map();
  for (const row of rows) {
    const date = row?.['Time.day'];
    const id = employeeIdOf(row?.['User.id']);
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date < start || date > end)
      throw new Error('Pancake trả ngày ngoài kỳ báo cáo.');
    if (!id || id === '__unassigned__') continue;
    if (!row.success) continue;
    const cents = Number.isFinite(row.success.price) && Number.isFinite(row.success.shipping_fee)
      ? row.success.price + row.success.shipping_fee : Number.NaN;
    if (typeof cents !== 'number' || !Number.isFinite(cents) || Math.abs(cents) > 1e14)
      throw new Error('Pancake trả Tiền hàng không hợp lệ.');
    if (!all.has(date)) all.set(date, new Map());
    const amounts = all.get(date);
    amounts.set(id, (amounts.get(id) || 0) + cents);
  }
  const ranks = new Map();
  for (const [date, amounts] of all) {
    const sorted = [...amounts.entries()].filter(([, cents]) => cents > 0)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const rankPerEmployee = new Map();
    let lastAmount = null;
    let previousRank = 0;
    sorted.forEach(([id, cents], index) => {
      if (cents !== lastAmount) { previousRank = index + 1; lastAmount = cents; }
      rankPerEmployee.set(id, previousRank);
    });
    ranks.set(date, rankPerEmployee);
  }
  return ranks;
}

async function getDailyEmployeeRanks(month, employeeId, team, options = {}) {
  if (team !== 'marketing' && team !== 'sale') throw invalid('Loại nhân viên phải là marketing hoặc sale.');
  if (typeof employeeId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(employeeId)) throw invalid('Mã nhân viên không hợp lệ.');
  // monthRange từ PancakeSales kiểm tra cú pháp tháng và chặn truy vấn tương lai.
  const { first, end } = monthRange(month, options.now || new Date());
  if (end < first) return {};
  const key = `${team}:${month}:${end}`;
  const now = Date.now();
  let stored = cache.get(key);
  if (!stored || stored.expires <= now) {
    let task = pending.get(key);
    if (!task) {
      task = (async () => {
        const { requestPancakeAnalytics } = require('./pancakeSales');
        if (typeof requestPancakeAnalytics !== 'function') {
          const error = new Error('Chưa cài kết nối analytics cho xếp hạng ngày.');
          error.status = 503;
          throw error;
        }
        const raw = await requestPancakeAnalytics('analytics/sale', [
          ['since', new Date(`${first}T00:00:00${TZ}`).toISOString()],
          ['until', new Date(Math.min((options.now || new Date()).getTime(), new Date(`${end}T23:59:59${TZ}`).getTime())).toISOString()],
          ['split_by[]', 'User.id'], ['split_by[]', 'Time.day'],
          ['select_fields[]', 'price'], ['select_fields[]', 'shipping_fee'], ['select_fields[]', 'order_count'],
          ['user_type', team === 'sale' ? 'assign' : 'marketer'],
          ['success_status', '1'], ['success_record', 'inserted_at'],
        ]);
        return normalizeDailyRanks(raw, first, end);
      })();
      pending.set(key, task);
    }
    try {
      const data = await task;
      if (cache.size >= 24) cache.delete(cache.keys().next().value);
      stored = { data, expires: Date.now() + CACHE_MS };
      cache.set(key, stored);
    } finally {
      pending.delete(key);
    }
  }
  const result = {};
  for (const [date, ranks] of stored.data) {
    if (ranks.has(employeeId)) result[date] = ranks.get(employeeId);
  }
  return result;
}
module.exports = { normalizeDailyRanks, getDailyEmployeeRanks };
