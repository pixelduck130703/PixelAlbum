// Đường biểu đồ đo bằng THB (cùng đơn vị với cột doanh thu).
// “Trung bình/ngày” = doanh thu từ đầu tháng đến hết hôm qua / số ngày đã qua,
// bao gồm các ngày không phát sinh đơn. Không lấy doanh thu hôm nay hoặc tương lai.
// “Mỗi ngày cần” = (mục tiêu tháng - doanh thu đến hết hôm qua) / số ngày
// từ hôm nay đến hết tháng, tính cả hôm nay nếu tháng vẫn đang diễn ra.
export function calculateSalesChartGuides(rows, today, targetVnd, rate) {
  const elapsed = rows.filter((row) => row.date < today);
  const remainingDays = rows.filter((row) => row.date >= today).length;
  const previousRevenueThb = elapsed.reduce((sum, row) => sum + (row.revenueThb ?? 0), 0);
  const averageThb = elapsed.length > 0 ? previousRevenueThb / elapsed.length : null;
  const hasTarget = Number.isSafeInteger(targetVnd) && targetVnd > 0;
  const hasRate = Number.isFinite(rate) && rate > 0;
  const neededThb = hasTarget && hasRate && remainingDays > 0
    ? Math.max(0, (targetVnd / rate) - previousRevenueThb) / remainingDays
    : null;
  return { averageThb, neededThb, elapsedDays: elapsed.length, remainingDays };
}

// Only the visible guide lines may affect the Y scale. The actual target and
// daily-needed KPI remain unchanged; the cutoff applies to the chart alone.
export const MAX_CHART_NEEDED_THB = 50_000;

export function calculateSalesChartLayout(rows, guides) {
  const averageThb = Number.isFinite(guides.averageThb) ? guides.averageThb : null;
  // Preserve the amount for the legend, independently of the plotted line.
  const neededThb = Number.isFinite(guides.neededThb) ? guides.neededThb : null;
  const neededLineThb = neededThb !== null && neededThb <= MAX_CHART_NEEDED_THB ? neededThb : null;
  const scale = Math.max(
    1,
    ...rows.map(row => row.recorded && Number.isFinite(row.revenueThb) ? row.revenueThb : 0),
    averageThb ?? 0,
    neededLineThb ?? 0,
  ) * 1.12;
  return { averageThb, neededThb, neededLineThb, scale };
}

export function salesChartHeightPercent(value, scale) {
  if (!Number.isFinite(value) || !Number.isFinite(scale) || scale <= 0) return 0;
  return Math.max(0, Math.min(100, value / scale * 100));
}

// Chart week headers match exactly the month dates plotted in each week.
// Do not use week.totalVnd: the daily table can include days from adjacent months.
export function chartWeekTotalThb(week) {
  const known = week.rows.filter(row => row.recorded && Number.isFinite(row.revenueThb));
  return known.length ? known.reduce((sum, row) => sum + row.revenueThb, 0) : null;
}
