import { dailyRanksFromReport } from './models/dailyRankFromReport';
/**
 * V19.44 - Marketing Dashboard dùng đúng DOANH SỐ (salesThb), KHÔNG phải price.
 * Backend sale-report có sẵn công thức salesThb = price + shipping_fee.
 * Nếu phí vận chuyển không đủ thì convertSaleReport sẽ báo lỗi; không thay thế bằng price.
 */
import { getScopedConvertedReport } from '../sale/scopedSaleReport';
import { convertSaleReport } from '../sale/saleMarketingModel';
import { fetchSalesEmployees, fetchEmployeeTargets } from '../../services/salesService';
import { daysInMonth, todayInBangkok } from './models/salesDashboardModel';
import { hasSalesActivity, mergeEmployeeRoster, summarizeEmployeeTargets } from './models/employeeCoverage.js';

function lastDay(month) {
  return `${month}-${String(daysInMonth(month)).padStart(2, '0')}`;
}

function monthsBetween(start, end) {
  const months = [];
  const date = new Date(`${start.slice(0, 7)}-01T00:00:00.000Z`);
  while (date.toISOString().slice(0, 7) <= end.slice(0, 7) && months.length <= 13) {
    months.push(date.toISOString().slice(0, 7));
    date.setUTCMonth(date.getUTCMonth() + 1);
  }
  return months;
}

/** Cùng API thật của Pancake với tab Sale, nhưng user_type = marketer. */
async function getMarketingSales(start, end, signal, warehouseId = '') {
  return getScopedConvertedReport(start,end,'marketer',warehouseId,signal);
}

// Kho chỉ lọc phạm vi nhân viên theo phát sinh thật, không dựa vào tên.
// Dùng cùng nguồn salesThb với báo cáo để tránh lệch bộ lọc giá tiền cũ.
export async function fetchMarketingRealSalesEmployees(warehouseId, month, signal, customStart, customEnd) {
  if (warehouseId===null) throw new Error('Chưa xác định đủ mã kho của hệ thống.');
  if (!warehouseId) return fetchSalesEmployees('', month, signal);
  const start = customStart || `${month}-01`;
  const today = todayInBangkok();
  const end = customEnd || (lastDay(month) < today ? lastDay(month) : today);
  if (start > end) return [];
  const report = await getMarketingSales(start, end, signal, warehouseId);
  // Preserve authentic named employees returned by the report, including 0 THB with orders.
  return mergeEmployeeRoster([], report.rows.filter(hasSalesActivity));
}

export async function fetchMarketingRealSalesDaily(month, employeeId, signal, systemIds) {
  const start = `${month}-01`;
  const today = todayInBangkok();
  const end = lastDay(month) < today ? lastDay(month) : today;
  if (start > end) return { rows: [], updatedAt: null, measureLabel: 'Doanh số' };
  const data = await getMarketingSales(start, end, signal, systemIds);
  return {
    rows: data.employeeDaily.filter((row) => row.employeeId === employeeId),
    dailyRanks: dailyRanksFromReport(data, employeeId, 'marketing'),
    updatedAt: data.updatedAt,
    measureLabel: 'Doanh số',
  };
}

export async function fetchMarketingRealSalesRanking(start, end, signal, systemIds) {
  const data = await getMarketingSales(start, end, signal, systemIds);
  const months = monthsBetween(start, end);
  let targetMaps = null;
  let targetError = false;
  try {
    const targets = await Promise.all(months.map((month) => fetchEmployeeTargets(month, signal)));
    targetMaps = targets.map((target) => target.targets);
  } catch (error) {
    if (signal?.aborted) throw error;
    targetError = true;
  }
  const targetCoverage = summarizeEmployeeTargets(targetMaps || [], months);
  const rows = data.rows
    .filter((row) => row.employeeId !== '__unassigned__')
    .map((row) => {
      const goals = targetMaps?.map((targets, index) => targets[`${row.employeeId}:${months[index]}`]);
      const targetVnd = goals?.length && goals.every((goal) => Number.isSafeInteger(goal) && goal > 0)
        ? goals.reduce((sum, amount) => sum + amount, 0) : null;
      return { ...row, targetVnd, completion: null };
    })
    .sort((a, b) => b.revenueThb - a.revenueThb || a.name.localeCompare(b.name, 'vi') || a.employeeId.localeCompare(b.employeeId));
  return { rows, ...targetCoverage, updatedAt: data.updatedAt, targetError, measureLabel: 'Doanh số' };
}
