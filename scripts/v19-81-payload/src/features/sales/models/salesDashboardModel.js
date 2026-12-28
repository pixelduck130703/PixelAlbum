// Tiện ích tính doanh số. Không gọi Pancake từ trình duyệt.
export const BUSINESS_TZ = 'Asia/Bangkok';
export const DEFAULT_EMPLOYEE_ID = 'fafeb8f7-7dd4-4cb2-b61c-6e8d8e4b64a6';

export function employeeTargetKey(employeeId, month) {
  return `${employeeId}:${month}`;
}

export function getEmployeeTarget(targets, employeeId, month) {
  const saved = targets?.[employeeTargetKey(employeeId, month)] ??
    (employeeId === DEFAULT_EMPLOYEE_ID ? targets?.[`hung:${month}`] : undefined);
  return Number.isSafeInteger(saved) && saved >= 0 ? saved : null;
}

export function parseTargetVnd(value) {
  const text = String(value).trim();
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)$/.test(text)) return null;
  const amount = Number(text.replace(/\./g, ''));
  return Number.isSafeInteger(amount) && amount >= 0 ? amount : null;
}

// Khi quản trị viên xóa ô và lưu, ghi 0 để bỏ mục tiêu đã đặt.
export function parseTargetDraft(value) {
  return String(value).trim() === '' ? 0 : parseTargetVnd(value);
}

export function normalizeEmployeeSearch(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().trim().replace(/\s+/g, ' ');
}

export const PROGRESS_COLORS = [
  '#F36B70', '#F68B68', '#F8A35A', '#F9B748', '#FBD044',
  '#FCE45B', '#E5E65E', '#B9DD5B', '#87D762', '#58CE68', '#28C66C',
];

export function todayInBangkok(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: BUSINESS_TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const get = (type) => parts.find((p) => p.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function daysInMonth(month) {
  const [year, m] = month.split('-').map(Number);
  return new Date(Date.UTC(year, m, 0)).getUTCDate();
}

export function shiftMonth(month, by) {
  const [year, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(year, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function progressColor(ratio) {
  const level = Math.max(0, Math.min(10, Math.floor((Number.isFinite(ratio) ? ratio : 0) * 10)));
  return PROGRESS_COLORS[level];
}

export function buildRows(month, dailyData) {
  const byDate = new Map(dailyData.map((item) => [item.date, item]));
  return Array.from({ length: daysInMonth(month) }, (_, i) => {
    const date = `${month}-${String(i + 1).padStart(2, '0')}`;
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
    const item = byDate.get(date);
    return { date, day: i + 1, weekday, recorded: Boolean(item), orders: item?.orders ?? null, revenueThb: item?.revenueThb ?? null };
  });
}

export function calculateSummary(rows, targetVnd, rate, today) {
  const hasTarget = Number.isSafeInteger(targetVnd) && targetVnd > 0;
  const recordedDays = rows.filter((row) => row.recorded).length;
  // Ngày hiện tại vẫn còn thời gian làm việc, chỉ loại các ngày trước hôm nay.
  // ISO YYYY-MM-DD so sánh đúng thứ tự ngày khi cùng định dạng.
  const daysLeft = rows.filter((row) => row.date >= today).length;
  // Chỉ lấy doanh thu của các ngày đã trọn vẹn để tính mức cần/ngày.
  // Không tính hôm nay hay các khoản dự kiến nhập tạm cho tương lai.
  const previousRevenueThb = rows.reduce(
    (sum, row) => sum + (row.date < today ? (row.revenueThb ?? 0) : 0), 0,
  );
  const previousRemainingVnd = hasTarget ? Math.max(0, targetVnd - previousRevenueThb * rate) : null;
  if (!recordedDays) return {
    orders: null, revenueThb: null, revenueVnd: null, remainingVnd: null, remainingThb: null,
    targetThb: hasTarget ? targetVnd / rate : null, ratio: null, daysLeft,
    needPerDay: hasTarget && daysLeft > 0 ? previousRemainingVnd / daysLeft : null,
    needThbPerDay: hasTarget && daysLeft > 0 ? previousRemainingVnd / rate / daysLeft : null,
    recordedDays, revenue750: null, revenue780: null,
  };
  const orders = rows.reduce((sum, row) => sum + (row.orders ?? 0), 0);
  const revenueThb = rows.reduce((sum, row) => sum + (row.revenueThb ?? 0), 0);
  const revenueVnd = revenueThb * rate;
  const remainingVnd = hasTarget ? Math.max(0, targetVnd - revenueVnd) : null;
  return {
    orders, revenueThb, revenueVnd, remainingVnd, remainingThb: hasTarget ? remainingVnd / rate : null,
    targetThb: hasTarget ? targetVnd / rate : null, ratio: hasTarget && targetVnd > 0 ? revenueVnd / targetVnd : null,
    daysLeft, needPerDay: hasTarget && daysLeft > 0 ? previousRemainingVnd / daysLeft : null,
    needThbPerDay: hasTarget && daysLeft > 0 ? previousRemainingVnd / rate / daysLeft : null,
    recordedDays,
    revenue750: revenueThb * 750, revenue780: revenueThb * 780,
  };
}

// V19.17: Tuần tài chính luôn là Thứ Hai–Chủ Nhật, kể cả giáp hai tháng.
// Các dòng ngoài tháng chỉ bổ sung tổng TUẦN, không ảnh hưởng tổng THÁNG.
export function calendarDayShift(date, offset) {
  const value = new Date(`${date}T00:00:00.000Z`);
  if (Number.isNaN(value.getTime())) throw new Error('Ngày không hợp lệ');
  value.setUTCDate(value.getUTCDate() + offset);
  return value.toISOString().slice(0, 10);
}
export function fullWeekRange(date) {
  const day = new Date(`${date}T00:00:00.000Z`).getUTCDay();
  const startDate = calendarDayShift(date, -(day + 6) % 7);
  return { startDate, endDate: calendarDayShift(startDate, 6) };
}
// Nhóm cột/hàng trong tháng theo thứ Hai–Chủ Nhật.
// Khi có adjacentRows, tổng tuần gồm cả các ngày giáp tháng; khi bỏ tham số,
// giữ cách tính cũ chỉ trong tháng cho các hàm gọi tương thích.
export function groupWeeklyRows(rows, rate, adjacentRows, adjacentReady = { previous: true, next: true }) {
  // Hai tham số bổ sung là tùy chọn để giữ tương thích với các chỗ gọi cũ.
  const groups = [];
  let days = [];
  const expanded = adjacentRows === undefined ? null : new Map(adjacentRows.map((row) => [row.date, row]));
  rows.forEach((row, index) => {
    days.push(row);
    if (row.weekday !== 0 && index !== rows.length - 1) return;
    if (expanded === null) {
      const recorded = days.some((item) => item.recorded);
      groups.push({ startDate: days[0].date, endDate: row.date, rows: days,
        hasForecast: days.some(item => item.recorded && item.temporaryForecast),
        totalVnd: recorded ? days.reduce((sum, item) => sum + (item.revenueThb ?? 0) * rate, 0) : null });
    } else {
      const { startDate, endDate } = fullWeekRange(days[0].date);
      const needsPrevious = startDate < rows[0].date;
      const needsNext = endDate > rows[rows.length - 1].date;
      const pending = (needsPrevious && !adjacentReady.previous) || (needsNext && !adjacentReady.next);
      let sum = 0;
      let recorded = false;
      let hasForecast = false;
      const inMonth = new Map(days.map((item) => [item.date, item]));
      for (let date = startDate; date <= endDate; date = calendarDayShift(date, 1)) {
        const value = inMonth.get(date) || expanded.get(date);
        if (value?.recorded) {
          recorded = true;
          if (value.temporaryForecast) hasForecast = true;
          sum += (value.revenueThb ?? 0) * rate;
        }
      }
      groups.push({ startDate, endDate, rows: days, totalVnd: pending || !recorded ? null : sum, pending, hasForecast });
    }
    days = [];
  });
  return groups;
}

// Single THB amount for both the weekly table and the chart header.
// Keep the original whole-week total and wait rather than presenting a partial total.
export function weeklyRevenueThb(week, rate) {
  return week.pending || !Number.isFinite(week.totalVnd) || !Number.isFinite(rate) || rate <= 0
    ? null : week.totalVnd / rate;
}

// A single formatter for the daily table and chart header. The weekly rank
// comes from the original Pancake report (Monday–Sunday), not the chart total.
// Preserve the table's pending / unavailable rule for weeks across months.
export function weeklyRankForGroup(week, ranks) {
  if (week.pending || week.totalVnd === null) return '—';
  const rank = ranks?.[week.startDate];
  return Number.isSafeInteger(rank) && rank > 0 ? `#${rank}` : '—';
}

// CSV vẫn ghi tổng tại ngày cuối tuần để không cộng trùng doanh số.
export function weeklyTotals(rows, rate) {
  return new Map(groupWeeklyRows(rows, rate).map((week) => [week.endDate, week.totalVnd]));
}

const compactNumber = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1, useGrouping: false });
export function formatChartRevenue(value) {
  if (!Number.isFinite(value)) return '';
  const magnitude = Math.abs(value);
  if (magnitude >= 999_950) return `${compactNumber.format(value / 1_000_000)}M`;
  if (magnitude >= 1_000) return `${compactNumber.format(value / 1_000)}K`;
  return compactNumber.format(value);
}
