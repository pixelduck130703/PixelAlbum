import { startVisibleRefresh } from '../dashboard-shared/visibleRefresh';
import { Component, useEffect, useMemo, useState } from 'react';
import DashboardSystemFilter from '../dashboard-shared/DashboardSystem';
import {warehouseInSystem,resolveSystemWarehouseIds} from '../dashboard-shared/systemScope.js';
import DashboardHeader from '../dashboard-shared/DashboardHeader';
import DashboardErrorDialog from '../dashboard-shared/DashboardErrorDialog';
import DashboardLoadingNotice, { useForegroundLoading } from '../dashboard-shared/DashboardLoadingNotice';
import AnimatedNumber from '../dashboard-shared/AnimatedNumber';
import ReportPeriodPicker from '../dashboard-shared/ReportPeriodPicker';
import { todayInBangkok } from '../sales/models/salesDashboardModel';
import { fetchExchangeRate } from '../../services/salesService';
import { fetchWarehouseReport, warehouseReportErrorMessage } from './warehouseService';
import { PERIODS, rangeForPeriod, dateRangeError, sortedWarehouses, totalWarehouses } from './models/warehouseModel';
import { buildWarehouseInsights } from './models/warehouseInsights';
import '../sales/SalesDashboard.css';
import './WarehouseDashboard.css';
import './V19_55_MobileCompact.css';

// Bỏ kho cũ chỉ khi KHÔNG có đơn hoặc tiền phát sinh. Nếu có doanh thu,
// giữ dòng để không làm sai tổng và CSV khi đối soát với Pancake.
function isInactiveOrphanWarehouse(row) {
  if (!/^Kho không còn trong danh sách\s*\(/i.test(String(row?.name || ''))) return false;
  const amounts = ['orders','returnedOrders','priceThb','discountThb','shippingFeeThb','returnedShippingFeeThb','salesThb','revenueThb'];
  return amounts.every((field) => row[field] == null || Number(row[field]) === 0);
}

const moneyFormatter = new Intl.NumberFormat('vi-VN',{maximumFractionDigits:0});
const RATE_KEY = 'pixelalbum-sales-dashboard-rate-mode';
const number = (n) => n == null ? '—' : moneyFormatter.format(n);
const thb = (n) => n == null ? '—' : `${number(n)} ฿`;
const vnd = (n) => n == null ? '—' : `${number(n)} đ`;
const displayDate = (iso) => /^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? `${iso.slice(8,10)}/${iso.slice(5,7)}/${iso.slice(0,4)}` : iso;
function savedRate() { try {const v=localStorage.getItem(RATE_KEY);return ['750','780','online'].includes(v)?v:'750';} catch{return '750';} }
function quoteCsv(value) { let s=String(value??''); if(/^[=+@\-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'; }
function downloadCsv(filename, table) {
  const csv='\uFEFF'+table.map(row=>row.map(quoteCsv).join(',')).join('\r\n');
  const blob=new Blob([csv],{type:'text/csv;charset=utf-8;'});
  const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download=filename;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
const columns=[
  ['orders','Đơn chốt','count'],['returnedOrders','Đơn hoàn','count'],
  ['priceThb','Tiền hàng','thb'],['discountThb','Chiết khấu','thb'],
  ['shippingFeeThb','Phí VC thu khách','thb'],['returnedShippingFeeThb','Phí trả hàng VC','thb'],
  ['salesThb','Doanh số','thb'],['revenueThb','Doanh thu','thb'],
];

class WarehouseErrorBoundary extends Component {
  constructor(props) { super(props); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error, info) { console.error('[Cơ sở] Không dựng được giao diện:', error, info); }
  render() {
    if (!this.state.failed) return this.props.children;
    return <main className="sd-root wh-root">
      <DashboardHeader active="warehouse" />
      <div className="sd-shell wh-shell"><section className="wh-panel" style={{padding:24}}>
        <h2>Không mở được giao diện Cơ sở</h2>
        <p>Đã phát hiện lỗi khi hiển thị trang, không phải dữ liệu bằng 0. Anh nhấn Ctrl + F5 hoặc kiểm tra Console (F12) để xem lỗi JavaScript.</p>
        <button className="sd-primary" type="button" onClick={() => window.location.reload()}>Tải lại trang</button>
      </section></div>
    </main>;
  }
}

export default function WarehouseDashboard() {
  return <WarehouseErrorBoundary><WarehouseDashboardContent /></WarehouseErrorBoundary>;
}

function WarehouseDashboardContent(){
  const [system,setSystem]=useState('all');
  const today=todayInBangkok();
  const [period,setPeriod]=useState('today');
  const [start,setStart]=useState(today);
  const [end,setEnd]=useState(today);
  const [warehouseId,setWarehouseId]=useState('all');
  const [sortBy,setSortBy]=useState('revenueThb');
  const [descending,setDescending]=useState(true);
  const [rateMode,setRateMode]=useState(savedRate);
  const [exchange,setExchange]=useState(null);
  const [exchangeReady,setExchangeReady]=useState(false);
  const [refresh,setRefresh]=useState(0);
  const [manualRefresh,setManualRefresh]=useState(0);
  const requestManualRefresh=()=>{setManualRefresh(n=>n+1);setRefresh(n=>n+1);};
  const [report,setReport]=useState({key:'',rows:[],updatedAt:null,incomplete:false,error:'',loading:true,version:-1});
  const [from,to]=useMemo(()=>rangeForPeriod(period,today,start,end),[period,today,start,end]);
  const rangeError=dateRangeError(from,to,today);
  const key=`${from}:${to}`;
  const reportReady=report.key===key&&!report.loading&&!report.error;
  const foregroundLoading=useForegroundLoading(!rangeError && !(report.key===key&&report.updatedAt) && (report.key!==key || report.version!==refresh || report.loading), JSON.stringify([key,manualRefresh]));

  const systemIds=useMemo(()=>resolveSystemWarehouseIds(report.rows.map(r=>({id:r.warehouseId,name:r.name})),system),[report.rows,system]);
  const ready=reportReady&&systemIds!==null;
  const live=Number(exchange?.rate);
  const rate=rateMode==='780'?780:rateMode==='online'&&Number.isFinite(live)&&live>0?live:750;

  useEffect(()=>{try{localStorage.setItem(RATE_KEY,rateMode);}catch{}},[rateMode]);
  useEffect(() => startVisibleRefresh(() => setRefresh(n => n + 1)), []);
  useEffect(()=>{
    const controller=new AbortController();
    setExchangeReady(false);
    fetchExchangeRate(controller.signal).then((value)=>{if(!controller.signal.aborted){setExchange(value);setExchangeReady(true);}}).catch(()=>{if(!controller.signal.aborted){setExchange(prev=>prev?{...prev,stale:true}:null);setExchangeReady(true);}});
    return()=>controller.abort();
  },[refresh]);
  useEffect(()=>{
    if(rangeError)return;
    const controller=new AbortController();
    setReport(prev=>({...prev,loading:true,error:''}));
    fetchWarehouseReport(from,to,controller.signal).then(data=>{
      if(!controller.signal.aborted)setReport({key,rows:data.rows,updatedAt:data.updatedAt,incomplete:data.incomplete===true,error:'',loading:false,version:refresh});
    }).catch(e=>{
      if(!controller.signal.aborted)setReport({key,rows:[],updatedAt:null,incomplete:false,error:warehouseReportErrorMessage(e),loading:false,version:refresh});
    });
    return()=>controller.abort();
  },[from,to,key,rangeError,refresh]);

  const reportRows = useMemo(() => systemIds===null?[]:report.rows.filter((row) => !isInactiveOrphanWarehouse(row) && warehouseInSystem(system,row.name)), [report.rows,system,systemIds]);
  const warehouseOptions=useMemo(()=>reportRows.map(({warehouseId:id,name})=>({id,name})).sort((a,b)=>a.name.localeCompare(b.name,'vi')),[reportRows]);
  const selectedWarehouse=warehouseOptions.some(w=>w.id===warehouseId)?warehouseId:'all';
  useEffect(()=>{if(warehouseId!==selectedWarehouse && ready)setWarehouseId(selectedWarehouse);},[warehouseId,selectedWarehouse,ready]);
  const visible=useMemo(()=>sortedWarehouses(reportRows.filter(r=>selectedWarehouse==='all'||r.warehouseId===selectedWarehouse),sortBy,descending),[reportRows,selectedWarehouse,sortBy,descending]);
  const totals=useMemo(()=>totalWarehouses(visible),[visible]);
  const insights=useMemo(()=>buildWarehouseInsights(visible),[visible]);
  const reportRange = from === to ? displayDate(from) : `${displayDate(from)} – ${displayDate(to)}`;
  /* V19.55: hiển thị lỗi kết nối bằng popup, không chèn banner dài vào dashboard. */
  const warehouseConnectionErrors = [
    rangeError,
    reportReady&&systemIds===null&&'Không xác định đủ mã kho của hệ thống '+system+'. Vui lòng đối chiếu tên kho Pancake.',
    report.key === key && report.error && `Không tải được báo cáo Cơ sở: ${report.error}`,
    rateMode === 'online' && exchangeReady && (!Number.isFinite(live) || live <= 0) && 'Không tải được tỉ giá trực tuyến. Đang dùng tỉ giá dự phòng 750 VND/THB.',
  ].filter(Boolean);
  function toggleSort(field){if(field===sortBy)setDescending(v=>!v);else{setSortBy(field);setDescending(true);}}
  function exportCsv(){
    const headers=['Cơ sở','Đơn chốt','Đơn hoàn','Tiền hàng THB','Chiết khấu THB','Phí VC thu khách THB','Phí trả hàng VC THB','Doanh số THB','Doanh thu THB','Doanh thu VND'];
    const fields=['name',...columns.map(([id])=>id)];
    const rows=[...visible.map(r=>[...fields.map(k=>r[k]??''),r.revenueThb==null?'':Math.round(r.revenueThb*rate)]),
      ['TỔNG',...columns.map(([id])=>totals[id]??''),totals.revenueThb==null?'':Math.round(totals.revenueThb*rate)]];
    downloadCsv(`bao-cao-kho-${system}-${from}_${to}.csv`,[headers,...rows]);
  }
  return <main className="sd-root wh-root">
    <DashboardHeader active="warehouse"/>
    <DashboardLoadingNotice active={foregroundLoading && !warehouseConnectionErrors.length}/>
    <DashboardErrorDialog errors={warehouseConnectionErrors} busy={report.loading} onRetry={requestManualRefresh} />
    <div className="sd-shell wh-shell">
      <div className="wh-heading">
        <div className="wh-heading-copy"><h1>Doanh thu theo cơ sở</h1><span className="wh-date-meta">{reportRange}</span></div>
        <div className="wh-toolbar">
          <button type="button" className="wh-outline-btn" disabled={!ready} onClick={exportCsv}>↓ Xuất CSV</button>
          <button type="button" className="sd-primary" disabled={report.loading||!!rangeError} onClick={requestManualRefresh}>{report.loading?'Đang tải...':'↻ Làm mới'}</button>
        </div>
      </div>
      <section className="wh-filters sd-local-system-filters" aria-label="Bộ lọc báo cáo cơ sở">
        <DashboardSystemFilter system={system} onChange={(value) => { setWarehouseId('all'); setSystem(value); }} fieldClass="wh-field" ariaLabel="Hệ thống báo cáo cơ sở"/>
        <label className="wh-field"><span>CƠ SỞ</span><select value={selectedWarehouse} onChange={e=>setWarehouseId(e.target.value)}><option value="all">Tất cả cơ sở</option>{warehouseOptions.map(wh=><option value={wh.id} key={wh.id}>{wh.name}</option>)}</select></label>
        <ReportPeriodPicker value={period} onChange={setPeriod} start={start} end={end} onDatesChange={(from, to) => { setStart(from); setEnd(to); }} today={today} options={PERIODS} fieldClass="wh-field"/>
        {/* Lịch một ngày và khoảng ngày đã chuyển sang ReportPeriodPicker. */}
        <label className="wh-field"><span>TỈ GIÁ (VND/THB)</span><select value={rateMode} onChange={e=>setRateMode(e.target.value)}><option value="750">750</option><option value="online">Trực tuyến</option><option value="780">780</option></select></label>
      </section>

      {(report.incomplete||totals.revenueEstimated)&&<div className="wh-warning" role="status">Dữ liệu tài chính chưa đầy đủ. Các ô thiếu hiển thị “—”; doanh thu ước tính cần đối chiếu với Pancake.</div>}
      <section className="wh-kpis" aria-label="Tổng quan cơ sở">
        <div className="wh-kpi"><span>Cơ sở có phát sinh</span><strong><AnimatedNumber value={ready?number(totals.activeCount):'—'}/></strong></div>
        <div className="wh-kpi"><span>Tổng đơn chốt</span><strong><AnimatedNumber value={ready?number(totals.orders):'—'}/></strong></div>
        <div className="wh-kpi wh-kpi-blue"><span>Tổng doanh số</span><strong><AnimatedNumber value={ready?thb(totals.salesThb):'—'}/></strong></div>
        <div className="wh-kpi wh-kpi-green"><span>Doanh thu VND <span className="wh-kpi-rate">({rateMode==='online'?'trực tuyến':rateMode})</span></span><strong><AnimatedNumber value={ready&&totals.revenueThb!==null?vnd(Math.round(totals.revenueThb*rate)):'—'}/></strong></div>
      </section>
      <section className="wh-panel" aria-label="Bảng thống kê cơ sở">
        <div className="wh-panel-heading"><h2>Chi tiết theo cơ sở</h2><span className="wh-updated" role="status">{ready&&report.updatedAt?`Cập nhật ${new Date(report.updatedAt).toLocaleTimeString('vi-VN',{timeZone:'Asia/Bangkok',hour:'2-digit',minute:'2-digit'})}`:report.loading?'Đang đồng bộ…':''}</span></div>
        <div className="wh-table-scroll" role="region" aria-label="Bảng doanh thu theo cơ sở có thể cuộn ngang" tabIndex={0}>
          <table className="wh-table">
            <thead><tr><th scope="col" className="wh-name">Cơ sở</th>{columns.map(([id,label])=><th key={id} scope="col" aria-sort={sortBy===id?(descending?'descending':'ascending'):'none'}><button type="button" onClick={()=>toggleSort(id)}>{label}<span aria-hidden="true">{sortBy===id?(descending?' ↓':' ↑'):' ↕'}</span></button></th>)}<th scope="col" className="wh-vnd-header">Doanh thu VND</th></tr></thead>
            <tbody>
              {ready&&visible.map(r=><tr key={r.warehouseId}><th scope="row" className="wh-name">{r.name}</th>{columns.map(([id,,unit])=><td key={id} className={id==='revenueThb'?'wh-strong':''}>{unit==='count'?number(r[id]):thb(r[id])}{r.revenueEstimated&&id==='revenueThb'&&<sup title="Doanh thu ước tính do thiếu phí trả hàng">*</sup>}</td>)}<td className="wh-vnd">{vnd(r.revenueThb===null?null:Math.round(r.revenueThb*rate))}</td></tr>)}
              {ready&&!visible.length&&<tr><td colSpan={10} className="wh-empty">Chưa có dữ liệu cơ sở trong khoảng ngày đã chọn.{period==='today'&&<> <button type="button" className="wh-outline-btn" onClick={()=>setPeriod('thisMonth')}>Thử xem Tháng này</button></>}</td></tr>}
              {!ready&&<tr><td colSpan={10} className="wh-empty">{report.error?'Không kết nối được dữ liệu.':'Đang đồng bộ số liệu...'}</td></tr>}
            </tbody>
            <tfoot><tr><th scope="row" className="wh-name">TỔNG CỘNG</th>{columns.map(([id,,unit])=><td key={id}>{ready?(unit==='count'?number(totals[id]):thb(totals[id])):'—'}</td>)}<td>{ready&&totals.revenueThb!==null?vnd(Math.round(totals.revenueThb*rate)):'—'}</td></tr></tfoot>
          </table>
        </div>
      </section>
      {ready && <section className="wh-analytics" aria-label="Phân tích doanh thu theo cơ sở">
        <div className="wh-analytics-topline">
          <h2>Phân tích doanh thu</h2>
          {insights.activeCount > 0 && <span className="wh-analysis-count">{insights.activeCount} cơ sở phát sinh</span>}
        </div>
        {insights.activeCount === 0 ? <div className="wh-analytics-empty">Chưa có cơ sở phát sinh doanh thu trong khoảng thời gian này.</div> :
          <div className="wh-analysis-columns">
            <div className="wh-analysis-ranking">
              <div className="wh-analysis-section-head"><h3>Xếp hạng cơ sở</h3><span>THB</span></div>
              {insights.invalidCount > 0 && <p className="wh-chart-notice">Có {insights.invalidCount} cơ sở thiếu hoặc có doanh thu âm; biểu đồ chỉ hiển thị giá trị hợp lệ.</p>}
              <div className="wh-bar-list">
                {insights.bars.map((row,index)=><div className={`wh-bar-row${index < 3 ? ' wh-bar-top' : ''}`} key={row.warehouseId}>
                  <span className="wh-bar-rank">{String(index + 1).padStart(2, '0')}</span>
                  <span className="wh-bar-name" title={row.name}>{row.name}</span>
                  <div className="wh-bar-track" role="img" aria-label={`${row.name}: ${thb(row.revenueThb)}`}>
                    <div className="wh-bar-fill" style={{width:`${row.relativePercent}%`}} />
                  </div>
                  <strong className="wh-bar-value">{thb(row.revenueThb)}</strong>
                </div>)}
                {insights.bars.length === 0 && <div className="wh-chart-notice">Chưa có số doanh thu hợp lệ để lập biểu đồ.</div>}
              </div>
              {insights.hiddenBars > 0 && <p className="wh-chart-bottom-note">Còn {insights.hiddenBars} cơ sở khác trong bảng phía trên.</p>}
            </div>
            <div className="wh-analysis-share">
              <div className="wh-analysis-section-head"><h3>Tỷ trọng doanh thu</h3><span>%</span></div>
              {insights.canShowShare ? <div className="wh-share-body">
                <div className="wh-donut-wrap">
                  <div className="wh-donut" role="img" aria-label="Biểu đồ tỷ trọng doanh thu giữa các cơ sở" style={{background:insights.gradient}}>
                    <div className="wh-donut-hole"><span>TỔNG DOANH THU</span><strong>{thb(insights.totalThb)}</strong></div>
                  </div>
                </div>
                <div className="wh-donut-legend">
                  {insights.pie.map((row,index)=><div className="wh-legend-row" key={index}>
                    <span className="wh-legend-dot" style={{background:row.color}} aria-hidden="true" />
                    <span className="wh-legend-name" title={row.name}>{row.name}</span>
                    <strong>{row.sharePercent.toLocaleString('vi-VN',{maximumFractionDigits:1})}%</strong>
                  </div>)}
                </div>
              </div> : <div className="wh-donut-unavailable">
                <strong>Chưa thể tính tỷ trọng chính xác</strong>
                <span>{insights.invalidCount ? `Có ${insights.invalidCount} cơ sở chưa có doanh thu hợp lệ.` : 'Tổng doanh thu của các cơ sở đang bằng 0.'}</span>
              </div>}
            </div>
          </div>}
      </section>}
    </div>
  </main>;
}
