// Giữ chính xác loại chỉ số Pancake đang hiển thị; không trộn Tiền hàng và Doanh số.
export function convertSaleReport(report) {
  if (!report || !Array.isArray(report.rows) || !Array.isArray(report.employeeDaily)) {
    throw new Error('Backend Sale chưa trả dữ liệu nhân viên theo ngày. Hãy cập nhật backend từ V19.9.');
  }
  // Khong suy ra Doanh thu tu price, salesThb hay shipping_fee.
  // Backend V19.14 tra revenueThb truc tiep tu truong revenue cua Pancake.
  const rows = report.rows.map((row) => ({
    employeeId: row.employeeId, name: row.name, avatarUrl: row.avatarUrl || null, orders: row.orders,
    revenueThb: row.revenueThb,
  }));
  const employeeDaily = report.employeeDaily.map((row) => ({
    date: row.date, employeeId: row.employeeId, orders: row.orders,
    revenueThb: row.revenueThb,
  }));
  if ([...rows, ...employeeDaily].some((row) =>
    typeof row.revenueThb !== 'number' || !Number.isFinite(row.revenueThb))) {
    throw new Error('Pancake không trả đủ trường Doanh thu (revenue); không tự thay bằng Tiền hàng.');
  }
  const measureLabel = 'Tiền hàng';
  return { rows, employeeDaily, measureLabel, updatedAt: report.updatedAt };
}

export function saleEmployeesFromReport(converted) {
  return converted.rows.filter((row) => row.revenueThb > 0).map(({ employeeId, name, avatarUrl }) => ({ id: employeeId, name, avatarUrl: avatarUrl || null }));
}

export function saleRankingWithTargets(converted, targets = {}, month = '') {
  return converted.rows.map((row) => {
    const saved = month ? targets[`${row.employeeId}:${month}`] : null;
    const targetVnd = Number.isSafeInteger(saved) && saved > 0 ? saved : null;
    return { ...row, targetVnd, completion: null };
  });
}
