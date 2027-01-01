import { TARGET_SYNC_PENDING, isTargetDbUnavailable } from '../sales/models/targetAvailability.js';
import { startVisibleRefresh } from '../dashboard-shared/visibleRefresh';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {resolveSystemWarehouseIds,systemWarehouseOptions,systemWarehouseChoice,VALLEY_SCOPE} from '../dashboard-shared/systemScope.js';
import DashboardHeader from '../dashboard-shared/DashboardHeader';
import EmployeeTargetManager from '../sales/components/EmployeeTargetManager';
import SaleTargetManager from '../sale/SaleTargetManager';
import { todayInBangkok } from '../sales/models/salesDashboardModel';
import { resolveWarehouseChoice } from '../sales/utils/salesFilterStorage';
import { fetchSalesEmployees, fetchSalesWarehouses, fetchEmployeeTargets, saveEmployeeTargets, fetchExchangeRate, salesErrorMessage } from '../../services/salesService';
import { fetchMarketingGoalEmployees } from '../sales/realSalesAdapter';
import '../sales/SalesDashboard.css';
import './GoalsDashboard.css';

const MONTH_RE = /^(20\d{2}|2100)-(0[1-9]|1[0-2])$/;
const RATE_MODE_KEY = 'pixelalbum-sales-dashboard-rate-mode';

function readRateMode() {
  try {
    const mode = localStorage.getItem(RATE_MODE_KEY);
    return ['750', '780', 'online'].includes(mode) ? mode : '750';
  } catch { return '750'; }
}

// Marketing dùng API /sales/targets, tách hẳn mục tiêu Sale.
function MarketingGoals({ month, onMonthChange, rate, refresh, system, onSystemChange }) {
  const valleyOnly=system===VALLEY_SCOPE;
  const [warehouses, setWarehouses] = useState([]);
  const [warehouseError, setWarehouseError] = useState('');
  const [warehouseChoice, setWarehouseChoice] = useState('');
  const [warehousesLoaded,setWarehousesLoaded]=useState(false);
  const systemIds=useMemo(()=>resolveSystemWarehouseIds(warehouses,system),[warehouses,system]);
  const warehouseOptions=useMemo(()=>valleyOnly?systemWarehouseOptions(warehouses,system):[{id:'',name:'Tất cả các cơ sở'},...systemWarehouseOptions(warehouses,system)],[warehouses,system,valleyOnly]);
  const warehouseId=!warehousesLoaded||systemIds===null?null:valleyOnly?systemIds[0]:systemWarehouseChoice(warehouseChoice,warehouseOptions);
  const employeeWarehouseScope=warehouseId||systemIds||'';
  const [employeeState, setEmployeeState] = useState({ key: '', items: [], error: '' });
  const [targetRetry, setTargetRetry] = useState(0);
  const [rosterRetry, setRosterRetry] = useState(0);
  const [targetState, setTargetState] = useState({ month: '', targets: null, canEdit: false, error: '' });

  useEffect(() => {
    const controller = new AbortController();
    fetchSalesWarehouses(controller.signal).then((items) => {
      if (!controller.signal.aborted) { setWarehouses(items); setWarehousesLoaded(true); setWarehouseError(''); }
    }).catch((error) => {
      if (!controller.signal.aborted) setWarehouseError(salesErrorMessage(error));
    });
    return () => controller.abort();
  }, [refresh, rosterRetry]);

  useEffect(() => {
    if (warehouseId === null) return;
    const controller = new AbortController();
    const key = `${warehouseId}:${month}`;
    fetchMarketingGoalEmployees(employeeWarehouseScope, month, controller.signal).then(({items, reportIncomplete}) => {
      if (!controller.signal.aborted) setEmployeeState({ key, items, error: '', reportIncomplete });
    }).catch((error) => {
      if (!controller.signal.aborted) setEmployeeState({ key, items: [], error: salesErrorMessage(error) });
    });
    return () => controller.abort();
  }, [month, warehouseId, refresh, employeeWarehouseScope, rosterRetry]);

  useEffect(() => {
    const controller = new AbortController();
    fetchEmployeeTargets(month, controller.signal).then((result) => {
      if (!controller.signal.aborted) setTargetState({ month, ...result, error: result.targetOffline ? TARGET_SYNC_PENDING : '' });
    }).catch((error) => {
      if (!controller.signal.aborted) setTargetState(previous => ({ month, targets: previous.month === month ? previous.targets : null, canEdit: false, targetOffline: isTargetDbUnavailable(error), error: isTargetDbUnavailable(error) ? TARGET_SYNC_PENDING : salesErrorMessage(error) }));
    });
    return () => controller.abort();
  }, [month, refresh, targetRetry]);
  const goalOffline = targetState.month === month && Boolean(targetState.error);
  useEffect(() => goalOffline ? startVisibleRefresh(() => setTargetRetry(n => n + 1)) : undefined, [goalOffline]);

  async function onSave(targetMonth, changes) {
    let result;
    try { result = await saveEmployeeTargets(targetMonth, changes); }
    catch (error) {
      if (isTargetDbUnavailable(error))
        setTargetState(previous => previous.month === targetMonth ? { ...previous, canEdit: false, targetOffline: isTargetDbUnavailable(error), error: isTargetDbUnavailable(error) ? TARGET_SYNC_PENDING : salesErrorMessage(error) } : previous);
      throw error;
    }
    setTargetState((previous) => previous.month === targetMonth
      ? { ...previous, targets: { ...previous.targets, ...result.targets } } : previous);
    return result;
  }

  const rosterKey = `${warehouseId}:${month}`;
  const employees = employeeState.key === rosterKey ? employeeState.items : [];
  const employeeError = employeeState.key === rosterKey ? employeeState.error : '';
  const rosterFailed = Boolean(warehouseError || employeeError || (employeeState.key === rosterKey && employeeState.reportIncomplete));
  useEffect(() => rosterFailed ? startVisibleRefresh(() => setRosterRetry(n => n + 1)) : undefined, [rosterFailed]);
  const currentTargets = targetState.month === month ? targetState : { targets: null, canEdit: false, error: '' };

  return <>
    {warehouseError && <p className="sd-alert" role="alert">Không tải được danh sách cơ sở: {warehouseError}</p>}
    {warehousesLoaded && systemIds===null && <p className="sd-alert">Không xác định đủ mã kho của hệ thống {system}. Vui lòng kiểm tra danh sách kho.</p>}
    {employeeError && <p className="sd-alert" role="alert">Không tải được nhân viên: {employeeError}</p>}
    {employeeState.key === rosterKey && employeeState.reportIncomplete && <p className="sd-alert sd-alert-neutral" role="status">Đang hiển thị danh sách Pancake; chưa bổ sung được nhân viên từ báo cáo doanh số.</p>}
    <EmployeeTargetManager team="marketing" employees={employees} system={system} onSystemChange={onSystemChange}
      month={month} onMonthChange={onMonthChange}
      warehouseId={warehouseId} warehouseOptions={warehouseOptions} onWarehouseChange={setWarehouseChoice}
      targets={currentTargets.targets} legacyTargets={{}} error={currentTargets.error} offline={currentTargets.targetOffline === true}
      canEdit={currentTargets.canEdit && !currentTargets.error} onSave={onSave} rate={rate} />
  </>;
}

export default function GoalsDashboard() {
  const today = todayInBangkok();
  const [searchParams, setSearchParams] = useSearchParams();
  const team = searchParams.get('team') === 'sale' ? 'sale' : 'marketing';
  const [systemByTeam,setSystemByTeam] = useState({marketing:'all',sale:'all'});
  const valleyOnly = team === 'marketing' && searchParams.get('scope') === 'valley';
  const system = valleyOnly ? VALLEY_SCOPE : systemByTeam[team];
  const changeSystem = (value) => setSystemByTeam(previous => ({ ...previous, [team]: value }));
  const requestedMonth = searchParams.get('goalMonth');
  const [month, setMonth] = useState(() => MONTH_RE.test(requestedMonth || '') ? requestedMonth : today.slice(0, 7));
  const [rateMode, setRateMode] = useState(readRateMode);
  const [onlineRate, setOnlineRate] = useState(null);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    if (MONTH_RE.test(requestedMonth || '')) setMonth((previous) => previous === requestedMonth ? previous : requestedMonth);
  }, [requestedMonth]); // Chỉ phản hồi khi URL thay đổi từ nút điều hướng.

  useEffect(() => {
    if (rateMode !== 'online') return;
    const controller = new AbortController();
    fetchExchangeRate(controller.signal)
      .then((result) => { if (!controller.signal.aborted) setOnlineRate(result.rate); })
      .catch(() => { if (!controller.signal.aborted) setOnlineRate(null); });
    return () => controller.abort();
  }, [rateMode, refresh]);

  const rate = rateMode === '780' ? 780 : rateMode === 'online' && onlineRate > 0 ? onlineRate : 750;

  function changeTeam(value) {
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous);
      next.set('team', value);
      if (value !== 'marketing') next.delete('scope');
      next.set('goalMonth', month);
      return next;
    });
  }

  function changeMonth(value) {
    if (!MONTH_RE.test(value)) return;
    setMonth(value);
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous);
      next.set('goalMonth', value);
      return next;
    }, { replace: true });
  }

  function changeRateMode(value) {
    setRateMode(value);
    try { localStorage.setItem(RATE_MODE_KEY, value); } catch { /* storage unavailable */ }
  }

  return <main className="sd-root sd-goals-page">
    <DashboardHeader active="targets" />
    <div className="sd-shell">
      <div className="sd-heading">
        <div><div className="sd-overline">MỤC TIÊU DOANH SỐ</div><h1>{valleyOnly ? 'Quản lý mục tiêu MKT VALLEY' : 'Quản lý mục tiêu nhân viên'}</h1></div>
        <button type="button" className="sd-primary" onClick={() => setRefresh((n) => n + 1)}>↻ Đồng bộ mục tiêu</button>
      </div>
      <div className="sd-goals-team-tabs" role="group" aria-label="Chọn đội quản lý mục tiêu">
        <button type="button" className={team === 'marketing' ? 'is-active' : ''} aria-pressed={team === 'marketing'} onClick={() => changeTeam('marketing')}>Marketing</button>
        <button type="button" className={team === 'sale' ? 'is-active' : ''} aria-pressed={team === 'sale'} onClick={() => changeTeam('sale')}>Sale</button>
      </div>
      <div className="sd-goals-toolbar">
        <label className="sd-field"><span>THÁNG MỤC TIÊU</span><input type="month" value={month} onChange={(event) => changeMonth(event.target.value)} /></label>
        <label className="sd-field"><span>TỈ GIÁ QUY ĐỔI (VND/THB)</span>
          <select value={rateMode} onChange={(event) => changeRateMode(event.target.value)}>
            <option value="750">750</option><option value="780">780</option><option value="online">Trực tuyến</option>
          </select>
        </label>
        <p className="sd-goals-rate-notice">{rateMode === 'online' && !(onlineRate > 0)
          ? 'Không lấy được tỷ giá trực tuyến; đang tạm quy đổi 750 VND/THB.'
          : ``}</p>
      </div>
      {system!=='all' && <p className="sd-filter-note">Mục tiêu tháng vẫn lưu một lần cho mỗi nhân viên; lọc theo {valleyOnly ? 'cơ sở VALLEY' : 'hệ thống '+system} không chia hoặc nhân đôi mục tiêu.</p>}
      {team === 'marketing'
        ? <MarketingGoals key={'marketing:'+system} system={system} onSystemChange={changeSystem} month={month} onMonthChange={changeMonth} rate={rate} refresh={refresh}/>
        : <SaleTargetManager key={'sale:'+system} system={system} onSystemChange={changeSystem} month={month} onMonthChange={changeMonth} rate={rate} refresh={refresh}/>}
    </div>
  </main>;
}
