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
