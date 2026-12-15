'use strict';
// V19.56: Chi tiết đơn tạo trong khoảng ngày đang chọn trên bảng xếp hạng.
// Chỉ dùng API orders với các tham số đã công bố; lọc nhân viên ở backend.
// Không trả thông tin khách hàng, khóa API, địa chỉ hay số điện thoại.
const {
  DayOrdersError, validDate, bangkokToday, bangkokDateFromMs,
  getAssignedIds, parseCreatedAtMs, normalizeOrder,
} = require('./dayOrderDetails');

const API_BASE = 'https://pos.pages.fm/api/v1/shops';
const PAGE_SIZE = 100;
const MAX_PAGES = 400; // Chặn quét không giới hạn; trả truncated nếu chưa đủ.
const MAX_DAYS = 366;
const PAGE_CONCURRENCY = 5;

function dayStartSeconds(date) {
  return Math.floor(Date.parse(`${date}T00:00:00+07:00`) / 1000);
}
function daysBetween(start, end) {
  return Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86400000) + 1;
}
function validateEmployeeRange({ start, end, employeeId, team }, now = new Date()) {
  if (!validDate(start) || !validDate(end) || start > end)
    throw new DayOrdersError('Khoảng ngày không hợp lệ.', 400);
  if (daysBetween(start, end) > MAX_DAYS)
    throw new DayOrdersError('Khoảng ngày quá dài. Hãy chọn tối đa 366 ngày.', 400);
  if (!['marketing', 'sale'].includes(team))
    throw new DayOrdersError('Loại báo cáo không hợp lệ.', 400);
  if (typeof employeeId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(employeeId))
    throw new DayOrdersError('Mã nhân viên không hợp lệ.', 400);
  const today = bangkokToday(now);
  return { start, end, employeeId, team, effectiveEnd: end > today ? today : end, future: start > today };
}
async function fetchPancakeJson(fetchImpl, url) {
  let response;
  try {
    response = await fetchImpl(url, { headers: { Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(20000) });
  } catch {
    throw new DayOrdersError('Không kết nối được API Pancake.');
  }
  if (response.status === 401 || response.status === 403)
    throw new DayOrdersError('Pancake từ chối quyền xem đơn hàng; kiểm tra API key.');
  if (response.status === 429)
    throw new DayOrdersError('Pancake giới hạn lượt gọi, vui lòng thử lại sau.', 503);
  if (!response.ok)
    throw new DayOrdersError(`Pancake trả lỗi HTTP ${response.status}.`);
  try { return await response.json(); }
  catch { throw new DayOrdersError('Pancake trả dữ liệu không phải JSON.'); }
}

function createEmployeeOrderRangeService({ fetchImpl = fetch, now = () => new Date(), maxPages = MAX_PAGES } = {}) {
  async function getPage(shop, apiKey, start, end, page) {
    const url = new URL(`${API_BASE}/${shop}/orders`);
    for (const [name, value] of [
      ['api_key', apiKey], ['page_size', PAGE_SIZE], ['page_number', page],
      ['updateStatus', 'inserted_at'],
      ['startDateTime', dayStartSeconds(start)],
      ['endDateTime', dayStartSeconds(end) + 86400 - 1],
      ['option_sort', 'inserted_at_desc'], ['include_removed', 0],
    ]) url.searchParams.set(name, String(value));
    const json = await fetchPancakeJson(fetchImpl, url);
    if (json?.success !== true || !Array.isArray(json.data))
      throw new DayOrdersError('Pancake trả danh sách đơn không hợp lệ.');
    return json;
  }

  async function load({ start, end, employeeId, team }) {
    const input = validateEmployeeRange({ start, end, employeeId, team }, now());
    const summary = {
      start, end, effectiveEnd: input.effectiveEnd, team, employeeId,
      orders: [], future: input.future, truncated: false,
      scanned: 0, totalEntries: null, unassigned: 0,
      unmatchedEmployee: 0, outsideRange: 0, unknownDate: 0,
      basis: 'created_assigned', updatedAt: now().toISOString(),
    };
    if (input.future) return summary;
    const shop = String(process.env.PANCAKE_SHOP_ID || '').trim();
    const apiKey = String(process.env.PANCAKE_API_KEY || '').trim();
    if (!/^\d+$/.test(shop) || !apiKey)
      throw new DayOrdersError('Backend thiếu cấu hình API Pancake.', 503);
    const first = await getPage(shop, apiKey, start, input.effectiveEnd, 1);
    const announcedPages = Number(first.total_pages);
    const hasPageCount = Number.isSafeInteger(announcedPages) && announcedPages >= 0;
    const max = Math.max(1, Math.min(MAX_PAGES, Number(maxPages) || MAX_PAGES));
    const pageCount = hasPageCount ? Math.max(1, Math.min(announcedPages, max)) : max;
    const firstTotalEntries = Number(first.total_entries);
    summary.totalEntries = Number.isSafeInteger(firstTotalEntries) && firstTotalEntries >= 0 ? firstTotalEntries : null;
    const seen = new Set();
    let hitShortPage = first.data.length < PAGE_SIZE;
    function absorb(page) {
      for (const order of page.data) {
        if (!order || typeof order !== 'object') continue;
        const id = order.id == null ? String(order.system_id || '') : String(order.id);
        if (!id || seen.has(id)) continue;
        seen.add(id);
        summary.scanned++;
        const ms = parseCreatedAtMs(order.inserted_at);
        if (ms == null) { summary.unknownDate++; continue; }
        const d = bangkokDateFromMs(ms);
        if (d < start || d > input.effectiveEnd) { summary.outsideRange++; continue; }
        const ids = getAssignedIds(order, team);
        if (!ids.length) { summary.unassigned++; continue; }
        if (!ids.includes(employeeId)) { summary.unmatchedEmployee++; continue; }
        summary.orders.push(normalizeOrder(order, team, ms));
      }
    }
    absorb(first);
    for (let offset = 2; offset <= pageCount && (hasPageCount || !hitShortPage); offset += PAGE_CONCURRENCY) {
      const pages = Array.from({ length: Math.min(PAGE_CONCURRENCY, pageCount - offset + 1) }, (_, i) => offset + i);
      const results = await Promise.all(pages.map(page => getPage(shop, apiKey, start, input.effectiveEnd, page)));
      for (const page of results) {
        absorb(page);
        if (page.data.length < PAGE_SIZE) hitShortPage = true;
      }
    }
    summary.orders.sort((a, b) => b.createdAtMs - a.createdAtMs || String(b.id).localeCompare(String(a.id)));
    summary.truncated = hasPageCount ? announcedPages > max : !hitShortPage;
    return summary;
  }
  return { load };
}

module.exports = { createEmployeeOrderRangeService, validateEmployeeRange, dayStartSeconds, daysBetween };
