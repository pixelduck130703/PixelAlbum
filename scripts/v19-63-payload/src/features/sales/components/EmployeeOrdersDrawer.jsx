import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {orderInScope} from '../../dashboard-shared/systemScope.js';
import { fetchEmployeeOrders } from '../employeeOrdersService';
import './EmployeeOrdersDrawer.css';

const fmt = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
const getText = value => value == null ? '—' : String(value);
const showDate = iso => /^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? iso.split('-').reverse().join('/') : getText(iso);
const showTime = ms => {
  const n = Number(ms);
  if (ms == null || !Number.isFinite(n)) return '—';
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Bangkok', day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  }).format(n);
};
function errorMessage(error) {
  if (error?.response?.status === 404) return 'Backend chưa có API đơn hàng theo khoảng ngày. Cần triển khai backend V19.56.';
  if (error?.response?.status === 401 || error?.response?.status === 403) return 'Chưa có quyền xem đơn hàng. Cần đăng nhập hoặc cấu hình quyền đọc báo cáo trên backend.';
  if (error?.response?.status === 429) return 'API đang giới hạn lượt gọi. Hãy thử lại sau.';
  return error?.response?.data?.message || (error?.code === 'ERR_NETWORK' ? 'Không kết nối được backend.' : error?.message) || 'Không tải được đơn hàng.';
}
function safeCsvCell(v) {
  let s = String(v ?? '');
  if (/^[=+@\-\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replaceAll('"', '""') + '"';
}
function downloadCsv({ employeeName, start, end, rows }) {
  const headings = ['Mã đơn', 'Thời gian tạo (Bangkok)', 'Giá trị đơn THB', 'Trạng thái', 'Số SP', 'Cơ sở', 'Nguồn'];
  const table = [headings, ...rows.map(o => [o.displayId || o.id, showTime(o.createdAtMs), o.amountThb, o.statusName, o.quantity, o.warehouseName, o.source])];
  const contents = '\uFEFF' + table.map(row => row.map(safeCsvCell).join(',')).join('\r\n');
  const blob = new Blob([contents], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `don-hang-nhan-vien-${start}_${end}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function EmployeeOrdersDrawer({ employee, start, end, team = 'marketing', warehouseOptions = [], systemIds, onClose }) {
  const employeeId = employee?.employeeId || '';
  const employeeName = employee?.name || 'Nhân viên';
  const [dataState, setDataState] = useState({ key: '', loading: false, data: null, error: '' });
  const [retry, setRetry] = useState(0);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [sort, setSort] = useState('newest');
  const [visibleCount, setVisibleCount] = useState(50);
  const panelRef = useRef(null);
  const closeRef = useRef(null);
  const returnFocusRef = useRef(null);
  const key = `${team}:${employeeId}:${start}:${end}`;

  useEffect(() => {
    returnFocusRef.current = document.activeElement;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    function onKey(event) {
      if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation?.(); onClose(); return; }
      if (event.key !== 'Tab' || !panelRef.current) return;
      const focusable = Array.from(panelRef.current.querySelectorAll('button:not([disabled]),input:not([disabled]),select:not([disabled]),[tabindex="0"]')).filter(el => el.getClientRects().length);
      if (!focusable.length) return;
      if (event.shiftKey && document.activeElement === focusable[0]) { event.preventDefault(); focusable[focusable.length - 1].focus(); }
      else if (!event.shiftKey && document.activeElement === focusable[focusable.length - 1]) { event.preventDefault(); focusable[0].focus(); }
    }
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = oldOverflow; returnFocusRef.current?.focus?.(); };
  }, [onClose]);
  useEffect(() => { setSearch(''); setStatus('all'); setSort('newest'); setVisibleCount(50); }, [key]);
  useEffect(() => {
    if (!employeeId) return;
    const controller = new AbortController();
    setDataState({ key, loading: true, data: null, error: '' });
    fetchEmployeeOrders({ start, end, employeeId, team, signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setDataState({ key, loading: false, data, error: '' }); })
      .catch(error => { if (!controller.signal.aborted) setDataState({ key, loading: false, data: null, error: errorMessage(error) }); });
    return () => controller.abort();
  }, [key, start, end, employeeId, team, retry]);

  const warehouseNames = useMemo(() => new Map(warehouseOptions.map(w => [String(w.id), w.name])), [warehouseOptions]);
  const data = dataState.key === key ? dataState.data : null;
  const loading = dataState.key !== key || dataState.loading;
  const orders = useMemo(() => (data?.orders || []).filter(o=>orderInScope(o,systemIds)).map(o => ({ ...o, warehouseName: warehouseNames.get(String(o.warehouseId)) || o.warehouseId || '—' })), [data, warehouseNames,systemIds]);
  const statuses = useMemo(() => [...new Set(orders.map(o => o.statusName).filter(Boolean))], [orders]);
  const filtered = useMemo(() => {
    const q = search.toLocaleLowerCase('vi').trim();
    return orders.filter(o => (status === 'all' || o.statusName === status) && (!q || String(o.displayId || o.id || '').toLocaleLowerCase('vi').includes(q)))
      .sort((a, b) => {
        if (sort === 'price_desc') return (b.amountThb ?? -Infinity) - (a.amountThb ?? -Infinity);
        if (sort === 'price_asc') return (a.amountThb ?? Infinity) - (b.amountThb ?? Infinity);
        const diff = (Number(b.createdAtMs) || 0) - (Number(a.createdAtMs) || 0);
        return sort === 'oldest' ? -diff : diff;
      });
  }, [orders, search, status, sort]);
  const amountComplete = orders.every(o => o.amountThb != null);
  const amount = orders.reduce((sum, o) => sum + (Number(o.amountThb) || 0), 0);

  return createPortal(
    <div className="sd-employee-orders-backdrop sd-day-drawer-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <aside ref={panelRef} className="sd-day-drawer sd-employee-orders-panel" role="dialog" aria-modal="true" aria-labelledby="sd-employee-orders-title">
        <header className="sd-day-drawer-header">
          <div>
            <small className="sd-day-drawer-eyebrow">CHI TIẾT ĐƠN HÀNG · {team === 'sale' ? 'SALE' : 'MARKETING'}</small>
            <h2 id="sd-employee-orders-title">{employeeName}</h2>
            <p>{showDate(start)} – {showDate(end)} · Múi giờ Asia/Bangkok</p>
          </div>
          <button ref={closeRef} type="button" className="sd-day-drawer-close" aria-label="Đóng danh sách đơn hàng" onClick={onClose}>✕</button>
        </header>
        <div className="sd-day-drawer-body">
          <p className="sd-day-drawer-explain">Chỉ hiện đơn <strong>được tạo trong khoảng ngày này và đang gắn đúng mã nhân viên</strong> theo dữ liệu Pancake POS. Không đưa đơn của nhân viên khác vào danh sách. {systemIds!==undefined && 'Chỉ hiển thị đơn thuộc các kho trong hệ thống đã chọn.'}</p>
          {loading && <p className="sd-day-drawer-info" role="status">Đang tìm đơn hàng thuộc {employeeName} trên Pancake… Khoảng ngày dài có thể cần tải nhiều trang.</p>}
          {!loading && dataState.error && <div className="sd-day-drawer-error" role="alert"><p>{dataState.error}</p><button type="button" onClick={() => setRetry(n => n + 1)}>Thử lại</button></div>}
          {!loading && data && <>
            <div className="sd-day-drawer-metrics">
              <div><small>Đơn trên bảng xếp hạng</small><strong>{employee.rankingOrders == null ? '—' : fmt.format(employee.rankingOrders)}</strong></div>
              <div><small>Đơn đúng nhân viên tìm thấy</small><strong>{fmt.format(orders.length)}</strong></div>
              <div><small>Giá trị đơn có chi tiết (THB)</small><strong>{amountComplete ? `฿${fmt.format(amount)}` : 'Chưa đủ dữ liệu'}</strong></div>
            </div>
            <p className="sd-day-drawer-info">Số đơn theo ngày tạo có thể khác số đơn báo cáo xếp hạng do trạng thái đơn, ngày ghi nhận hoặc nhân viên được thay đổi. Hai chỉ số được giữ riêng, không tự thêm đơn để khớp.</p>
            {data.truncated && <div className="sd-employee-orders-warning" role="alert"><strong>Danh sách có thể chưa đầy đủ.</strong> Pancake có quá nhiều trang dữ liệu; đã kiểm tra {fmt.format(data.scanned)} đơn. Không dùng kết quả này như tổng cuối cùng.</div>}
            {(data.unassigned > 0 || data.unknownDate > 0) && <p className="sd-employee-orders-note">Đã loại {fmt.format(data.unassigned || 0)} đơn không xác định người phụ trách và {fmt.format(data.unknownDate || 0)} đơn thiếu ngày tạo hợp lệ; không tự gán cho nhân viên này.</p>}
            <div className="sd-day-drawer-tools">
              <input type="search" aria-label="Tìm mã đơn" placeholder="Tìm mã đơn…" value={search} onChange={e => setSearch(e.target.value)} />
              <select aria-label="Lọc trạng thái đơn" value={status} onChange={e => setStatus(e.target.value)}><option value="all">Tất cả trạng thái</option>{statuses.map(s => <option key={s} value={s}>{s}</option>)}</select>
              <select aria-label="Sắp xếp đơn hàng" value={sort} onChange={e => setSort(e.target.value)}>
                <option value="newest">Mới nhất trước</option><option value="oldest">Cũ nhất trước</option><option value="price_desc">Giá trị cao nhất</option><option value="price_asc">Giá trị thấp nhất</option>
              </select>
              <button type="button" disabled={!filtered.length} onClick={() => downloadCsv({ employeeName, start, end, rows: filtered })}>Xuất CSV</button>
            </div>
            <div className="sd-day-drawer-table-scroll">
              <table className="sd-day-drawer-table">
                <thead><tr><th>Mã đơn</th><th>Thời gian tạo (Bangkok)</th><th>Giá trị THB</th><th>Trạng thái</th><th>SP</th><th>Cơ sở</th><th>Nguồn</th></tr></thead>
                <tbody>{filtered.slice(0, visibleCount).map((o, index) => <tr key={`${o.id}:${index}`}>
                  <td><strong>{o.displayId || o.id}</strong></td><td>{showTime(o.createdAtMs)}</td>
                  <td className="sd-day-drawer-money">{o.amountThb == null ? '—' : `฿${fmt.format(o.amountThb)}`}</td>
                  <td>{getText(o.statusName)}</td><td>{getText(o.quantity)}</td><td>{getText(o.warehouseName)}</td><td>{getText(o.source)}</td>
                </tr>)}</tbody>
              </table>
            </div>
            {!filtered.length && <p className="sd-day-drawer-info">{orders.length ? 'Không có đơn phù hợp với bộ lọc hiện tại.' : 'Không tìm thấy đơn tạo trong khoảng ngày đã chọn đang gắn đúng nhân viên này.'}</p>}
            {filtered.length > visibleCount && <button className="sd-day-drawer-more" type="button" onClick={() => setVisibleCount(c => c + 50)}>Xem thêm 50 đơn ({fmt.format(filtered.length - visibleCount)} còn lại)</button>}
            <p className="sd-day-drawer-caption">Hiển thị {fmt.format(Math.min(filtered.length, visibleCount))}/{fmt.format(filtered.length)} đơn phù hợp. Không trả thông tin cá nhân khách hàng. Dữ liệu dựa trên ngày tạo và người phụ trách hiện tại.</p>
          </>}
        </div>
      </aside>
    </div>,
    document.body,
  );
}
