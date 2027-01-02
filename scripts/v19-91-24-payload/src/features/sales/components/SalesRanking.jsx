import { useForegroundLoading } from '../../dashboard-shared/DashboardLoadingNotice';
import { useEffect, useMemo, useRef, useState } from 'react';
import EmployeeSearch from './EmployeeSearch';
import DashboardSystemFilter from '../../dashboard-shared/DashboardSystem';
import ReportPeriodPicker from '../../dashboard-shared/ReportPeriodPicker';
import EmployeeAvatar from './EmployeeAvatar';
import EmployeeOrdersDrawer from './EmployeeOrdersDrawer'; // V19_56_EMPLOYEE_ORDERS
import AnimatedNumber, { useRevealOnView } from '../../dashboard-shared/AnimatedNumber';
import { ShoppingCart, Coins } from 'lucide-react';
import { normalizeEmployeeSearch, progressColor, todayInBangkok } from '../models/salesDashboardModel';
import { PERIODS, rankingRange, rankingRangeError, filterRanking, rankingShowsCompletion } from '../models/salesRankingModel';
import { fetchSalesEmployees, fetchSalesRanking, fetchEmployeeTargets, salesErrorMessage } from '../../../services/salesService';
import { SALES_FILTER_KEYS, readRankingFilters, saveSalesFilters, resolveWarehouseChoice } from '../utils/salesFilterStorage';
import { fetchSaleMarketingEmployees, fetchSaleMarketingRanking, fetchSaleMarketingTargets } from '../../sale/saleMarketingAdapter';
import { fetchMarketingRealSalesRanking, fetchMarketingRealSalesEmployees } from '../realSalesAdapter';
import {systemWarehouseChoice} from '../../dashboard-shared/systemScope.js';
import { mergeEmployeeRoster, eligibleEmployees, rankingRowsForEmployees } from '../models/employeeCoverage.js';

import TargetOfflineNotice from './TargetOfflineNotice';
import { attachRankingTargets, rankingTargetMonths, targetResult, TARGET_SYNC_PENDING, isTargetDbUnavailable } from '../models/targetAvailability.js';

const format = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
const money = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 });
const displayDate = (d) => d.split('-').reverse().join('/');

function MultiEmployees({ employees, searchEmployees = employees, selected, onChange, disabled }) {
  const [query, setQuery] = useState('');
  const ids = selected === null ? employees.map((p) => p.id) : selected;
  const active = new Set(ids);
  const count = employees.filter((p) => active.has(p.id)).length;
  const normalizedQuery = normalizeEmployeeSearch(query);
  const visible = (normalizedQuery ? searchEmployees : employees).filter((p) => normalizeEmployeeSearch(p.name).includes(normalizedQuery) || normalizeEmployeeSearch(p.id).includes(normalizedQuery));
  function toggle(id) { onChange(active.has(id) ? ids.filter((v) => v !== id) : [...ids, id]); }
  return <div className="sd-field sd-ranking-people">
    <span>NHÂN VIÊN (CHỌN NHIỀU)</span>
    <details className="sd-ranking-picker" onToggle={(e) => { if (!e.currentTarget.open) setQuery(''); }}>
      <summary aria-disabled={disabled}>
        <span className="sd-ranking-picker-label">{disabled ? 'Chưa tải nhân viên' : selected === null ? `Tất cả nhân viên (${count})` : `Đã chọn ${count}/${employees.length} nhân viên`}</span>
        <svg className="sd-ranking-picker-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
      </summary>
      <div className="sd-ranking-menu">
        <input type="search" placeholder="Tìm tên nhân viên..." aria-label="Tìm nhiều nhân viên" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="sd-ranking-actions"><button type="button" disabled={disabled} onClick={() => onChange(null)}>Chọn tất cả</button><button type="button" disabled={disabled} onClick={() => onChange([])}>Bỏ chọn tất cả</button></div>
        <div className="sd-ranking-options">{visible.length ? visible.map((p) => <label key={p.id}><input type="checkbox" disabled={disabled} checked={active.has(p.id)} onChange={() => toggle(p.id)}/><EmployeeAvatar name={p.name} src={p.avatarUrl}/><span className="sd-employee-picker-name">{p.name}</span></label>) : <p>{!normalizedQuery && searchEmployees.length ? 'Gõ tên để tìm nhân viên trong danh sách cơ sở.' : 'Không tìm thấy nhân viên.'}</p>}</div>
        <small>{count} nhân viên được chọn · Bấm tiêu đề để đóng</small>
      </div>
    </details>
  </div>;
}

export default function SalesRanking({ warehouseOptions, system='all', systemIds, warehousesReady=true, warehouseError='', refresh, manualRefresh=0, onForegroundLoadingChange, rate = 780, team = 'marketing', onErrorChange, onSystemChange, viewMode, setViewMode, expanded, setExpanded }) {
  const isSale = team === 'sale';
  const baseRankingKey = isSale ? 'pixelalbum-sale-ranking-filters-v1' : SALES_FILTER_KEYS.ranking;
  const savedRankingKey=baseRankingKey+':system-v1:'+system;
  const today = todayInBangkok();
  const [initialFilters] = useState(() => readRankingFilters(today,{getItem:()=>{
    const saved=JSON.parse(localStorage.getItem(savedRankingKey)||'null');
    const previous=JSON.parse(localStorage.getItem(baseRankingKey)||'{}');
    const dates=JSON.parse(localStorage.getItem(baseRankingKey+':system-dates')||'{}');
    return JSON.stringify({period:previous?.period,customStart:previous?.customStart,customEnd:previous?.customEnd,warehouseChoice:'',selected:null,...saved,...dates});
  }}));
  const [warehouseChoice, setWarehouse] = useState(initialFilters.warehouseChoice ?? '');
  const warehouseId = !warehousesReady || systemIds===null ? null : systemWarehouseChoice(warehouseChoice,warehouseOptions);
  const employeeWarehouseScope=warehouseId||systemIds||'';
  const [savedSelection, setSelected] = useState(initialFilters.selected);
  const selected = warehouseChoice !== null && warehouseId !== warehouseChoice ? null : savedSelection;
  const [period, setPeriod] = useState(initialFilters.period);
  const [customStart, setCustomStart] = useState(initialFilters.customStart);
  const [customEnd, setCustomEnd] = useState(initialFilters.customEnd);
  const [retry, setRetry] = useState(0);
  // Mặc định là danh sách; chuyển chế độ không làm thay đổi bộ lọc hay dữ liệu API.
  const [selectedEmployee, setSelectedEmployee] = useState(null);
  const panelRef = useRef(null);
  const expandButtonRef = useRef(null);
  const [employeeState, setEmployeeState] = useState({ scope: null, items: [], error: '' });
  const [targetState, setTargetState] = useState({ key: '', targets: null, error: '' });
  const [report, setReport] = useState({ key: '', data: null, error: '', version: '' });
  const [start, end] = rankingRange(period, today, customStart, customEnd);
  useEffect(() => { setSelectedEmployee(null); }, [start, end, team]);
  const [rankingRevealRef, rankingVisible] = useRevealOnView(`${team}:${start}:${end}:${warehouseId}`);
  const invalid = rankingRangeError(start, end, today);
  const showCompletion = rankingShowsCompletion(period);
  const lookupMonth = !invalid && start.slice(0, 7) === end.slice(0, 7) ? start.slice(0, 7) : undefined;
  const lookupStart = lookupMonth ? undefined : start;
  const lookupEnd = lookupMonth ? undefined : end;
  const scope = warehouseId === null || invalid ? null : warehouseId ? `${warehouseId}:${lookupMonth || `${lookupStart}:${lookupEnd}`}` : 'all';
  const key = `${start}:${end}`;
  const version = `${key}:${refresh}:${retry}`;
  const employees = useMemo(() => scope !== null && employeeState.scope === scope ? employeeState.items : [], [employeeState, scope]);
  const employeeError = scope !== null && employeeState.scope === scope ? employeeState.error : '';
  const employeeReady = scope !== null && employeeState.scope === scope && !employeeError;
  const targetKey = `${team}:${key}`;
  const targetMonths = useMemo(() => invalid ? [] : rankingTargetMonths(team, start, end), [invalid, team, start, end]);
  const data = useMemo(() => attachRankingTargets(!invalid && report.key === key ? report.data : null, targetState, targetMonths, targetKey), [invalid, report, key, targetState, targetMonths, targetKey]);
  const targetEmptyLabel = data?.targetError ? (data.targetOffline ? 'Đang đồng bộ' : 'Chưa xác nhận') : data?.targetPending ? 'Đang tải' : 'Chưa đặt';
  const error = !invalid && report.key === key ? report.error : '';
  // V19.62: merge named actual report rows and roster. Keep the chosen
  // warehouse scope; allow searching for roster members without a current sale.
  const searchableEmployees = useMemo(() => data && scope !== null
    ? mergeEmployeeRoster(employees, data.rows, warehouseId === '', isSale) : [], [employees, data, warehouseId, scope, isSale]);
  const activeEmployees = useMemo(() => data ? eligibleEmployees(
    searchableEmployees, data.rows, data.targetEmployeeIds || [], selected || [], !isSale,
  ) : [], [data, searchableEmployees, selected, isSale]);
  const rows = useMemo(() => rankingRowsForEmployees(data, activeEmployees, selected),
    [data, activeEmployees, selected]);
  const loading = !invalid && (!employeeReady || report.version !== version);
  const foregroundKey = JSON.stringify([team, system, warehouseChoice, start, end, manualRefresh, retry]);
  const foregroundLoading = useForegroundLoading(loading && !data && !error && !employeeError && !warehouseError && (!warehousesReady || systemIds !== null), foregroundKey);
  useEffect(() => { onForegroundLoadingChange?.(foregroundLoading); }, [foregroundLoading, onForegroundLoadingChange]);

  // Ưu tiên ảnh từ danh sách nhân viên đã lọc; Sale cũng có thể trả ảnh trong báo cáo.
  const avatarById = useMemo(() => new Map(activeEmployees.map((person) => [person.id, person.avatarUrl])), [activeEmployees]);

  // Chỉ mở toàn màn hình trên desktop; Esc hoặc nút Thu gọn để thoát.
  // Không lưu chế độ mở rộng vào localStorage để tránh chiếm màn hình lần sau.
  useEffect(() => {
    if (!expanded) return undefined;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    expandButtonRef.current?.focus();

    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        if (document.querySelector('.sd-employee-orders-backdrop')) return;
        event.preventDefault();
        setExpanded(false);
        return;
      }
      if (document.querySelector('.sd-employee-orders-backdrop')) return;
      if (event.key !== 'Tab' || !panelRef.current) return;
      const focusable = Array.from(panelRef.current.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), summary, [tabindex]:not([tabindex="-1"])'
      )).filter((item) => item.getClientRects().length > 0);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    const onResize = () => {
      if (window.innerWidth < 768) setExpanded(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);
    return () => {
      document.body.style.overflow = oldOverflow;
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
      expandButtonRef.current?.focus();
    };
  }, [expanded]);

  useEffect(() => {
    saveSalesFilters(savedRankingKey, { warehouseChoice, selected: savedSelection, period, customStart, customEnd });
    saveSalesFilters(baseRankingKey+':system-dates',{period,customStart,customEnd});
  }, [warehouseChoice, savedSelection, period, customStart, customEnd, savedRankingKey,baseRankingKey]);

  useEffect(() => {
    if (scope === null) return;
    const controller = new AbortController();
    (isSale ? fetchSaleMarketingEmployees : fetchMarketingRealSalesEmployees)(employeeWarehouseScope, lookupMonth, controller.signal, lookupStart, lookupEnd).then((items) => {
      if (!controller.signal.aborted) setEmployeeState({ scope, items, error: '' });
    }).catch((e) => {
      if (!controller.signal.aborted) setEmployeeState({ scope, items: [], error: salesErrorMessage(e) });
    });
    return () => controller.abort();
  }, [warehouseId, scope, lookupMonth, lookupStart, lookupEnd, refresh, retry, isSale, employeeWarehouseScope]);

  useEffect(() => {
    if (invalid || systemIds===null) return;
    const controller = new AbortController();
    (isSale ? fetchSaleMarketingRanking : fetchMarketingRealSalesRanking)(start, end, controller.signal, systemIds).then((result) => {
      if (!controller.signal.aborted) setReport({ key, data: result, error: '', version });
    }).catch((e) => {
      if (!controller.signal.aborted) setReport({ key, data: null, error: salesErrorMessage(e), version });
    });
    return () => controller.abort();
  }, [start, end, invalid, key, version, isSale, systemIds]);

  // Separate effect: revenue/roster are rendered even if targets time out.
  useEffect(() => {
    if (invalid || !targetMonths.length || systemIds === null) return;
    const controller = new AbortController();
    const fetchTargets = isSale ? fetchSaleMarketingTargets : fetchEmployeeTargets;
    Promise.all(targetMonths.map(month => fetchTargets(month, controller.signal))).then(results => {
      if (!controller.signal.aborted) setTargetState(previous => targetResult(previous, targetKey, {
        targets: results.map(result => result.targets),
        canEdit: false, targetOffline: results.some(result => result.targetOffline),
      }));
    }).catch(error => {
      if (!controller.signal.aborted) setTargetState(previous => targetResult(previous, targetKey, null, isTargetDbUnavailable(error) ? TARGET_SYNC_PENDING : salesErrorMessage(error), isTargetDbUnavailable(error)));
    });
    return () => controller.abort();
  }, [invalid, targetMonths, targetKey, version, isSale, systemIds]);

  function changeWarehouse(value) { setWarehouse(value); setSelected(null); }
  function changeSelected(value) { setWarehouse(warehouseId); setSelected(value); }
  const maxChartRevenue = Math.max(0, ...rows.map((row) => Number(row.revenueThb) || 0));
  const measureLabel = 'Doanh số';
  const totalOrders = rows.reduce((sum, row) => sum + row.orders, 0);
  const totalRevenue = rows.reduce((sum, row) => sum + row.revenueThb, 0);
  const assignedTargets = rows.filter((row) => row.targetVnd > 0);
  const totalTarget = assignedTargets.reduce((sum, row) => sum + row.targetVnd, 0);
  useEffect(() => {
    if (typeof onErrorChange !== 'function') return;
    onErrorChange(warehousesReady && systemIds === null ? 'Không xác định đủ mã kho bảng xếp hạng của hệ thống '+system+'. Kiểm tra tên kho Pancake và thử lại.' : error ? `Bảng xếp hạng: ${error}` : employeeError ? `Không tải được nhân viên xếp hạng: ${employeeError}` : '');
  }, [error, employeeError, onErrorChange, warehousesReady, systemIds, system]);
  const selectEmployee = (row) => setSelectedEmployee({ employeeId: row.employeeId, name: row.name, rankingOrders: row.orders });
  return <><section
    ref={panelRef}
    id="sd-ranking"
    className={`sd-panel sd-ranking-panel${expanded ? ' sd-ranking-expanded' : ''}`}
    role={expanded ? 'dialog' : 'region'}
    aria-modal={expanded ? 'true' : undefined}
    aria-label={isSale ? 'Bảng xếp hạng Sale' : 'Bảng xếp hạng Marketing'}
  >
    <div className="sd-section-heading">
      <div><h2>{isSale ? 'Bảng xếp hạng Sale' : 'Bảng xếp hạng Marketing'}</h2></div>
      <div className="sd-ranking-heading-actions">
        <div className="sd-ranking-view-toggle" role="group" aria-label="Chế độ xem xếp hạng">
          <button type="button" className={`sd-secondary${viewMode === 'list' ? ' is-active' : ''}`}
            aria-pressed={viewMode === 'list'} aria-controls="sd-ranking-visualization"
            onClick={() => setViewMode('list')}>☷ Danh sách</button>
          <button type="button" className={`sd-secondary${viewMode === 'chart' ? ' is-active' : ''}`}
            aria-pressed={viewMode === 'chart'} aria-controls="sd-ranking-visualization"
            onClick={() => setViewMode('chart')}>▥ Biểu đồ</button>
        </div>
        <button type="button" className="sd-secondary sd-ranking-expand-btn"
          ref={expandButtonRef}
          onClick={() => { if (!expanded) setViewMode('list'); setExpanded((prev) => !prev); }}
          aria-expanded={expanded} aria-controls="sd-ranking-visualization"
          title={expanded ? 'Thu nhỏ bảng về giao diện bình thường (Esc)' : 'Mở bảng xếp hạng toàn màn hình'}>
          <span aria-hidden="true">{expanded ? '⊟' : '⛶'}</span>
          {expanded ? 'Thu gọn' : 'Mở rộng'}
        </button>
        <button type="button" className="sd-secondary" onClick={() => setRetry((n) => n + 1)}>↻ Làm mới</button>
      </div>
    </div>
    <div className="sd-ranking-filters sd-local-system-filters">
      <DashboardSystemFilter system={system} onChange={onSystemChange} ariaLabel="Hệ thống bảng xếp hạng"/>
      <EmployeeSearch employees={warehouseOptions} value={warehouseId} onChange={changeWarehouse} label="CƠ SỞ" noun="cơ sở" emptyLabel="Tất cả các cơ sở" disabled={!warehousesReady || systemIds === null} />
      <MultiEmployees key={warehouseId} employees={activeEmployees} searchEmployees={searchableEmployees} selected={selected} onChange={changeSelected} disabled={!employeeReady || !data || !searchableEmployees.length}/>
      <ReportPeriodPicker value={period} onChange={setPeriod} start={customStart} end={customEnd} onDatesChange={(from, to) => { setCustomStart(from); setCustomEnd(to); }} today={today} options={PERIODS} fieldClass="sd-field"/>
      {/* Lịch một ngày và khoảng ngày đã chuyển sang ReportPeriodPicker. */}
    </div>
    <div className="sd-ranking-meta"><span>{invalid ? 'Khoảng ngày chưa hợp lệ' : `${displayDate(start)} – ${displayDate(end)}`} · {rows.length} nhân viên</span><span role="status">{error || employeeError ? 'Lỗi tải dữ liệu' : invalid ? 'Chưa tải' : loading ? 'Đang đồng bộ...' : data ? `Cập nhật ${new Date(data.updatedAt).toLocaleTimeString('vi-VN', { timeZone: 'Asia/Bangkok' })} · Mỗi 1 phút` : ''}</span></div>
    {data?.targetError && (data.targetOffline ? <TargetOfflineNotice cached={data.targetCached}/> : <p className="sd-alert" role="alert">{data.targetErrorMessage}</p>)}
    {invalid && <p className="sd-alert" role="alert">{invalid}</p>}
    {warehouseId === null && <p className="sd-filter-note">Đang tải danh sách kho của hệ thống.</p>}
    {employeeReady && data && !activeEmployees.length && <p className="sd-alert sd-alert-neutral">Chưa có nhân viên phát sinh hoặc có mục tiêu trong kỳ. Gõ tên để tìm nhân viên hoặc chọn Tất cả các cơ sở.</p>}
    <div id="sd-ranking-visualization" ref={rankingRevealRef} className={`sd-ranking-visualization${rankingVisible ? ' sd-countup-ranking-visible' : ''}`}>
      {viewMode === 'list' ? <><div className="sd-ranking-table-wrap sd-ranking-desktop-wrap" tabIndex={0} role="region" aria-label="Cuộn bảng xếp hạng desktop">
      <table className={`sd-ranking-table${showCompletion ? ' sd-ranking-with-completion' : ''}`}>
        <thead><tr><th>Nhân viên</th><th>Đơn hàng</th><th aria-sort="descending">{measureLabel} (THB) ↓</th><th>{measureLabel} (VND)</th>{showCompletion && <><th>Mục tiêu (VND)</th><th>Hoàn thành</th></>}</tr></thead>
        <tbody>
          {rows.map((row, index) => {
        // Kết quả API có thể dùng tỷ giá mặc định khác; tính lại theo lựa chọn hiện tại.
        const completion = row.targetVnd > 0 ? row.revenueThb * rate / row.targetVnd : null;
        return <tr key={row.employeeId} className="sd-clickable-employee" role="button" tabIndex={0} aria-label={`Xem đơn hàng của ${row.name}`} onClick={() => selectEmployee(row)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); selectEmployee(row); } }}>
            <td><div className="sd-ranking-person">
              <span className={`sd-ranking-position sd-rank-${index + 1}`}>{row.revenueThb > 0 ? String(index + 1).padStart(2, '0') : '—'}</span>
              <EmployeeAvatar name={row.name} src={avatarById.get(row.employeeId) || row.avatarUrl} />
              <strong className="sd-ranking-employee-name">{row.name}</strong>
            </div></td>
            <td>{index < 10 ? <AnimatedNumber value={format.format(row.orders)} duration={800}/> : format.format(row.orders)}</td>
            <td className="sd-ranking-money"><strong className="sd-ranking-revenue">{index < 10 ? <AnimatedNumber value={`฿${format.format(row.revenueThb)}`} duration={900}/> : `฿${format.format(row.revenueThb)}`}</strong></td>
            <td className="sd-ranking-money"><strong className="sd-ranking-revenue-vnd">{index < 10 ? <AnimatedNumber value={`${money.format(row.revenueThb * rate)} ₫`} duration={900}/> : `${money.format(row.revenueThb * rate)} ₫`}</strong></td>
            {showCompletion && <td className="sd-ranking-money">{row.targetVnd > 0 ? <strong className="sd-ranking-target">{money.format(row.targetVnd)} ₫</strong> : <span className="sd-ranking-unset">{targetEmptyLabel}</span>}</td>}
            {showCompletion && <td>{completion === null ? <span className="sd-ranking-unset">{targetEmptyLabel}</span> : <div className="sd-ranking-progress" title={`Mục tiêu: ${money.format(row.targetVnd)} ₫`}><span style={{ width: `${Math.max(0, Math.min(100, completion * 100))}%`, background: progressColor(completion) }}/><strong>{format.format(completion * 100)}%</strong></div>}</td>}
          </tr>; })}
          {!rows.length && <tr><td colSpan={showCompletion ? 6 : 4} className="sd-ranking-empty">{invalid || error || employeeError ? 'Chưa có dữ liệu hiển thị.' : loading ? 'Đang tải dữ liệu...' : 'Chưa chọn nhân viên hoặc không có nhân viên phù hợp.'}</td></tr>}
        </tbody>
        {rows.length > 0 && <tfoot><tr><td>TỔNG ({rows.length})</td><td>{format.format(totalOrders)}</td><td className="sd-ranking-money"><AnimatedNumber value={`฿${format.format(totalRevenue)}`} duration={1000}/></td><td className="sd-ranking-money"><AnimatedNumber value={`${money.format(totalRevenue * rate)} ₫`} duration={1000}/></td>{showCompletion && <><td className="sd-ranking-money">{assignedTargets.length ? <>{money.format(totalTarget)} ₫{assignedTargets.length < rows.length && <small className="sd-ranking-target-count">{assignedTargets.length}/{rows.length} đã đặt</small>}</> : targetEmptyLabel}</td><td>—</td></>}</tr></tfoot>}
      </table>
      </div>
      {/* Mobile dùng thẻ riêng, không tái sử dụng table và các CSS cột desktop. */}
      <div className="sd-mobile-rank-list" role="region" aria-label={isSale ? 'Bảng xếp hạng Sale trên điện thoại' : 'Bảng xếp hạng Marketing trên điện thoại'} tabIndex={0}>
        {rows.map((row, index) => <article className="sd-mobile-rank-card sd-clickable-employee" key={row.employeeId} role="button" tabIndex={0} aria-label={`Xem đơn hàng của ${row.name}`} onClick={() => selectEmployee(row)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); selectEmployee(row); } }}>
          <div className="sd-mobile-rank-head">
            <span className={`sd-mobile-rank-position sd-rank-${index + 1}`}>{row.revenueThb > 0 ? String(index + 1).padStart(2, '0') : '—'}</span>
            <EmployeeAvatar name={row.name} src={avatarById.get(row.employeeId) || row.avatarUrl} />
            <strong className="sd-mobile-rank-name">{row.name}</strong>
          </div>
          <div className="sd-mobile-rank-metrics">
            <div className="sd-mobile-rank-metric">
              <span className="sd-mobile-rank-label"><ShoppingCart size={21} strokeWidth={1.8} aria-hidden="true" /> SỐ ĐƠN</span>
              <strong className="sd-mobile-rank-number">{index < 10 ? <AnimatedNumber value={format.format(row.orders)} duration={800}/> : format.format(row.orders)}</strong>
            </div>
            <div className="sd-mobile-rank-metric">
              <span className="sd-mobile-rank-label sd-mobile-rank-label-thb"><Coins size={21} strokeWidth={1.8} aria-hidden="true" /> DOANH SỐ THB</span>
              <strong className="sd-mobile-rank-amount">{index < 10 ? <AnimatedNumber value={`฿${format.format(row.revenueThb)}`} duration={900}/> : `฿${format.format(row.revenueThb)}`}</strong>
            </div>
          </div>
        </article>)}
        {!rows.length && <div className="sd-mobile-rank-empty">
          {invalid || error || employeeError ? 'Chưa có dữ liệu hiển thị.' : loading ? 'Đang tải dữ liệu...' : 'Chưa chọn nhân viên hoặc không có nhân viên phù hợp.'}
        </div>}
        {rows.length > 0 && <div className="sd-mobile-rank-card sd-mobile-rank-total">
          <div className="sd-mobile-rank-total-head">TỔNG ({rows.length} NHÂN VIÊN)</div>
          <div className="sd-mobile-rank-metrics">
            <div className="sd-mobile-rank-metric">
              <span className="sd-mobile-rank-label"><ShoppingCart size={21} strokeWidth={1.8} aria-hidden="true" /> SỐ ĐƠN</span>
              <strong className="sd-mobile-rank-number">{format.format(totalOrders)}</strong>
            </div>
            <div className="sd-mobile-rank-metric">
              <span className="sd-mobile-rank-label sd-mobile-rank-label-thb"><Coins size={21} strokeWidth={1.8} aria-hidden="true" /> DOANH SỐ THB</span>
              <strong className="sd-mobile-rank-amount">฿{format.format(totalRevenue)}</strong>
            </div>
          </div>
        </div>}
      </div>
      </> : <div className="sd-ranking-chart-wrap" role="region" aria-label="Biểu đồ doanh số THB theo nhân viên" tabIndex={0}>
        {!rows.length ? <div className="sd-ranking-chart-empty">
          {invalid || error || employeeError ? 'Chưa có dữ liệu hiển thị.' : loading ? 'Đang tải dữ liệu...' : 'Không có nhân viên phù hợp.'}
        </div> : <>
          <div className="sd-ranking-chart-summary"><span>{measureLabel.toUpperCase()} THEO NHÂN VIÊN · THB</span><strong>Tổng ฿{format.format(totalRevenue)}</strong></div>
          <div className="sd-ranking-chart-list">
            {rows.map((row, index) => <div className="sd-ranking-chart-row sd-clickable-employee" key={row.employeeId} role="button" tabIndex={0} aria-label={`Xem đơn hàng của ${row.name}`} onClick={() => selectEmployee(row)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); selectEmployee(row); } }}>
              <div className="sd-ranking-chart-name" title={row.name}>
                <span className={`sd-ranking-position sd-rank-${index + 1}`}>{row.revenueThb > 0 ? String(index + 1).padStart(2, '0') : '—'}</span>
                <EmployeeAvatar name={row.name} src={avatarById.get(row.employeeId) || row.avatarUrl} />
                <strong>{row.name}</strong>
              </div>
              <div className="sd-ranking-chart-track" role="img" aria-label={`${row.name}: ${format.format(row.revenueThb)} baht`}>
                <span className="sd-ranking-chart-fill" style={{ width: `${maxChartRevenue > 0 && row.revenueThb > 0 ? Math.max(1, (row.revenueThb / maxChartRevenue) * 100) : 0}%` }} />
              </div>
              <strong className="sd-ranking-chart-value">{index < 10 ? <AnimatedNumber value={`฿${format.format(row.revenueThb)}`} duration={900}/> : `฿${format.format(row.revenueThb)}`}</strong>
            </div>)}
          </div>
        </>}
      </div>}
    </div>
  </section>
  {selectedEmployee && <EmployeeOrdersDrawer employee={selectedEmployee} start={start} end={end} team={team} warehouseOptions={warehouseOptions} systemIds={systemIds} onClose={() => setSelectedEmployee(null)} />}
  </>;
}
