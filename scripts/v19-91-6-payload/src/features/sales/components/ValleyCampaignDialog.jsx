import {useEffect,useMemo,useRef,useState} from 'react';
import api from '../../../services/api';
import {valleyConnectionHeaders} from '../models/valleyAdConnectionModel';
import {CAMPAIGN_COLUMNS,campaignSearchText,validateCampaignReport,campaignMetrics,filterCampaigns,campaignTotals,sortCampaigns,campaignResultLabel} from '../models/valleyCampaignModel';
import './ValleyCampaignDialog.css';
import ValleyCampaignDatePicker from './ValleyCampaignDatePicker';
import {initialCampaignRange,rangeValid} from '../models/valleyCampaignDates';
const nf=new Intl.NumberFormat('vi-VN',{maximumFractionDigits:2});
const money=n=>Number.isFinite(n)?Math.round(n).toLocaleString('vi-VN')+' đ':'—';
const number=n=>Number.isFinite(n)?nf.format(n):'—';
const percent=n=>Number.isFinite(n)?nf.format(n*100)+'%':'—';
const resultLabel=campaignResultLabel;
const PAGE_SIZE=50;
function AccountPicker({accounts,selected,setSelected}){
  const ref=useRef(null),[search,setSearch]=useState('');
  const matches=accounts.filter(a=>campaignSearchText(a.name+' '+a.id+' act_'+a.id).includes(campaignSearchText(search)));
  const isSelected=id=>selected===null||selected.includes(id);
  function toggle(id){const ids=selected===null?accounts.map(a=>a.id):selected;setSelected(ids.includes(id)?ids.filter(v=>v!==id):[...ids,id]);}
  return <details className="vcd-account" ref={ref}>
    <summary title="Lọc theo ID hoặc tên tài khoản">{selected===null?'Tất cả tài khoản':selected.length+' tài khoản đã chọn'}</summary>
    <div className="vcd-account-panel">
      <input aria-label="Tìm tài khoản bằng tên hoặc ID" placeholder="Tìm tên hoặc ID…" value={search} onChange={e=>setSearch(e.target.value)}/>
      <div className="vcd-account-actions"><button type="button" onClick={()=>setSelected(null)}>Chọn tất cả</button><button type="button" onClick={()=>setSelected([])}>Bỏ chọn tất cả</button></div>
      <div className="vcd-account-list">{matches.map(a=><label key={a.id}><input type="checkbox" checked={isSelected(a.id)} onChange={()=>toggle(a.id)}/><span>{a.name}<small>{a.id}</small></span></label>)}{!matches.length&&<p>Không tìm thấy tài khoản</p>}</div>
      <button className="vcd-primary" type="button" onClick={()=>{if(ref.current)ref.current.open=false;}}>Áp dụng</button>
    </div>
  </details>;
}
function resultDisplay(r){
  if(!r.results?.length)return <div className="vcd-result-value"><strong>—</strong></div>;
  return r.results.map((v,i)=><div className="vcd-result-value" key={v.indicator+i}><strong>{v.value===0?'—':number(v.value)}</strong><small title={resultLabel(v.indicator)}>{resultLabel(v.indicator)}</small></div>);
}
function Cell({row:r,col,account}){
  if(col==='name')return <span className="vcd-camp-name" title={r.name+'\n'+(account?.name||'')+' · '+r.accountId}>{r.name}</span>;
  if(col==='status')return <span className={'vcd-status '+r.distribution.key}>{r.distribution.label}</span>;
  if(col==='result')return resultDisplay(r);
  if(col==='budget')return <>{money(r.budgetVnd)}{r.budget&&<small>{r.budget.type==='daily'?'Hàng ngày':'Trọn đời'}</small>}</>;
  if(col==='cpds')return <span title="Chưa có đối soát doanh số theo ID chiến dịch">—</span>;
  if(col==='ctr')return percent(r.ctr);
  return ['cost','priceData','cpc','cpm'].includes(col)?money(r[col]):number(r[col]);
}
function totalCell(t,k){
  if(k==='name')return 'TỔNG LỌC';
  if(k==='status'||k==='budget'||k==='cpds')return '—';
  if(k==='result')return t.result===null?'—':<>{number(t.result)}<small>{resultLabel(t.resultIndicator)}</small></>;
  if(k==='ctr')return percent(t.ctr);
  return ['cost','priceData','cpc','cpm'].includes(k)?money(t[k]):number(t[k]);
}
async function exportExcel(rows,totals,start,end,accountMap){
  const mod=await import('exceljs');
  const ExcelJS=mod.default||mod;
  const workbook=new ExcelJS.Workbook(),sheet=workbook.addWorksheet('Campaign');
  sheet.columns=CAMPAIGN_COLUMNS.map(([key,header])=>({header,key,width:key==='name'?54:key==='status'||key==='result'?24:16}));
  const makeRow=r=>({name:r.name,status:r.distribution.label,result:r.results.map(v=>number(v.value)+' '+resultLabel(v.indicator)).join('; ')||null,budget:r.budgetVnd,cost:r.cost,data:r.data,priceData:r.priceData,cpds:null,purchases:r.purchases,cpc:r.cpc,ctr:r.ctr,cpm:r.cpm});
  for(const r of rows){const line=sheet.addRow(makeRow(r));line.getCell('name').note='Tài khoản: '+(accountMap.get(r.accountId)?.name||'')+' · '+r.accountId;if(r.budget)line.getCell('budget').note=r.budget.type==='daily'?'Ngân sách hiện tại hàng ngày':'Ngân sách hiện tại trọn đời';}
  const total=sheet.addRow({name:'TỔNG LỌC',result:totals.result===null?null:number(totals.result)+' '+resultLabel(totals.resultIndicator),cost:totals.cost,data:totals.data,priceData:totals.priceData,purchases:totals.purchases,cpc:totals.cpc,ctr:totals.ctr,cpm:totals.cpm});
  for(const k of ['budget','cost','priceData','cpc','cpm'])sheet.getColumn(k).numFmt='#,##0" đ"';
  sheet.getColumn('ctr').numFmt='0.00%';sheet.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}};sheet.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF244F80'}};total.font={bold:true};sheet.views=[{state:'frozen',ySplit:1}];
  const buffer=await workbook.xlsx.writeBuffer(),url=URL.createObjectURL(new Blob([buffer],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
  const link=document.createElement('a');link.href=url;link.download='MKT-VALLEY-Campaign-'+start+'_'+end+'.xlsx';document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
export default function ValleyCampaignTable({employeeId,employeeName,month,today,rate,connection}){
  const ref=useRef(null),[range,setRange]=useState(()=>initialCampaignRange(month,today)),[tick,setTick]=useState(0),[active,setActive]=useState(false);
  const [state,setState]=useState({key:'',status:'idle',report:null,error:''});
  const [accountIds,setAccountIds]=useState(null),[keywords,setKeywords]=useState([]),[query,setQuery]=useState(''),[kind,setKind]=useState('all'),[status,setStatus]=useState('all');
  const [sort,setSort]=useState({key:'cost',direction:'desc'}),[page,setPage]=useState(0),[exporting,setExporting]=useState(false),[exportError,setExportError]=useState('');
  const canLoad=Boolean(employeeId&&connection&&Number.isFinite(rate)&&rate>0&&rangeValid(range,today));
  const requestKey=JSON.stringify([employeeId,month,range.start,range.end,tick]);
  useEffect(()=>{
    const node=ref.current;
    if(!node||active)return;
    if(typeof IntersectionObserver==='undefined'){setActive(true);return;}
    const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){setActive(true);observer.disconnect();}},{rootMargin:'450px 0px'});
    observer.observe(node);return()=>observer.disconnect();
  },[active]);
  useEffect(()=>{
    if(!active||!canLoad)return;
    const controller=new AbortController();
    setState({key:requestKey,status:'loading',report:null,error:''});
    // A quick series of date changes does not launch intermediate API queries.
    const timer=setTimeout(()=>{
      api.get('/sales/valley-ad-report',{params:{detail:'1',employeeId,month,start:range.start,end:range.end},headers:valleyConnectionHeaders(connection.token,connection.selection),signal:controller.signal,timeout:110000})
        .then(({data})=>{if(!controller.signal.aborted)setState({key:requestKey,status:'ready',report:validateCampaignReport(data,employeeId,month,range.start,range.end),error:''});})
        .catch(e=>{if(!controller.signal.aborted)setState({key:requestKey,status:'error',report:null,error:e?.response?.data?.message||e?.message||'Không tải được Campaign.'});});
    },300);
    return()=>{clearTimeout(timer);controller.abort();};
  },[active,canLoad,requestKey,employeeId,month,range.start,range.end,connection]);
  const current=state.key===requestKey?state:null;
  const viewStatus=!canLoad?'unconfigured':!active?'waiting':current?.status||'loading';
  const report=canLoad&&current?.status==='ready'?current.report:null, accounts=report?.accounts,accountMap=useMemo(()=>new Map((accounts||[]).map(a=>[a.id,a])),[accounts]);
  const metrics=useMemo(()=>report?campaignMetrics(report.rows,rate,report.feePercent):[],[report,rate]);
  const filtered=useMemo(()=>filterCampaigns(metrics,{accountIds,keywords,kind,status}),[metrics,accountIds,keywords,kind,status]);
  const sorted=useMemo(()=>sortCampaigns(filtered,sort.key,sort.direction),[filtered,sort]);
  const totals=useMemo(()=>campaignTotals(filtered),[filtered]);
  const pages=Math.max(1,Math.ceil(sorted.length/PAGE_SIZE)),currentPage=Math.min(page,pages-1);
  function applyRange(next){if(!rangeValid(next,today))return;setPage(0);setActive(true);setRange(next);}
  function addKeyword(){const term=query.trim().slice(0,120);if(term&&keywords.length<20&&!keywords.some(k=>campaignSearchText(k)===campaignSearchText(term))){setKeywords(v=>[...v,term]);setPage(0);}setQuery('');}
  function sortBy(key){setSort(s=>({key,direction:s.key===key&&s.direction==='desc'?'asc':'desc'}));setPage(0);}
  async function download(){setExporting(true);setExportError('');try{await exportExcel(sorted,totals,range.start,range.end,accountMap);}catch{setExportError('Không xuất được Excel. Vui lòng thử lại.');}finally{setExporting(false);}}
  return <section ref={ref} className="sd-panel vcd-section" aria-labelledby="vcd-title">
    <header className="vcd-head"><div><h2 id="vcd-title">Chi tiết chiến dịch</h2>{employeeName&&<p>{employeeName}</p>}</div>
      <div className="vcd-tools">
        <ValleyCampaignDatePicker range={range} today={today} month={month} onChange={applyRange} disabled={!employeeId||!connection}/>
        <button type="button" onClick={()=>{setActive(true);setTick(t=>t+1);}} disabled={!canLoad||viewStatus==='loading'}>Đồng bộ</button>
        <button className="vcd-primary" type="button" disabled={!report||exporting||!sorted.length} onClick={download}>{exporting?'Đang xuất…':'Xuất Excel'}</button>
      </div>
    </header>
    {viewStatus==='unconfigured'?<div className="vcd-message" role="status">{!employeeId?'Chọn nhân viên để xem chiến dịch.':!connection?'Thiết lập Facebook Ads để xem chiến dịch.':'Đang chờ dữ liệu tỷ giá.'}</div>:viewStatus==='waiting'||viewStatus==='loading'?<div className="vcd-message" role="status"><span className="vcd-spinner"/>Đang tải dữ liệu chiến dịch từ Facebook…</div>:viewStatus==='error'?<div className="vcd-message" role="alert">{current.error}<button type="button" onClick={()=>setTick(t=>t+1)}>Thử lại</button></div>:<>
      <div className="vcd-filters">
        <AccountPicker accounts={accounts} selected={accountIds} setSelected={v=>{setAccountIds(v);setPage(0);}}/>
        <div className="vcd-keywords">{keywords.map(k=><span className="vcd-chip" key={k}>Tên chiến dịch chứa <b>{k}</b><button type="button" aria-label={'Xóa từ khóa '+k} onClick={()=>{setKeywords(v=>v.filter(s=>s!==k));setPage(0);}}>×</button></span>)}
          <input aria-label="Tên chiến dịch" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Nhập tên Camp, nhấn Enter" onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();addKeyword();}}}/>
          <button type="button" disabled={!query.trim()||keywords.length>=20} onClick={addKeyword}>Thêm</button>
        </div>
        <select aria-label="Loại Camp" value={kind} onChange={e=>{setKind(e.target.value);setPage(0);}}><option value="all">Tất cả Camp</option><option value="scale">Camp Nhân</option><option value="test">Camp Test</option></select>
        <select aria-label="Phân phối" value={status} onChange={e=>{setStatus(e.target.value);setPage(0);}}><option value="all">Mọi trạng thái</option><option value="active">Đang hoạt động</option><option value="off">Đã tắt</option><option value="other">Khác / chưa rõ</option></select>
        <button type="button" onClick={()=>{setAccountIds(null);setKeywords([]);setQuery('');setKind('all');setStatus('all');setPage(0);}}>Xóa bộ lọc</button>
      </div>
      <div className="vcd-info"><span><strong>{number(filtered.length)}/{number(metrics.length)} Camp</strong> · Phí {number(report.feePercent)}% · Cập nhật {new Date(report.updatedAt).toLocaleString('vi-VN',{timeZone:'Asia/Bangkok'})}</span><span>CP/DS - H chưa có doanh số theo Camp. Ngân sách và phân phối là trạng thái hiện tại.</span>{report.metadataIncomplete&&<span>Chưa lấy được đầy đủ ngân sách/trạng thái; vẫn giữ số liệu chi phí.</span>}{exportError&&<span role="alert">{exportError}</span>}</div>
      <div className="vcd-table-scroll" tabIndex={0} aria-label="Bảng chi tiết chiến dịch">
        <table className="vcd-table"><thead><tr>{CAMPAIGN_COLUMNS.map(([key,label])=><th key={key} aria-sort={sort.key===key?(sort.direction==='asc'?'ascending':'descending'):'none'}><button type="button" onClick={()=>sortBy(key)}>{label}<span>{sort.key===key?(sort.direction==='asc'?'↑':'↓'):'↕'}</span></button></th>)}</tr></thead>
        <tbody>{sorted.slice(currentPage*PAGE_SIZE,(currentPage+1)*PAGE_SIZE).map(r=><tr key={r.accountId+':'+r.id}>{CAMPAIGN_COLUMNS.map(([key])=><td key={key} className={'vcd-cell-'+key}><Cell row={r} col={key} account={accountMap.get(r.accountId)}/></td>)}</tr>)}
        {!sorted.length&&<tr><td colSpan={CAMPAIGN_COLUMNS.length} className="vcd-empty">Không có chiến dịch phù hợp.</td></tr>}</tbody>
        <tfoot><tr>{CAMPAIGN_COLUMNS.map(([key])=><td key={key}>{totalCell(totals,key)}</td>)}</tr></tfoot></table>
      </div>
      <footer className="vcd-footer"><span>{sorted.length?currentPage*PAGE_SIZE+1:0}–{Math.min((currentPage+1)*PAGE_SIZE,sorted.length)} / {sorted.length} Camp</span><div><button type="button" disabled={currentPage===0} onClick={()=>setPage(currentPage-1)}>‹ Trước</button><span>{currentPage+1}/{pages}</span><button type="button" disabled={currentPage>=pages-1} onClick={()=>setPage(currentPage+1)}>Sau ›</button></div></footer>
    </>}
  </section>;
}
