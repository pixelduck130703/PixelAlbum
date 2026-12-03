import api from '../../services/api';

// Xếp hạng trong từng tuần Thứ Hai–Chủ Nhật, so với toàn bộ nhân viên cùng đội.
export async function fetchWeeklyRanks(month, employeeId, team, signal) {
  const { data } = await api.get('/sales/weekly-ranks', {
    params: { month, employeeId, team }, signal, timeout: 60000,
  });
  if (data?.success !== true || data.month !== month || data.employeeId !== employeeId ||
      data.team !== team || !data.ranks || typeof data.ranks !== 'object' || Array.isArray(data.ranks)) {
    throw new Error('Xếp hạng theo tuần không hợp lệ.');
  }
  const entries = Object.entries(data.ranks);
  if (entries.some(([weekStart, value]) => !/^\d{4}-\d{2}-\d{2}$/.test(weekStart) ||
      new Date(`${weekStart}T00:00:00.000Z`).getUTCDay() !== 1 ||
      !Number.isSafeInteger(value) || value < 1)) {
    throw new Error('Xếp hạng theo tuần không hợp lệ.');
  }
  return data.ranks;
}
