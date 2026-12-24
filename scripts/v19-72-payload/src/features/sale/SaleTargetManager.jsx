import { TARGET_SYNC_PENDING, isTargetDbUnavailable } from '../sales/models/targetAvailability.js';
import { startVisibleRefresh } from '../dashboard-shared/visibleRefresh';
import {resolveSystemWarehouseIds,systemWarehouseOptions,systemWarehouseChoice} from '../dashboard-shared/systemScope.js';
import {fetchSaleMarketingEmployees} from './saleMarketingAdapter';
import { useEffect, useMemo, useState } from 'react';
import EmployeeTargetManager from '../sales/components/EmployeeTargetManager';
import { fetchSalesEmployees, fetchSalesWarehouses, salesErrorMessage } from '../../services/salesService';
import './SaleDashboard.css';
import { fetchSaleReport, fetchSaleTargets, saveSaleTargets } from './saleService';
import { todayInBangkok } from '../sales/models/salesDashboardModel';
import { hasSalesActivity, mergeEmployeeRoster } from '../sales/models/employeeCoverage.js';

// Quản lý mục tiêu Sale ngay trong tab Sale, lưu ở bảng PostgreSQL riêng.
// Không dựa vào tên chứa "Sale" vì nhân viên có thể đặt tên bất kỳ.
export default function SaleTargetManager({ month, onMonthChange, rate, refresh, onSaved, system='all', onSystemChange }) {
  const today = todayInBangkok();
  const [roster, setRoster] = useState([]);
  const [activeIds, setActiveIds] = useState([]);
  const [all, setAll] = useState(false);
  const [targetRetry,setTargetRetry] = useState(0);
  const [rosterRetry,setRosterRetry] = useState(0);
  const [state, setState] = useState({month:'',targets:null,canEdit:false,error:''});
  const [loadError, setLoadError] = useState('');
  const [warehouse, setWarehouse] = useState('');
  const [rawWarehouses,setRawWarehouses]=useState([]);
  const [warehouseReady,setWarehouseReady]=useState(false);
  const systemIds=useMemo(()=>resolveSystemWarehouseIds(rawWarehouses,system),[rawWarehouses,system]);
  const warehouses=useMemo(()=>[{id:'',name:'Tất cả cơ sở'},...systemWarehouseOptions(rawWarehouses,system)],[rawWarehouses,system]);
  const warehouseId=systemWarehouseChoice(warehouse,warehouses);
  const employeeWarehouseScope=warehouseId||systemIds||'';
  const maxMonth = today.slice(0,7);
  useEffect(() => {
    let disposed=false;const controller=new AbortController();
    fetchSalesWarehouses(controller.signal)
      .then(items=>{if(!disposed){setRawWarehouses(items);setWarehouseReady(true);}}).catch(e=>{if(!disposed)setLoadError(salesErrorMessage(e));});
    return ()=>{disposed=true;controller.abort()};
  },[refresh,rosterRetry]);
  useEffect(()=>{
    const controller=new AbortController();
    setLoadError('');
    setRoster([]);setActiveIds([]);
    if(system!=='all') {
      if(!warehouseReady)return ()=>controller.abort();
      if(systemIds===null){setLoadError('Không xác định đủ mã kho của hệ thống '+system);return ()=>controller.abort();}
      fetchSaleMarketingEmployees(employeeWarehouseScope,month,controller.signal).then(items=>{
        if(!controller.signal.aborted){setRoster(mergeEmployeeRoster(items));setActiveIds(items.map(p=>p.id));}
      }).catch(e=>{if(!controller.signal.aborted)setLoadError(salesErrorMessage(e));});
      return ()=>controller.abort();
    }
    const start=`${month}-01`;
    const end=month>maxMonth ? null : month===maxMonth ? today : `${month}-${String(new Date(Number(month.slice(0,4)),Number(month.slice(5,7)),0).getDate()).padStart(2,'0')}`;
    if(!end) {setRoster([]);setActiveIds([]);return ()=>controller.abort()}
    Promise.allSettled([
      fetchSalesEmployees('',month,controller.signal),
      fetchSaleReport(start,end,'assign',warehouse,controller.signal),
    ]).then(([employeeResult,reportResult])=>{
      if(controller.signal.aborted)return;
      const employees=employeeResult.status==='fulfilled'?employeeResult.value:[];
      if(reportResult.status==='rejected') {
        setRoster(employees);setActiveIds([]);
        setLoadError(salesErrorMessage(reportResult.reason));
        return;
      }
      const report=reportResult.value;
      // Lấy đủ nhân viên Sale từ dữ liệu phân công, không phụ thuộc nhân viên Marketing.
      setRoster(mergeEmployeeRoster(employees, report.rows));
      setActiveIds(report.rows.filter(hasSalesActivity).map(row=>row.employeeId));
    });
    return ()=>controller.abort();
  },[month,maxMonth,today,warehouse,refresh,system,systemIds,warehouseReady,employeeWarehouseScope,rosterRetry]);
  useEffect(()=>{
    const controller=new AbortController();
    fetchSaleTargets(month,controller.signal)
      .then(result=>{if(!controller.signal.aborted)setState({month,...result,error:result.targetOffline?TARGET_SYNC_PENDING:''})})
      .catch(error=>{if(!controller.signal.aborted)setState(previous=>({month,targets:previous.month===month?previous.targets:null,canEdit:false,targetOffline:isTargetDbUnavailable(error),error:isTargetDbUnavailable(error)?TARGET_SYNC_PENDING:salesErrorMessage(error)}))});
    return ()=>controller.abort();
  },[month,refresh,targetRetry]);
  const rosterFailed=Boolean(loadError);
  useEffect(()=>rosterFailed?startVisibleRefresh(()=>setRosterRetry(n=>n+1)):undefined,[rosterFailed]);
  const goalOffline=state.month===month && Boolean(state.error);
  useEffect(()=>goalOffline?startVisibleRefresh(()=>setTargetRetry(n=>n+1)):undefined,[goalOffline]);
  const employees=useMemo(()=>{
    const ids=new Set(activeIds);
    const saved=state.month===month?state.targets:{};
    return roster.filter(person=>all||ids.has(person.id)||(saved?.[`${person.id}:${month}`]??0)>0);
  },[roster,activeIds,all,state,month]);
  async function saveTargets(targetMonth,changes) {
    let result;
    try { result=await saveSaleTargets(targetMonth,changes); }
    catch(error) {
      if(isTargetDbUnavailable(error))
        setState(previous=>previous.month===targetMonth?{...previous,canEdit:false,targetOffline:isTargetDbUnavailable(error),error:isTargetDbUnavailable(error)?TARGET_SYNC_PENDING:salesErrorMessage(error)}:previous);
      throw error;
    }
    setState(previous=>previous.month===targetMonth?{...previous,targets:{...previous.targets,...result.targets}}:previous);
    onSaved?.();
    return result;
  }
  return <div className="sa-goal-admin">
    <div className="sa-goal-admin-tools">
      <strong>Quản lý mục tiêu Sale</strong>
      <label><input type="checkbox" disabled={system!=='all'} checked={all} onChange={event=>setAll(event.target.checked)}/> Hiện cả nhân viên chưa có đơn</label>
    </div>
    {loadError && <p className="sa-alert" role="alert">Không tải được nhân viên Sale: {loadError}</p>}
    <EmployeeTargetManager key="sale-target-manager" employees={employees} system={system} onSystemChange={onSystemChange} searchEmployees={!warehouseId || all ? roster : employees} month={month} onMonthChange={onMonthChange}
      warehouseId={warehouseId} warehouseOptions={warehouses} onWarehouseChange={setWarehouse}
      targets={state.month===month?state.targets:null} legacyTargets={{}}
      error={state.month===month?state.error:''} offline={state.month===month && state.targetOffline===true}
      canEdit={state.month===month&&state.canEdit&&!state.error} onSave={saveTargets} rate={rate}/>
  </div>;
}
