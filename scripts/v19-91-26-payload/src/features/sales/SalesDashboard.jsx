import { TARGET_SYNC_PENDING, isTargetDbUnavailable } from './models/targetAvailability.js';
import TargetOfflineNotice from './components/TargetOfflineNotice';
import { startVisibleRefresh } from '../dashboard-shared/visibleRefresh';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { createPortal } from 'react-dom';
import EmployeeSearch from './components/EmployeeSearch';
import SalesRanking from './components/SalesRanking';
import SalesRateField from './components/SalesRateField';
import ValleyAdSettings from './components/ValleyAdSettings';
import ValleyAdConnection, { ValleyAdSetupProgress } from './components/ValleyAdConnection';
import {ValleyAdCostCells,ValleyClosingRateCell,ValleyAdRatioCell,ValleyAdCostSync,ValleyAdCostStatus,ValleyAdCostSummaryRow,ValleyAdCostRatio} from './components/ValleyAdCost';
import {useValleyAdReport} from './hooks/useValleyAdReport';
import {readValleyConnection, VALLEY_CONNECTION_KEY} from './models/valleyAdConnectionModel';
import {calculateValleyAdCosts,VALLEY_DAILY_CSV_HEADERS,valleyDailyCsvRow} from './models/valleyAdCostModel';
import DayOrdersDrawer from './components/DayOrdersDrawer';
import ValleyCampaignTable from './components/ValleyCampaignDialog';
import SalesRevenueChart from './components/SalesRevenueChart';
import {
  PROGRESS_COLORS, todayInBangkok, shiftMonth, daysInMonth, progressColor,
  buildRows, calculateSummary, groupWeeklyRows, fullWeekRange, getEmployeeTarget, weeklyRankForGroup, weeklyRevenueThb,
} from './models/salesDashboardModel';
import { fetchSalesEmployees, fetchSalesWarehouses, fetchSalesRanking, fetchDailySales, fetchExchangeRate, fetchEmployeeTargets, salesErrorMessage } from '../../services/salesService';
import { SALES_FILTER_KEYS, readPersonalFilters, saveSalesFilters, resolveWarehouseChoice } from './utils/salesFilterStorage';
import {
  readTemporaryRevenue, writeTemporaryRevenue, normalizeTemporaryRevenue,
  applyTemporaryRevenue, parseTemporaryThb, temporaryRevenueStorageKey,
} from './utils/salesTemporaryRevenue';
import { calculateSalesChartGuides, calculateSalesChartLayout } from './models/salesChartGuides';
import { fetchWeeklyRanks } from './weeklyRanksService';
import './SalesDashboard.css';
import './V19_10_GOAL_MARKETING.css';
import './V19_28_Compact_Weekly.css';
import './V19_42_RankBars_Expanded.css';
import './V19_44_RealSales.css';
import './V19_57_WeeklyColors_OrderRank.css';
import './V19_58_Chart_Weekly_Fix.css';
import './V19_59_FloatingTop_CustomRate.css';
import DashboardHeader from '../dashboard-shared/DashboardHeader';
import AppVersionBadge from '../app-update/AppVersionBadge';
import DashboardErrorDialog from '../dashboard-shared/DashboardErrorDialog';
import DashboardLoadingNotice, { useForegroundLoading } from '../dashboard-shared/DashboardLoadingNotice';
import AnimatedNumber, { AnimatedProgressFill, useRevealOnView } from '../dashboard-shared/AnimatedNumber';
import { fetchSaleMarketingEmployees, fetchSaleMarketingRanking, fetchSaleMarketingDaily, fetchSaleMarketingTargets } from '../sale/saleMarketingAdapter';
import { fetchMarketingRealSalesDaily, fetchMarketingRealSalesRanking, fetchMarketingRealSalesEmployees } from './realSalesAdapter';
import DashboardSystemFilter from '../dashboard-shared/DashboardSystem';
import {resolveSystemWarehouseIds,systemWarehouseOptions,systemWarehouseChoice,scopedTemporaryEmployeeId,VALLEY_SCOPE} from '../dashboard-shared/systemScope.js';
import { eligibleEmployees, mergeEmployeeRoster, summarizeEmployeeTargets } from './models/employeeCoverage.js';

const vi = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 });
const rateFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
const DEFAULT_RATE_MODE = '750';
const RATE_MODE_KEY = 'pixelalbum-sales-dashboard-rate-mode';
const RATE_CUSTOM_KEY = 'pixelalbum-sales-dashboard-custom-rate';
function storedRateMode() {
  try {
    const stored = localStorage.getItem(RATE_MODE_KEY);
    return ['750', 'online', '780', 'custom'].includes(stored) ? stored : DEFAULT_RATE_MODE;
  } catch { return DEFAULT_RATE_MODE; }
}
function storedCustomRate() {
  try {
    const value = Number(String(localStorage.getItem(RATE_CUSTOM_KEY) || '750').replace(',', '.'));
    return Number.isFinite(value) && value > 0 && value <= 1000000 ? String(value) : '750';
  } catch { return '750'; }
}
const number = (value) => value == null ? '—' : vi.format(value);
const thb = (value) => value == null ? '—' : `฿${number(value)}`;
const vnd = (value) => value == null ? '—' : `${number(value)} ₫`;
const percent = (value) => value == null ? '—' : `${(value * 100).toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
const dayNames = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
const valleyDayNames = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const shortDate = (date) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;

// Valley keeps the exchange update visible, without adding a line under the amount.
export function ValleyConversionTimestamp({exchange}) {
  if (!exchange?.rate || !exchange.updatedAt) return null;
  const updated = new Date(exchange.updatedAt);
  if (!Number.isFinite(updated.getTime())) return null;
  const zone = { timeZone: 'Asia/Bangkok' };
  const full = (exchange.stale ? 'Dữ liệu cũ · ' : 'Cập nhật · ') + updated.toLocaleString('vi-VN', zone);
  return <time className="sd-valley-conversion-time" dateTime={updated.toISOString()} title={full} aria-label={full}>
    {updated.toLocaleTimeString('vi-VN', zone)}<br/>{updated.toLocaleDateString('vi-VN', {...zone, day:'2-digit', month:'2-digit', year:'numeric'})}
  </time>;
}

function Icon({ type, size = 19 }) {
  const paths = {
    chart: <><path d="M3 3v18h18"/><path d="m7 14 4-4 4 3 5-7"/></>,
    target: <><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></>,
    bag: <><rect x="4" y="7" width="16" height="14" rx="2"/><path d="M9 7V5a3 3 0 0 1 6 0v2"/></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></>,
    arrow: <path d="m14 7-5 5 5 5M9 12h12"/>,
    left: <path d="m14 6-6 6 6 6"/>,
    right: <path d="m9 6 6 6-6 6"/>,
    refresh: <><path d="M20 11a8 8 0 1 0-2 6M20 4v7h-7"/></>,
    download: <><path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/></>,
    pencil: <><path d="m16 4 4 4-12 12H4v-4L16 4z"/><path d="m14 6 4 4"/></>,
    check: <path d="m5 12 4 4L19 6"/>,
    undo: <><path d="M3 7v6h6"/><path d="M3 13a9 9 0 1 1 3 6"/></>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[type]}</svg>;
}

function Metric({ label, value, note, icon, tone }) {
  return <article className={`sd-metric ${tone || ''}`}>
    <div className="sd-metric-head"><span>{label}</span><span className="sd-icon"><Icon type={icon}/></span></div>
    <strong className="sd-metric-value"><AnimatedNumber value={value}/></strong>{note && <span className="sd-metric-note"><AnimatedNumber value={note} duration={1000}/></span>}
  </article>;
}

function StatsRow({ title, left, right, tone = '' }) {
  return <div className={`sd-stats-row ${tone ? `sd-stats-${tone}` : ''}`}>
    <span className="sd-stats-label">{title}</span><strong className="sd-stats-thb"><AnimatedNumber value={left} duration={900}/></strong><strong className="sd-stats-vnd"><AnimatedNumber value={right} duration={950}/></strong>
  </div>;
}

export default function SalesDashboard({ team = 'marketing', valleyOnly = false }) {
  const [overlayParent, setOverlayParent] = useState(null);
  const [personalSystem, setPersonalSystem] = useState('all');
  const [rankingSystem, setRankingSystem] = useState('all');
  // View mode and expanded state belong to the ranking, not to its selected system.
  const [rankingView, setRankingView] = useState('list');
  const [rankingExpanded, setRankingExpanded] = useState(false);
  const [warehouseState, setWarehouseState] = useState({ items: [], error: '', loaded: false });
  const [refresh, setRefresh] = useState(0);
  const [manualRefresh, setManualRefresh] = useState(0);
  const [personalForegroundLoading, setPersonalForegroundLoading] = useState(false);
  const [rankingForegroundLoading, setRankingForegroundLoading] = useState(false);
  const requestManualRefresh = useCallback(() => {
    setManualRefresh((n) => n + 1);
    setRefresh((n) => n + 1);
  }, []);
  const [exchange, setExchange] = useState(null);
  const [fxRetry, setFxRetry] = useState(0);
  const [rankingConnectionError, setRankingConnectionError] = useState('');
  const onRankingErrorChange = useCallback((value) => { setRankingConnectionError((previous) => previous === value ? previous : value); }, []);
  const [selectedRateMode, setSelectedRateMode] = useState(storedRateMode);
  const [customRateInput, setCustomRateInput] = useState(storedCustomRate);
  const liveRate = Number(exchange?.rate);
  const hasLiveRate = Number.isFinite(liveRate) && liveRate > 0;
  const parsedCustomRate = Number(String(customRateInput).trim().replace(',', '.'));
  const hasCustomRate = Number.isFinite(parsedCustomRate) && parsedCustomRate > 0 && parsedCustomRate <= 1000000;
  const rate = selectedRateMode === '780' ? 780 : selectedRateMode === 'online' && hasLiveRate ? liveRate : selectedRateMode === 'custom' && hasCustomRate ? parsedCustomRate : 750;
  const onlineRateOffline = selectedRateMode === 'online' && !hasLiveRate;

  const rankIds = useMemo(() => resolveSystemWarehouseIds(warehouseState.items, rankingSystem), [warehouseState.items, rankingSystem]);
  const rankWarehouseOptions = useMemo(() => [{ id: '', name: 'Tất cả các cơ sở' }, ...systemWarehouseOptions(warehouseState.items, rankingSystem)], [warehouseState.items, rankingSystem]);
  const changeRankingSystem = useCallback((value) => {
    setRankingConnectionError('');
    setRankingSystem(value);
  }, []);

  useEffect(() => {
    try { localStorage.setItem(RATE_MODE_KEY, selectedRateMode); } catch { /* private browsing */ }
  }, [selectedRateMode]);

  useEffect(() => {
    try {
      if (hasCustomRate) localStorage.setItem(RATE_CUSTOM_KEY, String(parsedCustomRate));
    } catch { /* private browsing */ }
  }, [customRateInput, hasCustomRate, parsedCustomRate]);

  useEffect(() => startVisibleRefresh(() => setRefresh((n) => n + 1)), []);

  useEffect(() => {
    const controller = new AbortController();
    fetchSalesWarehouses(controller.signal).then((items) => {
      if (controller.signal.aborted) return;
      setWarehouseState({ items, error: '', loaded: true });
    }).catch((e) => {
      if (!controller.signal.aborted) setWarehouseState((previous) => ({ ...previous, error: salesErrorMessage(e) }));
    });
    return () => controller.abort();
  }, [refresh]);

  useEffect(() => {
    const controller = new AbortController();
    fetchExchangeRate(controller.signal).then((result) => {
      if (!controller.signal.aborted) setExchange(result);
    }).catch(() => {
      if (!controller.signal.aborted) setExchange((previous) => previous ? { ...previous, stale: true } : { unavailable: true });
    });
    return () => controller.abort();
  }, [refresh, fxRetry]);

  return <main className="sd-root" ref={setOverlayParent}>
    <DashboardHeader active={valleyOnly ? 'valley' : team}/>
    <DashboardLoadingNotice active={(personalForegroundLoading || rankingForegroundLoading) && !warehouseState.error && !rankingConnectionError}/>
    <div className={`sd-shell${valleyOnly?' sd-valley-shell':''}`}>
      <SalesDashboardContent key={team + ':personal:' + personalSystem}
        team={team} system={personalSystem} onSystemChange={setPersonalSystem} overlayParent={overlayParent} valleyOnly={valleyOnly}
        warehouseState={warehouseState} refresh={refresh} manualRefresh={manualRefresh} requestManualRefresh={requestManualRefresh} onForegroundLoadingChange={setPersonalForegroundLoading}
        exchange={exchange} setFxRetry={setFxRetry} rankingConnectionError={rankingConnectionError} setRankingConnectionError={setRankingConnectionError}
        selectedRateMode={selectedRateMode} setSelectedRateMode={setSelectedRateMode} customRateInput={customRateInput} setCustomRateInput={setCustomRateInput}
        rate={rate} hasLiveRate={hasLiveRate} hasCustomRate={hasCustomRate} onlineRateOffline={onlineRateOffline}/>
      {!valleyOnly && <SalesRanking key={team + ':ranking:' + rankingSystem} team={team}
        warehouseOptions={rankWarehouseOptions} system={rankingSystem} systemIds={rankIds}
        warehousesReady={warehouseState.loaded} warehouseError={warehouseState.error} refresh={refresh} manualRefresh={manualRefresh} onForegroundLoadingChange={setRankingForegroundLoading} rate={rate} onErrorChange={onRankingErrorChange}
        onSystemChange={changeRankingSystem} viewMode={rankingView} setViewMode={setRankingView}
        expanded={rankingExpanded} setExpanded={setRankingExpanded}/>}
    </div>
    <button type="button" className="sd-scroll-top-v1959" aria-label="Cuộn lên đầu trang" title="Lên đầu trang" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 14 6-6 6 6M12 8v12"/></svg>
    </button>
  </main>;
}

function SalesDashboardContent({ team, system: selectedSystem, onSystemChange, overlayParent, valleyOnly, warehouseState, refresh, manualRefresh, requestManualRefresh, onForegroundLoadingChange, exchange, setFxRetry, rankingConnectionError, setRankingConnectionError, selectedRateMode, setSelectedRateMode, customRateInput, setCustomRateInput, rate, hasLiveRate, hasCustomRate, onlineRateOffline }) {
  const isSale = team === 'sale';
  const system = valleyOnly ? VALLEY_SCOPE : selectedSystem;
  const basePersonFiltersKey = valleyOnly ? 'pixelalbum-mkt-valley-personal-filters-v1' : isSale ? 'pixelalbum-sale-personal-filters-v1' : SALES_FILTER_KEYS.personal;
  const personFiltersKey = basePersonFiltersKey+':system-v1:'+system;
  const today = todayInBangkok();
  const [initialFilters] = useState(() => readPersonalFilters(today, {getItem: () => {
    const saved=JSON.parse(localStorage.getItem(personFiltersKey)||'null');
    const previous=JSON.parse(localStorage.getItem(basePersonFiltersKey)||'{}');
    const date=JSON.parse(localStorage.getItem(basePersonFiltersKey+':system-date')||'{}');
    return JSON.stringify({...{warehouseChoice:'',chosenEmployee:''},...saved,month:date?.month||saved?.month||previous?.month});
  }}));
  const [month, setMonth] = useState(() => {
    try { const value=new URLSearchParams(window.location.search).get('goalMonth'); return value&&/^20\d{2}-(0[1-9]|1[0-2])$/.test(value)?value:initialFilters.month; }
    catch { return initialFilters.month; }
  });
  const [chosenEmployee, setEmployee] = useState(initialFilters.chosenEmployee);
  const [warehouseChoice, setWarehouseChoice] = useState(initialFilters.warehouseChoice ?? '');
  const [targetState, setTargetState] = useState({ month: '', targets: null, canEdit: false, error: '' });
  const targetRequest = useRef(null);
  const dailyTableScrollRef = useRef(null);
  const lastDailyAutoScrollKey = useRef('');
  const [employeeState, setEmployeeState] = useState({ scope: '', items: [], error: '', version: -1 });
  const [activeSalesState, setActiveSalesState] = useState({ month: '', rows: null, error: '', version: -1 });
  const [salesState, setSalesState] = useState({ key: '', requestKey: '', rows: [], error: '', updatedAt: null, measureLabel: 'Doanh số' });
  const [adjacentState, setAdjacentState] = useState({ key: '', rows: [], previous: false, next: false, error: '' });
  const [weeklyRanksState, setWeeklyRanksState] = useState({ key: '', ranks: {}, error: '' });
  const [selectedDay, setSelectedDay] = useState('');
  const [temporaryRevenue, setTemporaryRevenue] = useState({ scope: '', entries: {} });
  const [revenueDrafts, setRevenueDrafts] = useState({ scope: '', values: {} });
  const [editingRevenueScope, setEditingRevenueScope] = useState('');
  const [temporaryNotice, setTemporaryNotice] = useState(null);
  const systemIds = useMemo(() => resolveSystemWarehouseIds(warehouseState.items,system),[warehouseState.items,system]);
  const warehouseOptions = useMemo(() => valleyOnly ? systemWarehouseOptions(warehouseState.items,system) : [{ id: '', name: 'Tất cả các cơ sở' }, ...systemWarehouseOptions(warehouseState.items,system)],[warehouseState.items,system,valleyOnly]);
  const warehouseId = !warehouseState.loaded || systemIds === null ? null : valleyOnly ? systemIds[0] : systemWarehouseChoice(warehouseChoice,warehouseOptions);
  const employeeWarehouseScope = warehouseId || systemIds || '';
  const lookupMonth = month > today.slice(0, 7) ? today.slice(0, 7) : month;
  const scope = warehouseId === null ? '' : warehouseId ? `${warehouseId}:${lookupMonth}` : 'all';
  const employees = employeeState.scope === scope ? employeeState.items : [];
  // V19.62: keep people with orders, sales or an assigned target. Searching
  // may also find any actual roster member (no invented employee IDs).
  const activeRows = activeSalesState.month === month ? activeSalesState.rows : null;
  const activeReady = activeSalesState.month === month && activeSalesState.version === refresh;
  const activeError = activeReady ? activeSalesState.error : '';
  const searchableEmployees = useMemo(() => {
    if (warehouseId === null || (isSale && activeRows === null)) return [];
    return mergeEmployeeRoster(employees, activeRows || [], warehouseId === '', isSale);
  }, [employees, activeRows, warehouseId, isSale]);
  const selectableEmployees = useMemo(() => {
    const targets = targetState.month === month ? targetState.targets : null;
    const { targetEmployeeIds } = summarizeEmployeeTargets([targets || {}], [month]);
    return eligibleEmployees(searchableEmployees, activeRows || [], targetEmployeeIds, [chosenEmployee], !isSale);
  }, [searchableEmployees, activeRows, targetState, month, chosenEmployee, isSale]);
  const employee = searchableEmployees.some((u) => u.id === chosenEmployee) ? chosenEmployee : '';
  const listReady = warehouseId !== null && employeeState.scope === scope && employeeState.version === refresh;
  const noEmployees = listReady && activeReady && !employeeState.error && !activeError && !searchableEmployees.length;
  const key = `${valleyOnly ? 'valley:'+warehouseId+':' : isSale ? 'sale:' : ''}${employee}:${month}`;
  const monthTargets = targetState.month === month ? targetState.targets : null;
  const targetError = targetState.month === month ? targetState.error : '';
  const targetVnd = monthTargets && employee ? getEmployeeTarget(monthTargets, employee, month) : null;
  const hasGoal = targetVnd > 0;
  const noGoal = Boolean(monthTargets && employee && !hasGoal);
  const goalLink = `/targets-dashboard?team=${team}&goalMonth=${month}${valleyOnly ? '&scope=valley' : ''}`;
  const goalLabel = hasGoal ? vnd(targetVnd) : noGoal && !targetError ? 'Chưa đặt' : '—';
  const requestKey = `${key}:${refresh}`;
  const ready = Boolean(employee) && salesState.requestKey === requestKey && !salesState.error;
  const hasCurrentData = Boolean(employee) && salesState.key === key && !salesState.error;
  const canEditTemporaryRevenue = Boolean(employee && hasCurrentData && targetState.month === month && targetState.canEdit && !targetError);
  const isEditingRevenue = canEditTemporaryRevenue && editingRevenueScope === key;
  const storedOverrides = canEditTemporaryRevenue && temporaryRevenue.scope === key ? temporaryRevenue.entries : {};
  const currentDrafts = revenueDrafts.scope === key ? revenueDrafts.values : {};
  const adjustedDates = Object.keys(storedOverrides).length;
  const error = (listReady ? employeeState.error : '') || activeError || (salesState.requestKey === requestKey ? salesState.error : '');
  const loading = !error && !noEmployees && (warehouseId === null ? !warehouseState.loaded && !warehouseState.error : !listReady || !activeReady || (!!employee && !ready));
  const foregroundKey = JSON.stringify([team, system, warehouseChoice, month, chosenEmployee, manualRefresh]);
  const foregroundLoading = useForegroundLoading(loading && !warehouseState.error && !hasCurrentData, foregroundKey);
  useEffect(() => { onForegroundLoadingChange(foregroundLoading); }, [foregroundLoading, onForegroundLoadingChange]);


  useEffect(() => {
    saveSalesFilters(personFiltersKey, { month, warehouseChoice, chosenEmployee });
    saveSalesFilters(basePersonFiltersKey+':system-date',{month});
  }, [month, warehouseChoice, chosenEmployee, personFiltersKey,basePersonFiltersKey]);

  // Các điều chỉnh là dữ liệu riêng tại trình duyệt, tách theo nhân viên/tháng.
  // Đọc lại khi thay nhân viên hoặc tháng; không ghi vào API/backend.
  useEffect(() => {
    const [employeeId, selectedMonth] = [employee, month];
    const localEmployeeId = scopedTemporaryEmployeeId(employeeId,isSale,system);
    const load = () => setTemporaryRevenue({ scope: key, entries: readTemporaryRevenue(localEmployeeId, selectedMonth) });
    load();
    const onStorage = (event) => {
      if (event.key === temporaryRevenueStorageKey(localEmployeeId, selectedMonth)) load();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [key, employee, month, isSale, system]);

  useEffect(() => {
    if (warehouseId === null) return;
    const controller = new AbortController();
    (isSale ? fetchSaleMarketingEmployees : fetchMarketingRealSalesEmployees)(employeeWarehouseScope, lookupMonth, controller.signal).then((items) => {
      if (!controller.signal.aborted) setEmployeeState({ scope, items, error: '', version: refresh });
    }).catch((e) => {
      if (!controller.signal.aborted) setEmployeeState({ scope, items: [], error: salesErrorMessage(e), version: refresh });
    });
    return () => controller.abort();
  }, [warehouseId, lookupMonth, scope, refresh, isSale, employeeWarehouseScope]);

  // Một truy vấn thống kê theo tháng, không kiểm tra từng nhân viên riêng lẻ.
  // /sales/ranking đã có sẵn từ V12 và trả revenueThb theo nhân viên trên tất cả các kho.
  useEffect(() => {
    if (systemIds === null) return;
    if (month > today.slice(0, 7)) {
      setActiveSalesState({ month, rows: [], error: '', version: refresh });
      return undefined;
    }
    const controller = new AbortController();
    const start = `${month}-01`;
    const last = `${month}-${String(daysInMonth(month)).padStart(2, '0')}`;
    const end = last < today ? last : today;
    (isSale ? fetchSaleMarketingRanking : fetchMarketingRealSalesRanking)(start, end, controller.signal, systemIds).then(({ rows }) => {
      if (!controller.signal.aborted) {
        setActiveSalesState({ month, rows, error: '', version: refresh });
      }
    }).catch((cause) => {
      if (!controller.signal.aborted) {
        // Nếu làm mới thất bại, giữ danh sách đã xác minh của cùng tháng, không hiện lại 316 tài khoản.
        setActiveSalesState((previous) => ({
          month, rows: previous.month === month ? previous.rows : null,
          error: salesErrorMessage(cause), version: refresh,
        }));
      }
    });
    return () => controller.abort();
  }, [month, today, refresh, isSale, systemIds]);

  useEffect(() => {
    const controller = new AbortController();
    targetRequest.current = controller;
    (isSale ? fetchSaleMarketingTargets : fetchEmployeeTargets)(month, controller.signal).then((result) => {
      if (!controller.signal.aborted) setTargetState({ month, ...result, error: result.targetOffline ? TARGET_SYNC_PENDING : '' });
    }).catch((error) => {
      if (!controller.signal.aborted) setTargetState((previous) => ({ month, targets: previous.month === month ? previous.targets : null, canEdit: false, targetOffline: isTargetDbUnavailable(error), error: isTargetDbUnavailable(error) ? TARGET_SYNC_PENDING : salesErrorMessage(error) }));
    });
    return () => { controller.abort(); if (targetRequest.current === controller) targetRequest.current = null; };
  }, [month, refresh, isSale]);

  useEffect(() => {
    if (!employee) return;
    const controller = new AbortController();
    (isSale ? fetchSaleMarketingDaily : fetchMarketingRealSalesDaily)(month, employee, controller.signal, systemIds).then((result) => {
      if (!controller.signal.aborted) setSalesState({ key, requestKey, rows: result.rows, dailyRanks: result.dailyRanks || {}, error: '', updatedAt: result.updatedAt, measureLabel: result.measureLabel || 'Doanh số' });
    }).catch((e) => {
      if (!controller.signal.aborted) setSalesState({ key, requestKey, rows: [], error: salesErrorMessage(e), updatedAt: null });
    });
    return () => controller.abort();
  }, [month, employee, key, requestKey, isSale, systemIds]);

  // Chỉ tải hai tháng giáp ranh khi tuần đầu/cuối thực sự kéo qua tháng đó.
  // Không thêm các ngày ngoài tháng vào bảng, tổng tháng hay biểu đồ.
  useEffect(() => {
    if (!employee || !hasCurrentData) return undefined;
    const controller = new AbortController();
    const first = `${month}-01`;
    const last = `${month}-${String(daysInMonth(month)).padStart(2, '0')}`;
    const firstWeek = fullWeekRange(first);
    const lastWeek = fullWeekRange(last);
    const previousMonth = shiftMonth(month, -1);
    const nextMonth = shiftMonth(month, 1);
    const previousNeeded = firstWeek.startDate < first;
    const nextNeeded = lastWeek.endDate > last;
    const adjacentKey = requestKey;
    const loadMonth = async (neighborMonth, start, end) => {
      if (start > today) return [];
      const result = await (isSale ? fetchSaleMarketingDaily : fetchMarketingRealSalesDaily)(neighborMonth, employee, controller.signal, systemIds);
      const fullRows = buildRows(neighborMonth, result.rows);
      // Số chỉnh tạm trong tháng liền kề chỉ hiển thị với người có quyền chỉnh tạm.
      const overrides = canEditTemporaryRevenue
        ? readTemporaryRevenue(scopedTemporaryEmployeeId(employee,isSale,system), neighborMonth)
        : {};
      return applyTemporaryRevenue(fullRows, overrides, today).filter((row) => row.date >= start && row.date <= end);
    };
    const prevRequest = previousNeeded ? loadMonth(previousMonth, firstWeek.startDate, first) : Promise.resolve([]);
    const nextRequest = nextNeeded ? loadMonth(nextMonth, last, lastWeek.endDate) : Promise.resolve([]);
    Promise.allSettled([prevRequest, nextRequest]).then(([previous, next]) => {
      if (controller.signal.aborted) return;
      const errors = [];
      if (previous.status === 'rejected') errors.push('tháng trước');
      if (next.status === 'rejected') errors.push('tháng sau');
      setAdjacentState({
        key: adjacentKey,
        rows: [
          ...(previous.status === 'fulfilled' ? previous.value : []),
          ...(next.status === 'fulfilled' ? next.value : []),
        ].filter((row) => row.date < first || row.date > last),
        previous: previous.status === 'fulfilled',
        next: next.status === 'fulfilled',
        error: errors.length ? `Chưa lấy được doanh số ${errors.join(' và ')} nên tổng tuần giáp tháng đang để trống. Hãy thử Đồng bộ ngay.` : '',
      });
    });
    return () => controller.abort();
  }, [employee, hasCurrentData, requestKey, month, isSale, today, canEditTemporaryRevenue, systemIds, system]);

  // V19.57: hạng ngày đồng bộ trực tiếp từ dữ liệu sale-report của biểu đồ.

  // Xếp hạng tuần dùng số Doanh số GỐC của Pancake (không áp dụng chỉnh tạm),
  // so sánh nhân viên theo tuần Thứ Hai–Chủ Nhật, kể cả tuần giao hai tháng.
  useEffect(() => {
    if (valleyOnly || !employee || !hasCurrentData) return undefined;
    const controller = new AbortController();
    fetchWeeklyRanks(month, employee, isSale ? 'sale' : 'marketing', controller.signal, systemIds)
      .then((ranks) => {
        if (!controller.signal.aborted) setWeeklyRanksState({ key: requestKey, ranks, error: '' });
      })
      .catch((cause) => {
        if (!controller.signal.aborted) setWeeklyRanksState({ key: requestKey, ranks: {}, error: salesErrorMessage(cause) });
      });
    return () => controller.abort();
  }, [employee, hasCurrentData, requestKey, month, isSale, systemIds, valleyOnly]);

  function changeWarehouse(value) {
    if (value !== warehouseId || (warehouseChoice !== null && warehouseChoice !== warehouseId)) setEmployee('');
    setWarehouseChoice(value);
  }

  function changeEmployee(value) {
    setWarehouseChoice(warehouseId);
    setEmployee(value);
  }

  const [adsSettingsRevision,setAdsSettingsRevision]=useState(0);
  const [adsConnection,setAdsConnection]=useState(()=>valleyOnly?readValleyConnection():null);
  const [adsWarmRequest,setAdsWarmRequest]=useState(0);
  const [showAdsSetupProgress,setShowAdsSetupProgress]=useState(false);
  const adsWarmCounter=useRef(0);
  function changeAdsConnection(value,warm=false){
    setAdsConnection(value);setAdsSettingsRevision(n=>n+1);
    setAdsWarmRequest(warm&&value?++adsWarmCounter.current:0);
    setShowAdsSetupProgress(Boolean(warm&&value));
  }
  useEffect(()=>{
    if(!valleyOnly)return;
    function sync(e){if(e.key===VALLEY_CONNECTION_KEY||e.key===null)changeAdsConnection(readValleyConnection());}
    window.addEventListener('storage',sync);return()=>window.removeEventListener('storage',sync);
  },[valleyOnly]);
  const adsState=useValleyAdReport({employeeId:valleyOnly?employee:'',month,today,manualRefresh,settingsRevision:adsSettingsRevision,connection:adsConnection,warmRequest:adsWarmRequest});
  useEffect(()=>{if(adsState.status!=='loading')setShowAdsSetupProgress(false);},[adsState.status]);
  const originalRows = useMemo(() => buildRows(month, hasCurrentData && !error ? salesState.rows : []), [month, hasCurrentData, error, salesState.rows]);
  const adsCosts=useMemo(()=>calculateValleyAdCosts(adsState.report,rate,originalRows,hasCurrentData&&!error),[adsState.report,rate,originalRows,hasCurrentData,error]);
  const normalizedDrafts = useMemo(() => normalizeTemporaryRevenue(currentDrafts, originalRows), [currentDrafts, originalRows]);
  const activeOverrides = isEditingRevenue ? normalizedDrafts.entries : storedOverrides;
  const rows = useMemo(() => applyTemporaryRevenue(originalRows, canEditTemporaryRevenue ? activeOverrides : {}, today), [originalRows, activeOverrides, canEditTemporaryRevenue, today]);
  const hasAdjustedRevenue = rows.some((row) => row.temporaryAdjusted);
  const futureForecastDays = rows.filter((row) => row.temporaryForecast).length;
  const summary = useMemo(() => calculateSummary(rows, targetVnd, rate, today), [rows, targetVnd, rate, today]);
  const adjacentReady = adjacentState.key === requestKey;
  const weekGroups = useMemo(() => groupWeeklyRows(rows, rate,
    adjacentReady ? adjacentState.rows : [], {
      previous: adjacentReady && adjacentState.previous,
      next: adjacentReady && adjacentState.next,
    }), [rows, rate, adjacentReady, adjacentState.rows, adjacentState.previous, adjacentState.next]);
  // Tổng tuần CSV ghi vào ngày cuối cùng xuất hiện trong bảng của tháng hiện tại.
  const weeks = useMemo(() => new Map(weekGroups.map((week) => [week.rows.at(-1).date, week.totalVnd])), [weekGroups]);
  // Khi vào báo cáo tháng hiện tại, đặt hôm nay ở hàng thứ ba (hiện cả 2 ngày trước).
  // Chỉ cuộn vùng bảng, KHÔNG cuộn trang; không tự nhảy lại mỗi phút khi đồng bộ.
  useLayoutEffect(() => {
    if (month !== today.slice(0, 7)) {
      lastDailyAutoScrollKey.current = '';
      return;
    }
    if (!rows.length) return;
    const scrollKey = `${team}:${month}:${employee}`;
    if (lastDailyAutoScrollKey.current === scrollKey) return;
    const wrap = dailyTableScrollRef.current;
    if (!wrap) return;
    const selector = window.matchMedia('(max-width: 767px)').matches
      ? '.sd-table-mobile' : '.sd-table-desktop';
    const table = wrap.querySelector(selector);
    if (!table) return;
    const dayRows = Array.from(table.querySelectorAll('tbody tr[data-date]'));
    const todayIndex = dayRows.findIndex((row) => row.dataset.date === today);
    if (todayIndex < 0) return;
    const firstVisible = dayRows[Math.max(0, todayIndex - 2)];
    const headerHeight = table.tHead?.getBoundingClientRect().height || 0;
    const targetTop = firstVisible.getBoundingClientRect().top
      - wrap.getBoundingClientRect().top + wrap.scrollTop - headerHeight;
    wrap.scrollTop = Math.max(0, targetTop);
    lastDailyAutoScrollKey.current = scrollKey;
  }, [month, today, team, employee, rows.length]);

  const dailyRanks = salesState.requestKey === requestKey ? (salesState.dailyRanks || {}) : {};
  const dailyRanksError = ''; // V19.57: Không còn lỗi API rank riêng.
  const weeklyRanks = weeklyRanksState.key === requestKey ? weeklyRanksState.ranks : {};
  const weeklyRanksError = weeklyRanksState.key === requestKey ? weeklyRanksState.error : '';
  const weeklyRankLabel = (week) => weeklyRankForGroup(week, weeklyRanks);
  const weeklyThb = (week) => weeklyRevenueThb(week, rate);
  const rankLabel = (date) => Number.isSafeInteger(dailyRanks[date]) && dailyRanks[date] > 0 ? `#${dailyRanks[date]}` : '—';
  const [chartRef, chartVisible] = useRevealOnView(`${team}:${month}:${employee}`);
  const chartGuides = useMemo(
    () => calculateSalesChartLayout(rows, calculateSalesChartGuides(rows, today, targetVnd, rate)),
    [rows, today, targetVnd, rate],
  );
  const fillWidth = Math.max(0, Math.min(100, (summary.ratio ?? 0) * 100));
  const color = summary.ratio == null ? '#e9eef4' : progressColor(summary.ratio);
  const [year, monthNumber] = month.split('-');
  const detailRow = rows.find(row => row.date === selectedDay) || null;
  const detailEmployee = searchableEmployees.find(person => person.id === employee);
  const closeDayOrders = useCallback(() => setSelectedDay(''), []);
  const openDayOrders = useCallback((date) => { if (employee && hasCurrentData) setSelectedDay(date); }, [employee, hasCurrentData]);
  useEffect(() => { setSelectedDay(''); }, [key]);

  // Row clicks delegate to the existing order drawer; keep the native button
  // for keyboard users and never intercept the temporary-revenue inputs.
  function handleValleyDayRowClick(event, date) {
    if (event.defaultPrevented || event.target.closest?.('button,input,select,textarea,a,label,[contenteditable],.sd-revenue-edit-cell')) return;
    event.currentTarget.querySelector('.sd-day-details-btn:not(:disabled)')?.focus({ preventScroll: true });
    openDayOrders(date);
  }


  function beginTemporaryEdit() {
    if (!canEditTemporaryRevenue) return;
    setRevenueDrafts({ scope: key, values: Object.fromEntries(Object.entries(storedOverrides).map(([date, value]) => [date, String(value)])) });
    setEditingRevenueScope(key);
    setTemporaryNotice(null);
  }

  function updateTemporaryDraft(date, value) {
    if (!isEditingRevenue) return;
    setRevenueDrafts((previous) => ({ scope: key, values: { ...(previous.scope === key ? previous.values : {}), [date]: value } }));
    setTemporaryNotice(null);
  }

  function saveTemporaryEdits() {
    if (!isEditingRevenue || normalizedDrafts.invalidDates.length) return;
    try {
      writeTemporaryRevenue(scopedTemporaryEmployeeId(employee,isSale,system), month, normalizedDrafts.entries);
      setTemporaryRevenue({ scope: key, entries: normalizedDrafts.entries });
      setEditingRevenueScope('');
      setTemporaryNotice({ scope: key, error: false, message: Object.keys(normalizedDrafts.entries).length
        ? `Đã lưu tạm ${Object.keys(normalizedDrafts.entries).length} ngày trên trình duyệt này.`
        : 'Đã trở về doanh thu thực từ Pancake POS.' });
    } catch {
      setTemporaryNotice({ scope: key, error: true, message: 'Không lưu được điều chỉnh trên trình duyệt này. Hãy kiểm tra chế độ riêng tư hoặc bộ nhớ trình duyệt.' });
    }
  }

  function discardTemporaryEdits() {
    setEditingRevenueScope('');
    setTemporaryNotice(null);
  }

  function resetTemporaryRevenue() {
    if (!canEditTemporaryRevenue || (!adjustedDates && !hasAdjustedRevenue)) return;
    if (!window.confirm(`Khôi phục doanh thu Pancake gốc cho nhân viên đang chọn, tháng ${month}? Điều chỉnh tạm của tháng này sẽ bị xóa.`)) return;
    try {
      writeTemporaryRevenue(scopedTemporaryEmployeeId(employee,isSale,system), month, {});
      setTemporaryRevenue({ scope: key, entries: {} });
      setRevenueDrafts({ scope: key, values: {} });
      setEditingRevenueScope('');
      setTemporaryNotice({ scope: key, error: false, message: 'Đã khôi phục doanh số gốc. Các lần đồng bộ tiếp theo vẫn lấy từ Pancake POS.' });
    } catch {
      setTemporaryNotice({ scope: key, error: true, message: 'Không thể xóa điều chỉnh đã lưu. Vui lòng kiểm tra quyền lưu trữ trình duyệt.' });
    }
  }

  function renderRevenueCell(row, mobile = false) {
    const amount = thb(row.revenueThb);
    if (!isEditingRevenue) {
      return <span className={row.temporaryAdjusted ? 'sd-temp-value' : ''}>{amount}{row.temporaryAdjusted && <small className="sd-temp-asterisk" title="Doanh số đã chỉnh tạm"> •</small>}</span>;
    }
    const entered = Object.hasOwn(currentDrafts, row.date) ? currentDrafts[row.date] : originalRows.find((original) => original.date === row.date)?.revenueThb ?? '';
    const invalid = String(entered).trim() !== '' && parseTemporaryThb(entered) === null;
    return <span className={`sd-revenue-edit-cell ${mobile ? 'sd-revenue-edit-mobile' : ''}`}>
      <input type="text" inputMode="numeric" className="sd-revenue-input" value={entered}
        aria-label={`Doanh số THB ngày ${row.date}`} aria-invalid={invalid}
        title="Nhập THB nguyên, ví dụ 10240 hoặc 10.240"
        onChange={(event) => updateTemporaryDraft(row.date, event.target.value)}/>
      {row.temporaryAdjusted && <button type="button" className="sd-revenue-day-reset" title="Trả về doanh số gốc của ngày" aria-label={`Khôi phục ngày ${row.date}`} onClick={() => updateTemporaryDraft(row.date, '')}>↺</button>}
    </span>;
  }

  function exportCsv() {
    const metric = 'Doanh số';
    const headers = valleyOnly ? [...VALLEY_DAILY_CSV_HEADERS] : ['Ngày', 'Số đơn', `${metric} THB`, `${metric} VND`, 'Xếp hạng','Tổng tuần VND'];
    if (hasAdjustedRevenue) headers.push('Doanh số THB gốc (Pancake)', 'Nguồn số liệu');
    const originalByDate = new Map(originalRows.map((row) => [row.date, row]));
    const lines = [headers, ...rows.map((r) => {
      const weekVnd=weeks.get(r.date) == null ? '' : Math.round(weeks.get(r.date));
      const cells = valleyOnly ? valleyDailyCsvRow(r,adsCosts?.days.get(r.date),rate) : [r.date, r.orders ?? '', r.revenueThb ?? '', r.recorded ? Math.round(r.revenueThb * rate) : '',dailyRanks[r.date] ?? '',weekVnd];
      if (hasAdjustedRevenue) cells.push(originalByDate.get(r.date)?.revenueThb ?? '', r.temporaryAdjusted ? (r.temporaryForecast ? 'Dự kiến - điều chỉnh tạm' : 'Điều chỉnh tạm') : 'Pancake POS');
      return cells;
    })];
    const blob = new Blob(['\uFEFF', lines.map((line) => line.join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url; anchor.download = `${isSale ? 'sale-' : ''}doanh-so-${hasAdjustedRevenue ? 'dieu-chinh-' : ''}${month}-${employee}.csv`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* V19.55: gộp các lỗi đồng bộ vào popup, không dùng thanh cảnh báo trong luồng trang. */
  const dashboardConnectionErrors = [
    error && `Không kết nối được báo cáo doanh số: ${error}`,
    warehouseState.error && `Không tải được danh sách cơ sở: ${warehouseState.error}`,
    warehouseState.loaded && systemIds === null && (valleyOnly ? 'Không xác định được duy nhất mã cơ sở VALLEY. Kiểm tra danh sách kho Pancake và thử lại.' : 'Không xác định đủ mã kho của hệ thống '+system+'. Kiểm tra tên kho Pancake và thử lại.'),
    adjacentReady && adjacentState.error && adjacentState.error,
    dailyRanksError && `Không tải được xếp hạng ngày: ${dailyRanksError}`,
    weeklyRanksError && `Không tải được xếp hạng tuần: ${weeklyRanksError}`,
    rankingConnectionError,
    onlineRateOffline && exchange?.unavailable && 'Không kết nối được tỉ giá trực tuyến. Tỉ giá đang tạm quy đổi 750 VND/THB.',
  ].filter(Boolean);
  return <>
    <DashboardErrorDialog errors={dashboardConnectionErrors} busy={loading} onRetry={() => { setRankingConnectionError(''); setFxRetry((n) => n + 1); requestManualRefresh(); }} />
      <div className="sd-heading sd-personal-heading">
        <div><div className="sd-overline">{valleyOnly ? 'BÁO CÁO DOANH SỐ MKT VALLEY' : isSale ? 'DOANH SỐ SALE' : 'BÁO CÁO DOANH SỐ'}</div><h1>Tổng quan tháng {Number(monthNumber)}/{year}</h1></div>
        <div className="sd-personal-heading-actions">
          <AppVersionBadge />
          <div className={`sd-status ${error ? 'sd-status-error' : ready ? 'sd-status-ok' : ''}`} role="status"><span className="sd-dot" aria-hidden="true"/><span className="sd-status-label">{error ? 'Lỗi kết nối' : loading ? 'Đang đồng bộ' : 'Pancake POS'}</span><small>{hasCurrentData && !error && salesState.updatedAt ? new Date(salesState.updatedAt).toLocaleString('vi-VN', {timeZone:'Asia/Bangkok'}) : 'Tự tải mỗi 1 phút'}</small></div>
          <button type="button" className="sd-primary" disabled={loading} onClick={requestManualRefresh}><Icon type="refresh"/> {loading ? 'Đang tải...' : 'Đồng bộ ngay'}</button>
        </div>
      </div>
      <nav className="sd-mobile-only sd-mobile-nav" aria-label="Đi nhanh đến báo cáo">
        <a href="#sd-summary">Thống kê</a><a href="#sd-daily">Theo ngày</a><a href="#sd-chart">Biểu đồ</a>{!valleyOnly && <a href="#sd-ranking">Xếp hạng</a>}<Link to={goalLink}>Mục tiêu</Link>
      </nav>
      <div className={`sd-filterbar sd-local-system-filters${valleyOnly ? " sd-valley-filters" : ""}`}>
        {!valleyOnly && <DashboardSystemFilter system={system} onChange={onSystemChange} ariaLabel="Hệ thống báo cáo cá nhân"/>}
        <EmployeeSearch employees={warehouseOptions} value={warehouseId} onChange={changeWarehouse} label="CƠ SỞ" noun="cơ sở" emptyLabel={valleyOnly ? "VALLEY" : "Tất cả các cơ sở"} disabled={valleyOnly || !warehouseState.loaded || systemIds===null}/>
        <EmployeeSearch employees={selectableEmployees} searchEmployees={searchableEmployees} value={employee} onChange={changeEmployee} emptyLabel={activeError ? 'Lỗi lọc nhân viên' : noEmployees ? 'Không có nhân viên' : listReady && activeReady ? 'Chọn nhân viên' : 'Đang lọc nhân viên...'}/>
        <label className="sd-field"><span>THÁNG BÁO CÁO</span><div className="sd-month"><button aria-label="Tháng trước" type="button" onClick={() => setMonth(shiftMonth(month, -1))}><Icon type="left"/></button><input aria-label="Tháng báo cáo" type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)}/><button aria-label="Tháng sau" type="button" onClick={() => setMonth(shiftMonth(month, 1))}><Icon type="right"/></button></div></label>
        <div className="sd-field sd-goal-field"><span>MỤC TIÊU (VND)</span><Link className="sd-target-link" title={goalLabel} aria-label={`Mục tiêu ${goalLabel}, quản lý mục tiêu`} to={goalLink}><span>{goalLabel}</span><small><span className="sd-target-action-full">Quản lý mục tiêu →</span><span className="sd-target-action-short" aria-hidden="true">Quản lý →</span></small></Link></div>
        <SalesRateField selectedRateMode={selectedRateMode} setSelectedRateMode={setSelectedRateMode}
          customRateInput={customRateInput} setCustomRateInput={setCustomRateInput} hasCustomRate={hasCustomRate}
          onlineRateOffline={onlineRateOffline} hasLiveRate={hasLiveRate} exchange={exchange}/>
      </div>
      {targetError && (targetState.targetOffline ? <TargetOfflineNotice cached={monthTargets !== null}/> : <p className="sd-alert" role="alert">{targetError}</p>)}
      {noEmployees && <div className="sd-alert sd-alert-neutral">{valleyOnly ? 'Không tìm thấy nhân viên Marketing có hoạt động tại VALLEY trong kỳ báo cáo.' : 'Không tìm thấy nhân viên tại cơ sở đang chọn. Chọn Tất cả các cơ sở để tìm trong danh sách nhân viên.'}</div>}
      {listReady && activeReady && searchableEmployees.length > 0 && !employee && <div className="sd-alert sd-alert-neutral">Chọn nhân viên để xem báo cáo cá nhân. Có thể gõ tên để tìm cả người chưa phát sinh doanh số.</div>}
      {(warehouseId || system !== 'all') && <p className="sd-filter-note">{valleyOnly ? 'Chỉ tính doanh số và đơn hàng Marketing tại VALLEY; mục tiêu tháng giữ nguyên theo từng nhân viên.' : <>Doanh số tính trong {system === 'all' ? 'toàn shop' : 'hệ thống '+system}; cơ sở chỉ lọc nhân viên. Mục tiêu tháng giữ nguyên theo từng nhân viên, không tự chia hệ thống.</>}</p>}
      {ready && !error && !salesState.rows.length && <div className="sd-alert sd-alert-neutral">Pancake chưa trả bản ghi cho nhân viên và tháng này. Các ngày chưa có dữ liệu được giữ trống.</div>}
      {hasAdjustedRevenue && <div className="sd-temp-banner" role="status"><strong>Doanh số đang được điều chỉnh tạm</strong><span>{isEditingRevenue ? 'Đang xem trước số liệu nhập.' : 'Đang dùng số đã lưu trên trình duyệt này.'} {futureForecastDays > 0 ? `${futureForecastDays} ngày tương lai là doanh số DỰ KIẾN, đã được cộng vào các tổng hiển thị.` : ''} Dữ liệu Pancake và bảng xếp hạng không thay đổi.</span></div>}


      {valleyOnly && <div className="sd-filterbar sd-valley-setup-panel">
        <ValleyAdSettings key={employee || "none"} employeeId={employee} lookupMonth={lookupMonth} onSaved={()=>{setAdsSettingsRevision(n=>n+1);setShowAdsSetupProgress(Boolean(adsConnection));}}/>
        <ValleyAdConnection connection={adsConnection} onSaved={value=>changeAdsConnection(value,Boolean(value))} adsState={adsState}/>
        {!adsConnection && <div className="sd-valley-setup-notice" role="status"><strong>Chưa thiết lập Facebook Ads.</strong> Nhập token để xem chi phí quảng cáo trên thiết bị này.</div>}
        {adsConnection && showAdsSetupProgress && adsState.status==='loading' && <ValleyAdSetupProgress state={adsState} compact/>}
      </div>}
      <section className="sd-metrics" aria-label="Chỉ số tổng quan">
        <Metric label={`${'Tổng doanh số'}${futureForecastDays ? ' (có dự kiến)' : ''}`} value={vnd(summary.revenueVnd)} note={thb(summary.revenueThb)} icon="chart" tone="sd-blue"/>
        <Metric label="Mục tiêu tháng" value={goalLabel} note={targetError ? (hasGoal ? 'Mục tiêu đã tải trước đó' : 'Mục tiêu chưa đồng bộ') : noGoal ? 'Chưa đặt mục tiêu' : hasGoal ? thb(summary.targetThb) : ''} icon="target" tone="sd-purple"/>
        <Metric label="Tổng số đơn" value={number(summary.orders)} note={null} icon="bag" tone="sd-green"/>
        <Metric label="Số ngày còn lại" value={summary.daysLeft === 0 ? 'HẾT THÁNG' : `${summary.daysLeft} ngày`} note={null} icon="calendar" tone="sd-orange"/>
      </section>

      <section className="sd-progress-card">
        <div className="sd-section-heading"><div><h2>Tiến độ hoàn thành mục tiêu</h2></div><span className="sd-progress-tag" style={{ backgroundColor: `${color}45` }}>{targetError ? (hasGoal ? 'Mục tiêu đã tải trước đó' : 'Mục tiêu chưa đồng bộ') : summary.ratio == null ? (noGoal ? 'Chưa đặt mục tiêu' : 'Chưa có dữ liệu') : summary.ratio >= 1 ? 'Đã đạt mục tiêu' : 'Đang thực hiện'}</span></div>
        <div className="sd-progress-track" role="progressbar" aria-label="Tiến độ doanh số" aria-valuenow={summary.ratio == null ? undefined : Math.round(fillWidth)} aria-valuemin={0} aria-valuemax={100} aria-valuetext={targetError ? (hasGoal ? 'Theo mục tiêu đã tải trước đó: '+percent(summary.ratio) : 'Mục tiêu chưa đồng bộ') : noGoal ? 'Chưa đặt mục tiêu' : percent(summary.ratio)}>
          <AnimatedProgressFill value={fillWidth} color={color}/><strong><AnimatedNumber value={percent(summary.ratio)} duration={1200}/></strong>
        </div>
        <div className="sd-progress-details"><span>Đã đạt <b><AnimatedNumber value={vnd(summary.revenueVnd)} duration={1000}/></b></span><span>Còn thiếu <b><AnimatedNumber value={vnd(summary.remainingVnd)} duration={1000}/></b></span></div>
        <div className="sd-legend" aria-label="Thang 10 mức tiến độ từ 10% đến 100% trở lên">{PROGRESS_COLORS.slice(1).map((c, i) => <div key={c}><span style={{ background: c }}/><small>{(i + 1) * 10}%{i === 9 ? '+' : ''}</small></div>)}</div>
      </section>

      <div className={`sd-main-grid${valleyOnly?" sd-valley-report-grid":""}`}>
        <section className="sd-panel sd-table-panel" id="sd-daily">
          <div className="sd-section-heading sd-revenue-header"><div><h2>Doanh số từng ngày</h2><p className="sd-detail-hint">Nhấn vào <strong>{valleyOnly ? 'dòng ngày' : 'ngày'}</strong> để xem chi tiết đơn hàng.</p>{(isEditingRevenue || adjustedDates > 0) && <small className="sd-temporary-subtitle">{isEditingRevenue ? 'Đang nhập thử · chưa lưu' : `${adjustedDates} ngày đã chỉnh tạm`}</small>}</div>
            <div className="sd-revenue-actions">
              {canEditTemporaryRevenue && (isEditingRevenue ? <>
                <button type="button" className="sd-primary sd-revenue-save" disabled={normalizedDrafts.invalidDates.length > 0} onClick={saveTemporaryEdits}><Icon type="check" size={16}/> Lưu tạm</button>
                <button type="button" className="sd-secondary" onClick={discardTemporaryEdits}>Hủy</button>
              </> : <button type="button" className="sd-secondary sd-edit-toggle" onClick={beginTemporaryEdit}><Icon type="pencil" size={16}/> Chỉnh tạm</button>)}
              {canEditTemporaryRevenue && (adjustedDates > 0 || (isEditingRevenue && hasAdjustedRevenue)) && <button type="button" className="sd-secondary sd-revenue-reset" onClick={resetTemporaryRevenue}><Icon type="undo" size={16}/> Khôi phục gốc</button>}
              <button type="button" className="sd-secondary" disabled={!ready || !!error || !summary.recordedDays || (isEditingRevenue && normalizedDrafts.invalidDates.length > 0)} onClick={exportCsv}><Icon type="download"/> Xuất CSV</button>
            </div>
          </div>
          {isEditingRevenue && <p className="sd-revenue-edit-note">Có thể nhập THB cho <strong>mọi ngày trong tháng</strong>, kể cả ngày chưa tới. Ngày tương lai là <strong>dự kiến</strong> và được cộng vào các thống kê tạm; không sửa dữ liệu Pancake. Để trống để bỏ điều chỉnh, nhập 0 để đặt doanh số bằng 0.</p>}
          {isEditingRevenue && normalizedDrafts.invalidDates.length > 0 && <p className="sd-revenue-validation" role="alert">{normalizedDrafts.invalidDates.length} ô THB chưa hợp lệ. Chỉ nhập số nguyên không âm (ví dụ: 10.240).</p>}
          {temporaryNotice?.scope === key && <p className={`sd-revenue-feedback ${temporaryNotice.error ? 'sd-revenue-validation' : ''}`} role="status">{temporaryNotice.message}</p>}
          {valleyOnly && <p className="sd-valley-table-hint">Vuốt ngang để xem đủ cột.</p>}
          <div className="sd-table-wrap" ref={dailyTableScrollRef}><table className={`sd-table sd-table-desktop${valleyOnly?' sd-valley-table':''}`}>
            <colgroup>
              <col className="sd-daily-col-date" />
              {valleyOnly && <><col className="sd-daily-col-scale"/><col className="sd-daily-col-test"/><col className="sd-daily-col-ad"/><col className="sd-daily-col-data"/></>}
              <col className="sd-daily-col-orders" />
              <col className="sd-daily-col-thb" />
              <col className="sd-daily-col-vnd" />
              {valleyOnly ? <><col className="sd-daily-col-tlc"/><col className="sd-daily-col-ratio"/></> : <><col className="sd-daily-col-rank" /><col className="sd-daily-col-week" /></>}
            </colgroup>
            <thead><tr><th>Ngày</th>{valleyOnly && <><th scope="col" title="Chi phí camp Nhân đã gồm phí (VND)">CP NHÂN</th><th scope="col" title="Chi phí camp Test đã gồm phí (VND)">CP TEST</th><th scope="col" title="Chi phí quảng cáo gồm phí (VND)">CPQC</th><th scope="col" title="Lượt bắt đầu cuộc trò chuyện + bình luận bài viết">DATA</th></>}<th>Số đơn</th><th>Doanh số THB</th><th>Doanh số VND</th>{valleyOnly ? <><th scope="col" title="Tỷ lệ chốt = số đơn / DATA × 100%">TLC</th><th scope="col" title="Chi phí gồm phí / doanh số Pancake gốc">CP/DS</th></> : <><th title="Xếp hạng theo doanh số gốc của nhân viên trong ngày">Xếp hạng</th><th>Tổng tuần THB / VND</th></>}</tr></thead>
            {weekGroups.map((week, weekIndex) => <tbody key={week.startDate} className={`sd-week-group ${weekIndex % 2 ? 'sd-week-alt' : ''}`}>
              {week.rows.map((r, index) => <tr key={r.date} data-date={r.date} onClick={valleyOnly && employee && hasCurrentData ? event => handleValleyDayRowClick(event, r.date) : undefined} className={`${valleyOnly && employee && hasCurrentData ? 'sd-valley-day-clickable' : ''} ${r.date === today ? 'sd-today' : ''} ${!r.recorded ? 'sd-future' : ''} ${r.temporaryAdjusted ? 'sd-temp-row' : ''} {r.temporaryForecast ? 'sd-forecast-row' : ''}`}>
                <td><div className="sd-date"><b><button type="button" className="sd-day-details-btn" disabled={!employee || !hasCurrentData} onClick={() => openDayOrders(r.date)} title={`Xem đơn hàng ngày ${r.date}`} aria-current={valleyOnly && r.date === today ? 'date' : undefined} aria-label={`Xem chi tiết đơn hàng ngày ${r.date}`}>{String(r.day).padStart(2, '0')}</button></b>{valleyOnly ? <span title={dayNames[r.weekday]}>{valleyDayNames[r.weekday]}</span> : <span>{dayNames[r.weekday]}{r.date === today && <small>Hôm nay</small>}</span>}</div></td>
                {valleyOnly && <ValleyAdCostCells value={adsCosts?.days.get(r.date)}/>}
                <td className={r.recorded ? 'sd-daily-orders' : ''}>{number(r.orders)}</td>
                <td className={`sd-daily-thb ${r.temporaryAdjusted ? 'sd-temp-thb-cell' : ''}`}>{renderRevenueCell(r)}</td><td className={r.recorded ? 'sd-daily-vnd' : ''}>{vnd(r.recorded ? r.revenueThb * rate : null)}</td>
                {valleyOnly ? <><ValleyClosingRateCell orders={r.orders} data={adsCosts?.days.get(r.date)?.data}/><ValleyAdRatioCell value={adsCosts?.days.get(r.date)}/></> : <td className="sd-daily-rank" title="Hạng theo doanh số Pancake của ngày; không thay đổi khi chỉnh tạm">{rankLabel(r.date)}</td>}
                {!valleyOnly && index === 0 && <td rowSpan={week.rows.length} className={`sd-week-total ${week.totalVnd == null ? 'sd-week-empty' : ''}`}>
                  <div className="sd-week-content">
                    <small className="sd-week-dates">{shortDate(week.startDate)}{week.startDate !== week.endDate ? ` – ${shortDate(week.endDate)}` : ''}</small>
                    <span className="sd-week-thb" title="Doanh số tuần bằng THB">{thb(weeklyThb(week))}</span>
                    <strong className="sd-week-vnd" title="Doanh số tuần quy đổi VND">{week.pending ? (adjacentState.error ? 'Chưa đủ dữ liệu' : 'Đang tải...') : vnd(week.totalVnd)}</strong>
                    {!valleyOnly && <span className="sd-week-rank" title="Xếp hạng theo Doanh số gốc của Pancake, không tính số chỉnh tạm">Hạng tuần: <b>{weeklyRankLabel(week)}</b></span>}
                  </div>
                </td>}
              </tr>)}
            </tbody>)}
          <tfoot><tr><td>TỔNG THÁNG{hasAdjustedRevenue && <small className="sd-total-temporary-label">{futureForecastDays ? 'Có số dự kiến' : 'Đã chỉnh tạm'}</small>}</td>{valleyOnly && <ValleyAdCostCells value={adsCosts?.totals} total/>}<td>{number(summary.orders)}</td><td className="sd-month-thb">{thb(summary.revenueThb)}</td><td className="sd-month-total">{vnd(summary.revenueVnd)}</td>{valleyOnly ? <><ValleyClosingRateCell orders={originalRows.some(row=>row.recorded&&Number.isFinite(row.orders))?summary.orders:null} data={adsCosts?.totals.data} total/><ValleyAdRatioCell value={adsCosts?.totals} total/></> : <><td>—</td><td>—</td></>}</tr></tfoot></table>
          {!valleyOnly && <table className="sd-table sd-table-mobile sd-mobile-only" aria-label="Doanh số từng ngày trên điện thoại">
            <colgroup><col className="sd-mobile-col-day"/><col className="sd-mobile-col-thb"/><col className="sd-mobile-col-rank"/><col className="sd-mobile-col-week"/></colgroup>
            <thead><tr><th scope="col">Ngày</th><th scope="col">Doanh số THB</th><th scope="col">Xếp hạng</th><th scope="col">Tổng tuần</th></tr></thead>
            {weekGroups.map((week, weekIndex) => <tbody key={week.startDate} className={`sd-week-group ${weekIndex % 2 ? 'sd-week-alt' : ''}`}>
              {week.rows.map((r, index) => <tr key={r.date} data-date={r.date} className={`${r.date === today ? 'sd-today' : ''} ${!r.recorded ? 'sd-future' : ''} ${r.temporaryAdjusted ? 'sd-temp-row' : ''} {r.temporaryForecast ? 'sd-forecast-row' : ''}`}>
                <td><div className="sd-date"><b><button type="button" className="sd-day-details-btn" disabled={!employee || !hasCurrentData} onClick={() => openDayOrders(r.date)} aria-label={`Xem chi tiết đơn hàng ngày ${r.date}`}>{String(r.day).padStart(2, '0')}</button></b></div></td>
                <td className="sd-mobile-daily-thb">{renderRevenueCell(r, true)}</td>
                <td className="sd-daily-rank" title="Hạng theo Doanh số thực tế">{rankLabel(r.date)}</td>
                {index === 0 && <td rowSpan={week.rows.length} className={`sd-week-total ${week.totalVnd == null ? 'sd-week-empty' : ''}`}><div className="sd-week-content">
                    <small className="sd-week-dates">{shortDate(week.startDate)}{week.startDate !== week.endDate ? ` – ${shortDate(week.endDate)}` : ''}</small>
                    <span className="sd-week-thb" title="Doanh số tuần bằng THB">{thb(weeklyThb(week))}</span>
                    <strong className="sd-week-vnd" title="Doanh số tuần quy đổi VND">{week.pending ? (adjacentState.error ? 'Chưa đủ dữ liệu' : 'Đang tải...') : vnd(week.totalVnd)}</strong>
                    <span className="sd-week-rank" title="Xếp hạng theo Doanh số gốc của Pancake, không tính số chỉnh tạm">Hạng tuần: <b>{weeklyRankLabel(week)}</b></span>
                  </div></td>}
              </tr>)}
            </tbody>)}
            <tfoot><tr><td>TỔNG THÁNG{hasAdjustedRevenue && <small className="sd-total-temporary-label">{futureForecastDays ? 'Có dự kiến' : 'Đã chỉnh'}</small>}</td><td>{thb(summary.revenueThb)}</td><td>—</td><td>{vnd(summary.revenueVnd)}</td></tr></tfoot>
          </table>}</div>
        </section>

          <section className={`sd-panel sd-summary${valleyOnly?' sd-valley-summary-merged':''}`} id="sd-summary"><div className="sd-section-heading"><div><h2>{valleyOnly?'Thống kê mục tiêu & chi phí quảng cáo':'Thống kê mục tiêu'}</h2>{hasAdjustedRevenue && <small className="sd-temporary-subtitle">Dữ liệu đã điều chỉnh</small>}</div>{valleyOnly&&<ValleyAdCostSync state={adsState}/>}</div>
            {valleyOnly&&<ValleyAdCostStatus state={adsState} costs={adsCosts}/>} 
            <div className="sd-summary-stats">
              <div className="sd-stats-header"><span>Chỉ số</span><span>THB</span><span>VND</span></div>
              <StatsRow title="Tỷ giá" left="฿1" right={`${rateFormat.format(rate)} ₫`} tone="rate"/>
              <StatsRow title="Mục tiêu" left={thb(summary.targetThb)} right={goalLabel} tone="target"/>
              <StatsRow title={`${'Tổng doanh số'}${futureForecastDays ? ' (có dự kiến)' : ''}`} left={thb(summary.revenueThb)} right={vnd(summary.revenueVnd)} tone="revenue"/>
              {valleyOnly&&<ValleyAdCostSummaryRow costs={adsCosts} rate={rate}/>}
              <StatsRow title="Cần thêm" left={thb(summary.remainingThb)} right={vnd(summary.remainingVnd)} tone={summary.remainingVnd === 0 ? 'revenue' : 'remaining'}/>
              <StatsRow title="Mỗi ngày cần" left={summary.daysLeft ? thb(summary.needThbPerDay) : '—'} right={summary.daysLeft ? vnd(summary.needPerDay) : '—'} tone="daily"/>
            </div>
            {valleyOnly?<div className="sd-valley-summary-ratios">
              <div className="sd-completion" style={{ background: color }}><span>HOÀN THÀNH</span><strong><AnimatedNumber value={percent(summary.ratio)} duration={1200}/></strong></div>
              <ValleyAdCostRatio costs={adsCosts}/>
            </div>:<div className="sd-completion" style={{ background: color }}><span>HOÀN THÀNH</span><strong><AnimatedNumber value={percent(summary.ratio)} duration={1200}/></strong></div>}
            <div className="sd-converted">
              <div>{valleyOnly?<div className="sd-valley-conversion-head"><span>Doanh số (780)</span></div>:<span>Doanh số (780)</span>}<strong><AnimatedNumber value={vnd(summary.revenue780)} duration={1000}/></strong><small>1 THB = 780 VND</small></div>
              <div>{valleyOnly?<div className="sd-valley-conversion-head"><span>Doanh số (trực tuyến)</span><ValleyConversionTimestamp exchange={exchange}/></div>:<span>Doanh số (trực tuyến)</span>}<strong>{vnd(summary.revenueThb != null && exchange?.rate ? summary.revenueThb * exchange.rate : null)}</strong><small>{exchange?.rate ? `1 THB = ${rateFormat.format(exchange.rate)} VND` : exchange?.unavailable ? 'Không lấy được tỷ giá' : 'Đang tải tỷ giá...'}</small>{!valleyOnly && exchange?.rate && <small>{exchange.stale ? 'Dữ liệu cũ · ' : 'Cập nhật · '}{new Date(exchange.updatedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Bangkok' })}</small>}</div>
            </div>
            <div className="sd-rate-source">Nguồn tỉ giá trực tuyến: {exchange?.source === 'Frankfurter' ? <a href="https://frankfurter.dev/" target="_blank" rel="noreferrer">Frankfurter</a> : exchange?.source === 'Currency API' ? <a href="https://github.com/fawazahmed0/exchange-api" target="_blank" rel="noreferrer">Currency API</a> : <a href="https://www.exchangerate-api.com" target="_blank" rel="noreferrer">ExchangeRate API</a>}{exchange?.stale ? ' · Dữ liệu cũ' : ''}</div>
          </section>
      </div>
      <SalesRevenueChart weekGroups={weekGroups} chartGuides={chartGuides} chartRef={chartRef}
        chartVisible={chartVisible} futureForecastDays={futureForecastDays} canOpenOrders={Boolean(employee && hasCurrentData)}
        openDayOrders={openDayOrders} rankLabel={rankLabel} weeklyRankLabel={weeklyRankLabel} weeklyThb={weeklyThb} today={today} valleyOnly={valleyOnly} adCosts={adsCosts}/>
    {valleyOnly&&<ValleyCampaignTable key={JSON.stringify([employee,month,adsSettingsRevision])} employeeId={employee} employeeName={detailEmployee?.name||''} month={month} today={today} rate={rate} connection={adsConnection}/>}
    {/* Keep the fixed drawer outside the shell's stacking context, as in V19.63. */}
    {overlayParent && createPortal(
      <DayOrdersDrawer date={selectedDay} onClose={closeDayOrders} employeeId={employee} employeeName={detailEmployee?.name || ''}
      team={team} today={today} warehouseOptions={warehouseOptions} systemIds={systemIds} daySummary={detailRow}/>, overlayParent)}
  </>;
}
