import api from '../../services/api';

// Chỉ trả về thứ hạng của nhân viên được chọn trong từng ngày.
export async function fetchDailyRanks(month, employeeId, team, signal) {
  const { data } = await api.get('/sales/daily-ranks', {
    params: { month, employeeId, team }, signal, timeout: 60000,
  });
  if (data?.success !== true || data.month !== month || data.employeeId !== employeeId ||
      data.team !== team || !data.ranks || typeof data.ranks !== 'object' || Array.isArray(data.ranks)) {
    throw new Error('Xếp hạng theo ngày không hợp lệ.');
  }
  const entries = Object.entries(data.ranks);
  if (entries.some(([date, value]) => !/^\d{4}-\d{2}-\d{2}$/.test(date) || !date.startsWith(`${month}-`) ||
      !Number.isSafeInteger(value) || value < 1)) {
    throw new Error('Xếp hạng theo ngày không hợp lệ.');
  }
  return data.ranks;
}
