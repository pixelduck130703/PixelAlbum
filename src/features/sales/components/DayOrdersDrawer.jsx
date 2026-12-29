import {useEffect,useMemo,useRef,useState} from 'react';
import {orderInScope} from '../../dashboard-shared/systemScope.js';
import {fetchDayOrders} from '../dayOrdersService';
import {dayOrderOverview,dayOrderStatusTone} from '../models/dayOrderPresentation.js';
import HourlyOrderChart from './HourlyOrderChart.jsx';
import {orderHour} from '../models/hourlyOrderModel.js';
import './DayOrdersDrawer.css';

const money=new Intl.NumberFormat('vi-VN',{maximumFractionDigits:2});
const labels={marketing:'Marketing',sale:'Sale'};
const noValue='—';
function displayTime(raw, ms) {
  const timestamp=Number(ms);
  if (!Number.isFinite(timestamp) || ms == null) return noValue;
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone:'Asia/Bangkok',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false,
  }).format(timestamp);
}
function displayDateTime(raw,ms) {
  if(ms==null || !Number.isFinite(Number(ms)))return noValue;
  return new Intl.DateTimeFormat('vi-VN',{
    timeZone:'Asia/Bangkok',day:'2-digit',month:'2-digit',year:'numeric',
    hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false,
  }).format(Number(ms));
}
function compareTime(a,b,ascending=false) {
  const aMs=a.createdAtMs==null?NaN:Number(a.createdAtMs);
  const bMs=b.createdAtMs==null?NaN:Number(b.createdAtMs);
  const aValid=Number.isFinite(aMs), bValid=Number.isFinite(bMs);
  if(!aValid && !bValid)return String(a.id).localeCompare(String(b.id));
  if(!aValid)return 1;
  if(!bValid)return -1;
  return (ascending?aMs-bMs:bMs-aMs)||String(a.id).localeCompare(String(b.id));
}
function toCsvValue(value){return `"${String(value??'').replace(/"/g,'""')}"`;}
function downloadCsv(date,items){
  const headers=['Mã đơn','Thời gian tạo','Giá trị đơn THB','Trạng thái','Số SP','Cơ sở','Nguồn'];
  const values=items.map(o=>[o.displayId,displayDateTime(o.createdAt,o.createdAtMs),o.amountThb,o.statusName,o.quantity,o.warehouseName,o.source]);
  const body=[headers,...values].map(row=>row.map(toCsvValue).join(',')).join('\r\n');
  const url=URL.createObjectURL(new Blob(['\uFEFF',body],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download=`chi-tiet-don-${date}.csv`;a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function errorMessage(error){
  if(error?.response?.status===401||error?.response?.status===403) return 'Backend chưa bật quyền xem báo cáo công khai (SALES_PUBLIC_READ=true) hoặc phiên truy cập chưa hợp lệ.';
  if(error?.response?.status===404) return 'Backend chưa được cài API chi tiết ngày V19.13. Cần deploy backend.';
  return error?.response?.data?.message || (error?.code==='ERR_NETWORK' ? 'Không thể kết nối backend.' : (error?.message||'Không tải được đơn hàng.'));
}
export default function DayOrdersDrawer({date,onClose,employeeId,employeeName,team='marketing',today,warehouseOptions=[],systemIds,daySummary}) {
  const [state,setState]=useState({key:'',data:null,error:'',loading:false});
  const [retry,setRetry]=useState(0);
  const [search,setSearch]=useState('');
  const [status,setStatus]=useState('all');
  const [sort,setSort]=useState('time_desc');
  const [visibleCount,setVisibleCount]=useState(50);
  const [showHourly,setShowHourly]=useState(false);
  const [selectedHour,setSelectedHour]=useState(null);
  const panelRef=useRef(null);
  const closeRef=useRef(null);
  const returnRef=useRef(null);
  const isFuture=Boolean(date && today && date>today);
  const requestKey=JSON.stringify([date,employeeId,team,retry]);
  const current=state.key===requestKey;
  const data=current&&!state.loading&&!state.error&&!isFuture?state.data:null;
  const loading=Boolean(date&&employeeId&&!isFuture&&(!current||state.loading));
  const error=current&&!isFuture?state.error:'';
  useEffect(()=>{
    if(!date)return undefined;
    returnRef.current=document.activeElement;
    const oldOverflow=document.body.style.overflow;
    document.body.style.overflow='hidden';
    closeRef.current?.focus();
    const handleKey=(event)=>{
      if(event.key==='Escape') {event.preventDefault();onClose();return;}
      if(event.key!=='Tab'||!panelRef.current)return;
      const focusable=Array.from(panelRef.current.querySelectorAll('button:not([disabled]),input:not([disabled]),select:not([disabled]),a[href],summary')).filter(x=>x.getClientRects().length);
      if(!focusable.length)return;
      if(event.shiftKey&&document.activeElement===focusable[0]){event.preventDefault();focusable[focusable.length-1].focus();}
      else if(!event.shiftKey&&document.activeElement===focusable[focusable.length-1]){event.preventDefault();focusable[0].focus();}
    };
    document.addEventListener('keydown',handleKey);
    return ()=>{
      document.body.style.overflow=oldOverflow;
      document.removeEventListener('keydown',handleKey);
      returnRef.current?.focus?.();
    };
  },[date,onClose]);
  useEffect(()=>{
    if(!date)return;
    setSearch('');setStatus('all');setSort('time_desc');setVisibleCount(50);setShowHourly(false);setSelectedHour(null);
  },[date,employeeId,team]);
  useEffect(()=>{
    if(!date || !employeeId || isFuture)return undefined;
    const controller=new AbortController();
    setState({key:requestKey,data:null,error:'',loading:true});
    fetchDayOrders({date,employeeId,team,signal:controller.signal}).then(data=>{
      if(!controller.signal.aborted)setState({key:requestKey,data,error:'',loading:false});
    }).catch(error=>{
      if(!controller.signal.aborted)setState({key:requestKey,data:null,error:errorMessage(error),loading:false});
    });
    return()=>controller.abort();
  },[date,employeeId,team,isFuture,retry,requestKey]);
  const warehouseNames=useMemo(()=>new Map(warehouseOptions.map(w=>[w.id,w.name])),[warehouseOptions]);
  const allOrders=useMemo(()=>{
    if(!data)return [];
    return (data.orders||[]).filter(o=>orderInScope(o,systemIds)).map(o=>({...o,warehouseName:warehouseNames.get(o.warehouseId)||o.warehouseId||'—'}));
  },[data,warehouseNames,systemIds]);
  const statuses=useMemo(()=>[...new Set(allOrders.map(o=>o.statusName))].filter(Boolean),[allOrders]);
  const filteredByTools=useMemo(()=>{
    const q=search.toLocaleLowerCase('vi').trim();
    return allOrders.filter(o=>(!q||o.displayId.toLocaleLowerCase('vi').includes(q))&&(status==='all'||status===o.statusName)).sort((a,b)=>{
      if(sort==='amount_desc')return (b.amountThb??-1)-(a.amountThb??-1);
      if(sort==='amount_asc')return (a.amountThb??Infinity)-(b.amountThb??Infinity);
      return compareTime(a,b,sort==='time_asc');
    });
  },[allOrders,search,status,sort]);
  const filtered=useMemo(()=>selectedHour===null?filteredByTools:filteredByTools.filter(o=>orderHour(o)===selectedHour),[filteredByTools,selectedHour]);
  const selectHour=hour=>{setSelectedHour(hour);setVisibleCount(50);};
  const overview=dayOrderOverview(daySummary,data,allOrders,systemIds);
  const fmtCount=value=>value==null?noValue:money.format(value);
  const fmtAmount=value=>value==null?noValue:`฿${money.format(value)}`;
  if(!date)return null;
  return <div className="sd-day-drawer-backdrop" onMouseDown={event=>{if(event.target===event.currentTarget)onClose();}}>
    <aside className="sd-day-drawer sd-day-detail-v1985" ref={panelRef} role="dialog" aria-modal="true" aria-labelledby="sd-day-orders-title">
      <div className="sd-day-drawer-header">
        <div><small className="sd-day-drawer-eyebrow">CHI TIẾT ĐƠN HÀNG · {labels[team]||team}</small>
          <h2 id="sd-day-orders-title">Ngày {date.split('-').reverse().join('/')}</h2>
          <p>{employeeName||'Nhân viên đang chọn'} <span className="sd-day-detail-timezone">· Giờ Bangkok</span></p>
        </div>
        <button type="button" className="sd-day-drawer-close" ref={closeRef} onClick={onClose} aria-label="Đóng chi tiết đơn hàng">✕</button>
      </div>
      <div className="sd-day-drawer-body">
        <section className="sd-day-detail-summary" aria-label="Tổng quan đơn hàng trong ngày">
          <div className="sd-day-detail-metric">
            <span>Doanh số báo cáo{overview.adjustment && <small className="sd-day-detail-adjustment">{overview.adjustment}</small>}</span>
            <strong>{fmtAmount(overview.reportAmount)}</strong>
          </div>
          <div className={`sd-day-detail-metric${overview.countMismatch?' sd-day-detail-mismatch':''}`}>
            <span>Đơn chi tiết / báo cáo</span>
            <strong>{fmtCount(overview.detailCount)} <i>/</i> {fmtCount(overview.reportCount)}</strong>
          </div>
          <div className="sd-day-detail-metric">
            <span>Giá trị đơn chi tiết</span>
            <strong className={overview.amountMissing?'sd-day-detail-missing':''}>{overview.amountMissing?'Chưa đủ dữ liệu':fmtAmount(overview.detailAmount)}</strong>
          </div>
        </section>
        {isFuture ? <div className="sd-day-drawer-empty">
          <strong>Ngày chưa tới</strong><p>Chỉ có doanh số dự kiến nếu anh đã chỉnh tạm; Pancake chưa phát sinh đơn hàng thực tế.</p>
        </div> : <>
          {loading && <p className="sd-day-detail-loading" role="status"><span aria-hidden="true"/>Đang lấy đơn hàng từ Pancake…</p>}
          {error && <div className="sd-day-drawer-error" role="alert"><p>{error}</p><button type="button" onClick={()=>setRetry(n=>n+1)}>Thử lại</button></div>}
          {data && <>
            {(overview.countMismatch||overview.apiMismatch||data.truncated||overview.amountMissing||data.unknownDate>0) && <div className="sd-day-detail-warning" role="status">
              {overview.countMismatch && <div><strong>Chênh {fmtCount(Math.abs(overview.detailCount-overview.reportCount))} đơn.</strong> Số đơn chi tiết và báo cáo không khớp.</div>}
              {overview.apiMismatch && <div>API báo cáo: {fmtCount(data.expectedCount)} đơn · Bảng ngày: {fmtCount(daySummary.orders)} đơn.</div>}
              {data.truncated && <div>Danh sách có thể chưa đầy đủ (đã kiểm tra {fmtCount(data.scanned)} đơn).</div>}
              {overview.amountMissing && <div>Một số đơn thiếu giá trị THB; chưa thể cộng tổng chi tiết.</div>}
              {data.unknownDate>0 && <div>Đã loại {fmtCount(data.unknownDate)} đơn thiếu giờ tạo hợp lệ.</div>}
            </div>}
            <details className="sd-day-detail-reconciliation">
              <summary>Cách đối soát dữ liệu</summary>
              <div>
                <p>Doanh số và số đơn báo cáo lấy từ bảng ngày. Chi tiết là đơn được tạo đúng ngày, đang gắn với nhân viên trên Pancake. Giá trị đơn chi tiết không phải doanh số báo cáo.</p>
                <p>Trạng thái, thời điểm ghi nhận hoặc thay đổi người phụ trách có thể làm hai số liệu khác nhau. Không tự thêm hoặc xóa đơn để làm khớp số.</p>
                {systemIds!==undefined && <p>Chỉ hiển thị đơn thuộc các kho trong hệ thống đã chọn.</p>}
                {data.outsideDate>0 && <p>Đã loại {fmtCount(data.outsideDate)} đơn có ngày tạo khác ngày được chọn.</p>}
                {systemIds===undefined && !allOrders.length && data.scanned>0 && <p>Đã kiểm tra {fmtCount(data.scanned)} đơn: {fmtCount(data.unmatchedEmployee||0)} đơn thuộc người khác, {fmtCount(data.unassigned||0)} đơn chưa có người phụ trách, {fmtCount(data.outsideDate||0)} đơn ngoài ngày. Nếu còn thiếu, kiểm tra quyền xem đơn và thông tin nhân viên từ Pancake.</p>}
              </div>
            </details>
            <div className="sd-day-detail-list-heading"><h3>Danh sách đơn hàng</h3><div className="sd-day-list-actions">
              <span>{fmtCount(filtered.length)}{filtered.length!==allOrders.length?` / ${fmtCount(allOrders.length)}`:''} đơn</span>
              <button type="button" className="sd-hourly-toggle" aria-expanded={showHourly} aria-controls={showHourly?'sd-hourly-orders-chart':undefined}
                onClick={()=>{setShowHourly(!showHourly);if(showHourly)selectHour(null);}}>▥ {showHourly?'Ẩn biểu đồ':'Biểu đồ theo giờ'}</button>
            </div></div>
            <div className="sd-day-drawer-tools">
              <input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Tìm mã đơn…" aria-label="Tìm mã đơn" />
              <select aria-label="Lọc trạng thái đơn" value={status} onChange={e=>setStatus(e.target.value)}><option value="all">Tất cả trạng thái</option>{statuses.map(s=><option key={s} value={s}>{s}</option>)}</select>
              <select aria-label="Sắp xếp đơn hàng" value={sort} onChange={e=>setSort(e.target.value)}><option value="time_desc">Mới nhất trước</option><option value="time_asc">Cũ nhất trước</option><option value="amount_desc">Giá trị giảm dần</option><option value="amount_asc">Giá trị tăng dần</option></select>
              <button type="button" onClick={()=>downloadCsv(date,filtered)} disabled={!filtered.length}>Xuất CSV</button>
            </div>
            {showHourly && <HourlyOrderChart orders={filteredByTools} selectedHour={selectedHour} onSelect={selectHour} truncated={data.truncated}/>}
            <div className="sd-day-drawer-table-scroll">
              <table className="sd-day-drawer-table" aria-label="Danh sách đơn hàng trong ngày">
                <colgroup>{[14,14,15,16,9,14,18].map((width,i)=><col key={i} style={{width:width+'%'}}/>)}</colgroup>
                <thead><tr><th scope="col">Mã đơn</th><th scope="col">Giờ tạo</th><th scope="col">Giá trị THB</th><th scope="col">Trạng thái</th><th scope="col">SP</th><th scope="col">Cơ sở</th><th scope="col">Nguồn</th></tr></thead>
                <tbody>{filtered.slice(0,visibleCount).map((o,index)=><tr key={`${o.id}:${index}`}>
                  <td data-label="Mã đơn"><strong>{o.displayId||o.id}</strong></td>
                  <td data-label="Giờ tạo">{displayTime(o.createdAt,o.createdAtMs)}</td>
                  <td data-label="Giá trị THB" className="sd-day-drawer-money">{o.amountThb==null?'—':`฿${money.format(o.amountThb)}`}</td>
                  <td data-label="Trạng thái"><span className={`sd-day-detail-status is-${dayOrderStatusTone(o.status)}`}>{o.statusName||'—'}</span></td><td data-label="SP">{o.quantity??'—'}</td><td data-label="Cơ sở">{o.warehouseName}</td><td data-label="Nguồn">{o.source||'—'}</td>
                </tr>)}</tbody>
              </table>
            </div>
            {!filtered.length&&<p className="sd-day-drawer-empty">{allOrders.length?'Không có đơn phù hợp với bộ lọc.':'Không tìm thấy đơn đúng ngày và nhân viên.'}</p>}
            {filtered.length>visibleCount&&<button type="button" className="sd-day-drawer-more" onClick={()=>setVisibleCount(n=>n+50)}>Xem thêm 50 đơn ({filtered.length-visibleCount} còn lại)</button>}
            <p className="sd-day-drawer-caption">Hiển thị {fmtCount(Math.min(filtered.length,visibleCount))}/{fmtCount(filtered.length)} đơn. Không hiển thị thông tin khách hàng.</p>
          </>}
        </>}
      </div>
    </aside>
  </div>;
}
