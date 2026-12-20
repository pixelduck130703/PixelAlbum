import { dailyRanksFromReport } from './models/dailyRankFromReport';
/**
 * V19.44 - Marketing Dashboard dùng đúng DOANH SỐ (salesThb), KHÔNG phải price.
 * Backend sale-report có sẵn công thức salesThb = price + shipping_fee.
 * Nếu phí vận chuyển không đủ thì convertSaleReport sẽ báo lỗi; không thay thế bằng price.
 */
import { getScopedConvertedReport } from '../sale/scopedSaleReport';
import { convertSaleReport } from '../sale/saleMarketingModel';
import { fetchSalesEmployees } from '../../services/salesService';
import { daysInMonth, todayInBangkok } from './models/salesDashboardModel';
import { hasSalesActivity, mergeEmployeeRoster } from './models/employeeCoverage.js';

function lastDay(month) {
  return `${month}-${String(daysInMonth(month)).padStart(2, '0')}`;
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
  // Pancake reporting never waits for Neon targets.
  const rows = data.rows.filter((row) => row.employeeId !== '__unassigned__')
    .map((row) => ({ ...row, targetVnd: null, completion: null }))
    .sort((a, b) => b.revenueThb - a.revenueThb || a.name.localeCompare(b.name, 'vi') || a.employeeId.localeCompare(b.employeeId));
  return { rows, updatedAt: data.updatedAt, measureLabel: 'Doanh số' };
}
