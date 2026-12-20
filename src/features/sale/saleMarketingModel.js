import { hasSalesActivity } from '../sales/models/employeeCoverage.js';
// Giữ chính xác loại chỉ số Pancake đang hiển thị; không trộn Tiền hàng và Doanh số.
export function convertSaleReport(report) {
  if (!report || !Array.isArray(report.rows) || !Array.isArray(report.employeeDaily)) {
    throw new Error('Backend Sale chưa trả dữ liệu nhân viên theo ngày. Hãy cập nhật backend từ V19.9.');
  }
  // Khong suy ra Doanh thu tu price, salesThb hay shipping_fee.
  // Backend V19.14 tra revenueThb truc tiep tu truong revenue cua Pancake.
  const rows = report.rows.map((row) => ({
    employeeId: row.employeeId, name: row.name, avatarUrl: row.avatarUrl || null, orders: row.orders,
    revenueThb: row.salesThb,
  }));
  const employeeDaily = report.employeeDaily.map((row) => ({
    date: row.date, employeeId: row.employeeId, orders: row.orders,
    revenueThb: row.salesThb,
  }));
  if ([...rows, ...employeeDaily].some((row) =>
    typeof row.revenueThb !== 'number' || !Number.isFinite(row.revenueThb))) {
    throw new Error('Thiếu shipping_fee nên chưa tính được Doanh số thật từ Pancake. Không tự thay bằng Tiền hàng.');
  }
  const measureLabel = 'Doanh số';
  rows.sort((a, b) => b.revenueThb - a.revenueThb || a.name.localeCompare(b.name, 'vi'));
  return { rows, employeeDaily, measureLabel, updatedAt: report.updatedAt };
}

export function saleEmployeesFromReport(converted) {
  return converted.rows.filter((row) => hasSalesActivity(row)).map(({ employeeId, name, avatarUrl }) => ({ id: employeeId, name, avatarUrl: avatarUrl || null }));
}

export function saleRankingWithTargets(converted, targets = {}, month = '') {
  return converted.rows.map((row) => {
    const saved = month ? targets[`${row.employeeId}:${month}`] : null;
    const targetVnd = Number.isSafeInteger(saved) && saved > 0 ? saved : null;
    return { ...row, targetVnd, completion: null };
  });
}
