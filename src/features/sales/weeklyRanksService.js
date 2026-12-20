import api from '../../services/api';
import {getScopedConvertedReport} from '../sale/scopedSaleReport';
import {scopedWeeklyRanks} from '../sale/scopedSaleModel.js';
import {daysInMonth,fullWeekRange,todayInBangkok} from './models/salesDashboardModel.js';

// Backend đã có /api/sales/weekly-ranks: dữ liệu Pancake gốc, xếp theo thứ Hai–Chủ Nhật.
// Chìa khoá là ngày thứ Hai; tuần giao tháng có thể có ngày bắt đầu ở tháng trước.
export async function fetchWeeklyRanks(month, employeeId, team, signal, systemIds) {
  if (systemIds !== undefined) {
    const today=todayInBangkok();
    const first=month+'-01';
    if(first>today)return {};
    const last=month+'-'+String(daysInMonth(month)).padStart(2,'0');
    const start=fullWeekRange(first).startDate;
    const end=fullWeekRange(last).endDate;
    const report=await getScopedConvertedReport(start,end<today?end:today,team==='sale'?'assign':'marketer',systemIds,signal);
    return scopedWeeklyRanks(report,employeeId,team);
  }
  const { data } = await api.get('/sales/weekly-ranks', {
    params: { month, employeeId, team }, signal, timeout: 60000,
  });
  if (data?.success !== true || data.month !== month || data.employeeId !== employeeId ||
      data.team !== team || !data.ranks || typeof data.ranks !== 'object' || Array.isArray(data.ranks)) {
    throw new Error('Xếp hạng tuần không hợp lệ.');
  }
  for (const [monday, rank] of Object.entries(data.ranks)) {
    const date = new Date(`${monday}T00:00:00.000Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(monday) || !Number.isFinite(date.getTime()) ||
        date.toISOString().slice(0, 10) !== monday || date.getUTCDay() !== 1 ||
        !Number.isSafeInteger(rank) || rank < 1) {
      throw new Error('Xếp hạng tuần không hợp lệ.');
    }
  }
  return data.ranks;
}
