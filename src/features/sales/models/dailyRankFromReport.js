/**
 * V19.57 - Tính hạng ngày bằng CHÍNH dữ liệu sale-report/salesThb.
 * Cùng nguồn và quy tắc sắp xếp với bảng xếp hạng nhân viên khi chọn một ngày,
 * thay vì gọi riêng /sales/daily-ranks có thể lấy tập nhân viên khác.
 *
 * Lưu ý: hạng này tính trong phạm vi tất cả nhân viên, không áp dụng lựa chọn lọc
 * nhân viên/cơ sở của UI. Doanh số chỉnh tạm không làm thay đổi thứ hạng Pancake.
 */
export function dailyRanksFromReport(report, employeeId, team = 'marketing') {
  if (!report || !Array.isArray(report.rows) || !Array.isArray(report.employeeDaily)) {
    return {};
  }
  const staff = new Map(report.rows.map((row) => [String(row.employeeId), String(row.name || '')]));
  const byDate = new Map();
  for (const row of report.employeeDaily) {
    const id = String(row?.employeeId ?? '');
    const date = row?.date;
    const amount = Number(row?.revenueThb);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !id || !staff.has(id)) continue;
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const name = staff.get(id);
    if (team === 'marketing' && (id === '__unassigned__' || name.startsWith('Nhân viên ngoài danh sách ('))) continue;
    if (!byDate.has(date)) byDate.set(date, new Map());
    const perEmployee = byDate.get(date);
    perEmployee.set(id, (perEmployee.get(id) || 0) + amount);
  }
  const ranks = {};
  for (const [date, employees] of byDate) {
    const sorted = [...employees.entries()].map(([id, revenueThb]) => ({
      id, name: staff.get(id), revenueThb,
    })).sort((a, b) => b.revenueThb - a.revenueThb ||
      a.name.localeCompare(b.name, 'vi') || a.id.localeCompare(b.id));
    const index = sorted.findIndex((row) => row.id === String(employeeId));
    if (index >= 0) ranks[date] = index + 1;
  }
  return ranks;
}
