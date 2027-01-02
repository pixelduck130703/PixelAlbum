import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import api from '../../../services/api';
import {startVisibleRefresh} from '../../dashboard-shared/visibleRefresh';
import {rememberValleySettingsBackup,valleySettingsBackupHeaders} from '../models/valleySettingsBackup';
import {valleyConnectionHeaders} from '../models/valleyAdConnectionModel';
import {CAMPAIGN_COLUMNS,campaignSearchText,validateCampaignReport,campaignMetrics,filterCampaigns,campaignTotals,campaignPage,sortCampaigns,campaignExcelRow,campaignExcelTotal,campaignCoverageLabel,campaignStatusTotals} from '../models/valleyCampaignModel';
import {valleyRatioTone} from '../models/valleyAdCostModel';
import './ValleyAdCost.css';
import './ValleyCampaignDialog.css';
import {useCampaignMobile,MobileCampaignFilterSheet,MobileCampaignList,MobileCampaignTotal} from './ValleyCampaignMobile';
import './ValleyCampaignMobile.css';
import {startCampaignLandscape} from '../models/valleyCampaignLandscape';
import ValleyCampaignEditDialog, {BulkConfirm} from './ValleyCampaignEditDialog';
import {editableStatus,nativeBudget,confirmedMetadata,campaignCommand} from '../models/valleyCampaignControlModel';
import ValleyCampaignDatePicker from './ValleyCampaignDatePicker';
import {campaignSelectionKey,canControlCampaign,selectableCampaignKeys,selectCampaignRange,bulkStatusPlan,executeCampaignStatusBatch} from '../models/valleyCampaignBulkModel';
import {defaultCampaignRange,rangeValid} from '../models/valleyCampaignDates';
const nf=new Intl.NumberFormat('vi-VN',{maximumFractionDigits:2});
const money=n=>Number.isFinite(n)?Math.round(n).toLocaleString('vi-VN')+' đ':'—';
const number=n=>Number.isFinite(n)?nf.format(n):'—';
const percent=n=>Number.isFinite(n)?nf.format(n*100)+'%':'—';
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
function revenueDiagnostic(report){
  if(!Array.isArray(report?.diagnostics)||(!report.unmatchedOrders&&!report.unmatchedRevenueThb))return '';
  const groups={'Ads.ad_campaign_id':'Camp','Ads.ad_campaign_id+Order.ad_id':'Camp+Order Ad','Order.ad_id':'Order Ad','Ads.ad_id':'Ads Ad'};
  const valid=/^(OK|NO_ID|INVALID_REPORT|SCOPE|METRICS|MISSING_DIMENSION|INVALID_ID|DUPLICATE|OVERCOUNT|HTTP_\d{3}|PERMISSION|RATE_LIMIT|CONNECTION|UNAVAILABLE)$/;
  return report.diagnostics.filter(d=>Object.hasOwn(groups,d?.group)&&valid.test(d?.result)).slice(0,4).map(d=>groups[d.group]+': '+d.result).join(' · ');
}
function CampaignRatio({value,note,mark}){
  if(!Number.isFinite(value))return <span title={note||'Không có tiền hàng Pancake khớp ID hoặc chưa đối soát được'}>—</span>;
  return <span className={'sd-valley-ratio-badge sd-valley-tone-'+valleyRatioTone(value)} title={note}>{percent(value)}{mark}</span>;
}
function Cell({row:r,col,account,onBudget,hideDailyBudgetLabel=false}){
  if(col==='name')return <span className="vcd-camp-name" title={r.name+'\n'+(account?.name||'')+' · '+r.accountId}>{r.name}</span>;
  if(col==='status')return <span className={'vcd-status '+r.distribution.key}>{r.distribution.label}</span>;
  if(col==='budget')return <>{onBudget&&editableStatus(r.configuredStatus)&&nativeBudget(r)&&!['ARCHIVED','DELETED'].includes(r.status)?<button className="vcd-budget-edit" type="button" title="Sửa ngân sách cấp chiến dịch" aria-label={'Sửa ngân sách '+r.name} onClick={()=>onBudget(r)}>{money(r.budgetVnd)} <span aria-hidden="true">✎</span></button>:money(r.budgetVnd)}{r.budget&&(!hideDailyBudgetLabel||r.budget.type!=='daily')&&<small>{r.budget.type==='daily'?'Hàng ngày':'Trọn đời'}</small>}</>;
  if(col==='cpds')return <CampaignRatio value={r.cpds} note={Number.isFinite(r.pancakeRevenueVnd)?'Doanh số Pancake: '+money(r.pancakeRevenueVnd)+' · Chi phí gồm phí: '+money(r.cost):undefined}/>;
  if(col==='ctr')return percent(r.ctr);
  return ['cost','base','priceData','cpc','cpm'].includes(col)?money(r[col]):number(r[col]);
}
function totalCell(t,k,rowCount){
  if(k==='name')return <span className="vcd-total-lines" title="Tổng mọi Camp khớp bộ lọc trong khoảng ngày đang chọn">TỔNG NGÀY<small>{number(rowCount)} Camp</small></span>;
  if(k==='status'){const lines=campaignStatusTotals(t);return lines.length?<span className="vcd-total-lines">{lines.map(line=><small key={line}>{line}</small>)}</span>:'—';}
  const note=campaignCoverageLabel(t,k);
  const mark=note?<sup className="vcd-partial-mark" title={note}>*</sup>:null;
  if(k==='cpds')return <CampaignRatio value={t.cpds} note={note||'Tổng chi phí gồm phí / tổng tiền hàng Pancake trên các Camp đủ dữ liệu'} mark={mark}/>;
  if(k==='budget'){
    const lines=['daily','lifetime'].filter(key=>t.budget?.[key]!=null);
    const budgetTitle='Ngân sách hiện tại của mọi Camp khớp bộ lọc (kể cả đã tắt). '+(lines.length===2?'Tách ngân sách ngày và trọn đời.':lines[0]==='daily'?'Ngân sách theo ngày.':'Ngân sách trọn đời.');
    return lines.length?<span className="vcd-total-lines" title={[budgetTitle,note].filter(Boolean).join(' ')}>{lines.map(key=><span key={key}>{money(t.budget[key])}{key==='daily'&&lines.length===2?'/ngày':key==='lifetime'?'/trọn đời':''}{mark}</span>)}</span>:<span title={note||undefined}>—</span>;
  }
  const value=k==='ctr'?percent(t.ctr):['cost','base','priceData','cpc','cpm'].includes(k)?money(t[k]):number(t[k]);
  return <span title={note||undefined}>{value}{Number.isFinite(t[k])?mark:null}</span>;
}
async function exportExcel(rows,totals,start,end,accountMap){
  const mod=await import('exceljs');
  const ExcelJS=mod.default||mod;
  const workbook=new ExcelJS.Workbook(),sheet=workbook.addWorksheet('Campaign');
  sheet.columns=CAMPAIGN_COLUMNS.map(([key,header])=>({header,key,width:key==='name'?54:key==='status'?24:16}));
  for(const r of rows){const line=sheet.addRow(campaignExcelRow(r));line.getCell('name').note='Tài khoản: '+(accountMap.get(r.accountId)?.name||'')+' · '+r.accountId;line.getCell('cpds').note='Chi phí gồm phí / tiền hàng Pancake cùng ID chiến dịch, cùng kỳ.';if(r.budget)line.getCell('budget').note=r.budget.type==='daily'?'Ngân sách hiện tại hàng ngày':'Ngân sách hiện tại trọn đời';}
  const total=sheet.addRow(campaignExcelTotal(totals));
  for(const [key] of CAMPAIGN_COLUMNS){
    const note=campaignCoverageLabel(totals,key);
    const budgetNote=key==='budget'?(totals.budget?.daily!=null&&totals.budget?.lifetime!=null?'Hai loại ngân sách được ghi riêng.':totals.budget?.daily!=null?'Ngân sách hàng ngày của các Camp được xuất, kể cả đã tắt.':totals.budget?.lifetime!=null?'Ngân sách trọn đời của các Camp được xuất, kể cả đã tắt.':''):'';
    const sourceNote=key==='cpds'?'Tổng chi phí gồm phí / tổng tiền hàng Pancake của các Camp có đủ dữ liệu, không cộng doanh số chưa khớp ID.':'';
    if(note||budgetNote||sourceNote)total.getCell(key).note=[note,budgetNote,sourceNote].filter(Boolean).join(' ');
  }
  total.getCell('name').note='Tổng của toàn bộ Camp được xuất trong Excel (mọi trang đã lọc). Tỷ lệ sử dụng các Camp có đủ tử số và mẫu số; không coi dữ liệu thiếu là 0.';
  for(const [key] of CAMPAIGN_COLUMNS)sheet.getColumn(key).alignment={horizontal:key==='name'?'left':'center',vertical:'middle',wrapText:true};
  for(const k of ['budget','cost','base','priceData','cpc','cpm'])sheet.getColumn(k).numFmt='#,##0" đ"';
  sheet.getColumn('ctr').numFmt='0.00%';sheet.getColumn('cpds').numFmt='0.00%';sheet.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}};sheet.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF244F80'}};total.font={bold:true};sheet.views=[{state:'frozen',ySplit:1}];
  const buffer=await workbook.xlsx.writeBuffer(),url=URL.createObjectURL(new Blob([buffer],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
  const link=document.createElement('a');link.href=url;link.download='MKT-VALLEY-Campaign-'+start+'_'+end+'.xlsx';document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
export default function ValleyCampaignTable({employeeId,employeeName,month,today,rate,connection}){
  const ref=useRef(null),[range,setRange]=useState(()=>defaultCampaignRange(today)),[tick,setTick]=useState(0),[active,setActive]=useState(false);
  const [expanded,setExpanded]=useState(false),[placeholderHeight,setPlaceholderHeight]=useState(0);
  const mobile=useCampaignMobile(),compactMobile=mobile&&!expanded;
  const [filterOpen,setFilterOpen]=useState(false),filterTrigger=useRef(null);
  useEffect(()=>{if(!mobile)setFilterOpen(false);},[mobile]);
  const expandButton=useRef(null),tableRef=useRef(null),scrollMemory=useRef({top:0,left:0}),hasExpanded=useRef(false);
  const mobileScroll=useRef({compact:{top:0,left:0},full:{top:0,left:0}});
  const landscapeRef=useRef(null);
  function stopNativeLandscape(){
    const session=landscapeRef.current;
    if(session)void session.stop().finally(()=>{if(landscapeRef.current===session)landscapeRef.current=null;});
  }
  useLayoutEffect(()=>{if(expanded)return stopNativeLandscape;},[expanded]);
  useLayoutEffect(()=>{if(expanded&&!mobile)setExpanded(false);},[expanded,mobile]);
  const [state,setState]=useState({key:'',status:'idle',report:null,error:''});
  const [accountIds,setAccountIds]=useState(null),[keywords,setKeywords]=useState([]),[query,setQuery]=useState(''),[kind,setKind]=useState('all'),[status,setStatus]=useState('all');
  const [sort,setSort]=useState({key:'cost',direction:'desc'}),[page,setPage]=useState(0),[exporting,setExporting]=useState(false),[exportError,setExportError]=useState('');
  const [edit,setEdit]=useState(null),[controlNotice,setControlNotice]=useState(''),[controlError,setControlError]=useState(false),[activating,setActivating]=useState('');
  const activationRef=useRef(null);
  const [selection,setSelection]=useState({scope:'',connection:null,ids:[],anchor:null});
  const [bulk,setBulk]=useState(null),[bulkConfirm,setBulkConfirm]=useState(null),[blockedKey,setBlockedKey]=useState('');
  const batchRef=useRef(null),mountedRef=useRef(false),selectAllRef=useRef(null),scopeRef=useRef('');
  useEffect(()=>{mountedRef.current=true;return()=>{mountedRef.current=false;if(batchRef.current)batchRef.current.cancelled=true;};},[]);
  const editRef=useRef(null),connectionRef=useRef(connection);
  editRef.current=edit||bulkConfirm||filterOpen;connectionRef.current=connection;
  // Facebook authorizes each mutation using the browser's own token.
  const requestKeyRef=useRef('');
  function rememberScroll(){
    if(!tableRef.current)return;
    const position={top:tableRef.current.scrollTop,left:tableRef.current.scrollLeft};
    if(mobile)mobileScroll.current[expanded?'full':'compact']=position;else scrollMemory.current=position;
  }
  function toggleExpanded(){
    rememberScroll();
    if(!expanded){
      if(!mobile)return;
      setPlaceholderHeight(ref.current?.offsetHeight||0);hasExpanded.current=true;setActive(true);
      if(!landscapeRef.current)landscapeRef.current=startCampaignLandscape(document,window.screen);
    }
    setExpanded(v=>!v);
  }
  useLayoutEffect(()=>{
    if(!hasExpanded.current)return;
    if(tableRef.current){const pos=mobile?mobileScroll.current[expanded?'full':'compact']:scrollMemory.current;tableRef.current.scrollTop=pos.top;tableRef.current.scrollLeft=pos.left;}
    expandButton.current?.focus({preventScroll:true});
    if(!expanded)return;
    const old= document.body.style.overflow;
    document.body.style.overflow='hidden';
    function key(e){
      if(e.defaultPrevented||editRef.current)return;
      if(e.key==='Escape'){
        const menu=ref.current?.querySelector('details[open]');
        if(menu){menu.open=false;e.preventDefault();return;}
        e.preventDefault();rememberScroll();
        setExpanded(false);
      }else if(e.key==='Tab'){
        const focusable=[...(ref.current?.querySelectorAll('button:not([disabled]),input:not([disabled]),select:not([disabled]),summary,[tabindex="0"]')||[])].filter(el=>el.getClientRects().length>0);
        const first=focusable[0],last=focusable.at(-1);
        if(!first)return;
        if(e.shiftKey&&(document.activeElement===first||!ref.current?.contains(document.activeElement))){e.preventDefault();last.focus();}
        else if(!e.shiftKey&&(document.activeElement===last||!ref.current?.contains(document.activeElement))){e.preventDefault();first.focus();}
      }
    }
    window.addEventListener('keydown',key);
    return()=>{document.body.style.overflow=old;window.removeEventListener('keydown',key);};
  },[expanded,mobile]);
  const canLoad=Boolean(employeeId&&connection&&Number.isFinite(rate)&&rate>0&&rangeValid(range,today));
  const dataKey=JSON.stringify([employeeId,month,range.start,range.end]);
  const requestKey=JSON.stringify([employeeId,month,range.start,range.end,tick]);
  requestKeyRef.current=requestKey;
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
    setState(old=>({key:requestKey,dataKey,connection,status:'loading',report:old.dataKey===dataKey&&old.connection===connection?old.report:null,error:''}));
    // A quick series of date changes does not launch intermediate API queries.
    const timer=setTimeout(()=>{
      api.get('/sales/valley-ad-report',{params:{detail:'1',pancake:'1',employeeId,month,start:range.start,end:range.end},headers:{...valleyConnectionHeaders(connection.token,connection.selection),...valleySettingsBackupHeaders()},signal:controller.signal,timeout:110000})
        .then(({data})=>{if(!controller.signal.aborted){const report=validateCampaignReport(data,employeeId,month,range.start,range.end);rememberValleySettingsBackup(report);setState({key:requestKey,dataKey,connection,status:'ready',report,error:''});}})
        .catch(e=>{if(!controller.signal.aborted)setState(old=>({key:requestKey,dataKey,connection,status:'error',report:old.dataKey===dataKey&&old.connection===connection&&![401,403].includes(e?.response?.status)?old.report:null,error:e?.response?.data?.message||e?.message||'Không tải được Campaign.',errorCode:e?.response?.data?.code}));});
    },300);
    return()=>{clearTimeout(timer);controller.abort();};
  },[active,canLoad,requestKey,dataKey,employeeId,month,range.start,range.end,connection]);
  const current=state.dataKey===dataKey&&state.connection===connection?state:null;
  const viewStatus=!canLoad?'unconfigured':!active?'waiting':current?.key===requestKey?current.status:'loading';
  const report=canLoad&&current?.report?current.report:null, accounts=report?.accounts,accountMap=useMemo(()=>new Map((accounts||[]).map(a=>[a.id,a])),[accounts]);
  const canControl=Boolean(connection&&report);
  useEffect(()=>{if(!report&&filterOpen)setFilterOpen(false);},[report,filterOpen]);
  const metrics=useMemo(()=>report?campaignMetrics(report.rows,rate,report.feePercent):[],[report,rate]);
  const filtered=useMemo(()=>filterCampaigns(metrics,{accountIds,keywords,kind,status}),[metrics,accountIds,keywords,kind,status]);
  const sorted=useMemo(()=>sortCampaigns(filtered,sort.key,sort.direction),[filtered,sort]);
  const {pages,currentPage,rows:visibleRows}=useMemo(()=>campaignPage(sorted,page,PAGE_SIZE),[sorted,page]);
  const dayTotals=useMemo(()=>campaignTotals(filtered),[filtered]);
  const selectionScope=JSON.stringify([requestKey,accountIds,keywords,kind,status,sort,page]);
  scopeRef.current=selectionScope;
  const selectable=useMemo(()=>selectableCampaignKeys(visibleRows),[visibleRows]);
  const currentSelection=selection.scope===selectionScope&&selection.connection===connection?selection:{ids:[],anchor:null};
  const selectedIds=canControl?currentSelection.ids.filter(id=>selectable.includes(id)):[];
  const selectedSet=new Set(selectedIds);
  const selectedCount=selectedIds.length;
  const enableRows=bulkStatusPlan(visibleRows,selectedIds,'ACTIVE'),pauseRows=bulkStatusPlan(visibleRows,selectedIds,'PAUSED');
  const bulkBusy=Boolean(bulk);
  // Fresh Meta metadata with fallback report settings is still controllable.
  // If only the DB settings read failed, a retained same-scope row can also be
  // verified directly by Meta (expected status/budget checked server-side).
  const needsSync=Boolean(blockedKey)&&(blockedKey===requestKey||viewStatus!=='ready');
  useEffect(()=>{if(blockedKey&&blockedKey!==requestKey&&viewStatus==='ready')setBlockedKey('');},[blockedKey,requestKey,viewStatus]);
  const settingsReadFailed=viewStatus==='error'&&current?.errorCode==='ADS_SETTINGS_UNAVAILABLE'&&Boolean(report);
  const controlLocked=Boolean(activating)||bulkBusy||needsSync||!(viewStatus==='ready'||settingsReadFailed);
  const needsAutoRetry=Boolean(report?.settingsOffline||current?.errorCode==='ADS_SETTINGS_UNAVAILABLE');
  const selectionCountRef=useRef(0);selectionCountRef.current=selectedCount;
  useEffect(()=>{if(!active||!canLoad||!needsAutoRetry||bulkBusy||activating||viewStatus==='loading'||editRef.current)return;return startVisibleRefresh(()=>{if(!editRef.current&&!batchRef.current&&!activationRef.current&&!selectionCountRef.current)setTick(n=>n+1);},{intervalMs:120000});},[active,canLoad,needsAutoRetry,bulkBusy,activating,viewStatus]);
  const allSelected=selectable.length>0&&selectedCount===selectable.length;
  useEffect(()=>{setSelection({scope:selectionScope,connection,ids:[],anchor:null});},[selectionScope,connection,canControl]);
  useLayoutEffect(()=>{if(selectAllRef.current)selectAllRef.current.indeterminate=selectedCount>0&&!allSelected;});
  function clearSelection(){setSelection({scope:selectionScope,connection,ids:[],anchor:null});}
  function selectAll(checked){
    if(controlLocked||!canControl)return;
    setSelection({scope:selectionScope,connection,ids:checked?selectable:[],anchor:null});
  }
  function selectRow(row,event){
    if(controlLocked||!canControl)return;
    const next=selectCampaignRange(visibleRows,selectedIds,currentSelection.anchor,campaignSelectionKey(row),event.target.checked,Boolean(event.nativeEvent.shiftKey));
    setSelection({scope:selectionScope,connection,...next});
  }
  function requestBulk(nextStatus){
    if(controlLocked||activationRef.current||editRef.current||batchRef.current||!canControl||!report)return;
    const targets=nextStatus==='ACTIVE'?enableRows:pauseRows;
    if(!targets.length)return;
    if(nextStatus==='PAUSED'){setBulkConfirm({scope:selectionScope,count:targets.length});return;}
    void startBulk(nextStatus,targets);
  }
  async function startBulk(nextStatus,targets){
    if(controlLocked||batchRef.current||activationRef.current||edit||!report||!targets.length||!canControl)return;
    const job={scope:selectionScope,connection,cancelled:false};
    batchRef.current=job;
    setBulkConfirm(null);setControlNotice('');setControlError(false);
    setBulk({confirmed:0,total:targets.length,nextStatus,activeKey:'',stopping:false});
    const stillValid=()=>mountedRef.current&&!job.cancelled&&batchRef.current===job&&scopeRef.current===job.scope&&connectionRef.current===job.connection;
    try{
      const result=await executeCampaignStatusBatch({rows:targets,nextStatus,employeeId,shouldContinue:stillValid,
        onProgress:progress=>{if(mountedRef.current&&batchRef.current===job)setBulk(prev=>({...prev,...progress}));},
        send:(command,row)=>sendControl(command,{row,employeeId,requestKey,connection})});
      if(!mountedRef.current||batchRef.current!==job)return;
      const label=nextStatus==='ACTIVE'?'Bật':'Tắt';
      const prefix=label+' '+result.confirmed+'/'+result.total+' Camp đã xác minh.';
      if(result.failure){
        setControlError(true);setBlockedKey(requestKey);
        const message=result.failure.error?.response?.data?.message||result.failure.error?.message||'Chưa xác nhận được thay đổi.';
        setControlNotice(prefix+' Dừng tại '+result.failure.row.name+': '+message+' Còn '+result.notSent+' Camp chưa gửi. Đồng bộ trước khi tiếp tục.');
      }else if(result.stopped){setControlNotice(prefix+' Đã dừng, '+result.notSent+' Camp chưa gửi.');}
      else setControlNotice(prefix+(nextStatus==='ACTIVE'?' Phân phối có thể cần thời gian cập nhật.':''));
      clearSelection();
    }catch(e){
      if(mountedRef.current){setControlError(true);setBlockedKey(requestKey);setControlNotice('Đã dừng thao tác hàng loạt. Đồng bộ trước khi thử lại.');clearSelection();}
    }finally{
      if(batchRef.current===job){batchRef.current=null;if(mountedRef.current)setBulk(null);}
    }
  }
  function stopBulk(){if(batchRef.current){batchRef.current.cancelled=true;setBulk(prev=>prev?{...prev,stopping:true}:prev);}}

  function openEdit(row,action){
    if(!canControl||!report||controlLocked||batchRef.current||activationRef.current||editRef.current||!editableStatus(row.configuredStatus)||['ARCHIVED','DELETED'].includes(row.status))return;
    setControlNotice('');setControlError(false);
    const selected={row,account:accountMap.get(row.accountId),action,employeeId,requestKey,connection};
    if(action==='status'&&row.configuredStatus==='PAUSED'){
      // Explicit click activates immediately; no confirmation. Never optimistically
      // change status, and lock the controls until the verified response arrives.
      activationRef.current=selected;
      setActivating(row.accountId+':'+row.id);
      setControlNotice('Đang bật Camp trên Facebook…');
      void saveEdit(campaignCommand(selected),selected).catch(e=>{
        setControlError(true);
        setControlNotice(e?.response?.data?.message||e?.message||'Chưa xác nhận được thay đổi. Đồng bộ trước khi thử lại.');
      }).finally(()=>{activationRef.current=null;setActivating('');});
      return;
    }
    setEdit(selected);
  }
  async function sendControl(command,selected){
    if(!selected?.connection||connectionRef.current!==selected.connection||requestKeyRef.current!==selected.requestKey)throw Error('Kết nối Facebook hoặc phạm vi báo cáo đã thay đổi. Đồng bộ trước khi thử lại.');
    let data;
    try{({data}=await api.post('/sales/valley-campaign-control',command,{headers:valleyConnectionHeaders(selected.connection.token,selected.connection.selection),timeout:65000}));}
    catch(e){if(!e?.response)throw Error('Chưa xác nhận được thay đổi. Đồng bộ hoặc kiểm tra Ads Manager trước khi thao tác lại.');throw e;}
    const metadata=confirmedMetadata(data,selected.row);
    if(command.action==='status'&&metadata.configuredStatus!==command.nextStatus||
      command.action==='budget'&&(metadata.budget?.type!==command.budgetType||metadata.budget.amount!==Number(command.amount)))throw Error('Facebook chưa xác nhận đúng thay đổi. Đồng bộ trước khi thử lại.');
    if(mountedRef.current&&connectionRef.current===selected.connection)setState(old=>old.key===selected.requestKey&&old.report?{...old,report:{...old.report,rows:old.report.rows.map(r=>r.id===selected.row.id&&r.accountId===selected.row.accountId?{...r,...metadata}:r)}}:old);
    return metadata;
  }
  async function saveEdit(command,selected=edit){
    const metadata=await sendControl(command,selected);
    if(!mountedRef.current)return;
    setControlNotice(command.action==='budget'?'Đã cập nhật ngân sách trên Facebook.':metadata.configuredStatus==='ACTIVE'?'Đã bật Camp trên Facebook. Phân phối có thể cần thời gian cập nhật.':'Đã tắt Camp trên Facebook.');
    if(editRef.current===selected)setEdit(null);
  }
  function applyRange(next){if(!rangeValid(next,today))return;setPage(0);setActive(true);setRange(next);}
  function addKeyword(){const term=query.trim().slice(0,120);if(term&&keywords.length<20&&!keywords.some(k=>campaignSearchText(k)===campaignSearchText(term))){setKeywords(v=>[...v,term]);setPage(0);}setQuery('');}
  function sortBy(key){setSort(s=>({key,direction:s.key===key&&s.direction==='desc'?'asc':'desc'}));setPage(0);}
  async function download(){setExporting(true);setExportError('');try{await exportExcel(sorted,dayTotals,range.start,range.end,accountMap);}catch{setExportError('Không xuất được Excel. Vui lòng thử lại.');}finally{setExporting(false);}}
  // Both presentations use the same page, selection, metric and verified Meta handlers.
  const renderCell=(r,key)=><Cell row={r} col={key} hideDailyBudgetLabel={mobile} account={accountMap.get(r.accountId)} onBudget={canControl&&!controlLocked?row=>openEdit(row,'budget'):undefined}/>;
  const renderSelectAll=()=><input ref={selectAllRef} type="checkbox" className="vcd-camp-check" aria-label="Chọn tất cả Camp có thể chỉnh sửa trên trang này" title="Chọn tất cả Camp trên trang này" checked={allSelected} disabled={controlLocked||!selectable.length} onChange={e=>selectAll(e.target.checked)}/>;
  const renderSelect=r=><input type="checkbox" className="vcd-camp-check" aria-label={'Chọn '+r.name} title="Chọn Camp; giữ Shift để chọn một dãy" checked={selectedSet.has(campaignSelectionKey(r))} disabled={controlLocked||!canControlCampaign(r)} onChange={e=>selectRow(r,e)}/>;
  const renderSwitch=r=><button type="button" role="switch" className="vcd-camp-switch" aria-checked={r.configuredStatus==='ACTIVE'} aria-busy={activating===r.accountId+':'+r.id||bulk?.activeKey===campaignSelectionKey(r)} aria-label={'Bật/Tắt '+r.name} title={!editableStatus(r.configuredStatus)?'Chưa có trạng thái cấu hình có thể sửa':r.configuredStatus==='ACTIVE'?'Tắt chiến dịch':'Bật chiến dịch'} disabled={controlLocked||!editableStatus(r.configuredStatus)||['ARCHIVED','DELETED'].includes(r.status)} onClick={()=>openEdit(r,'status')}><span/></button>;
  const filterCount=(accountIds!==null?1:0)+keywords.length+(kind!=='all'?1:0)+(status!=='all'?1:0);
  const filters=<div className="vcd-filters" inert={bulkBusy||undefined}>
        <AccountPicker accounts={accounts} selected={accountIds} setSelected={v=>{setAccountIds(v);setPage(0);}}/>
        <div className="vcd-keywords">{keywords.map(k=><span className="vcd-chip" key={k}>Tên chiến dịch chứa <b>{k}</b><button type="button" className="vcd-chip-remove" aria-label={'Xóa từ khóa '+k} onClick={()=>{setKeywords(v=>v.filter(s=>s!==k));setPage(0);}}/></span>)}
          <input aria-label="Tên chiến dịch" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Nhập tên Camp, nhấn Enter" onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();addKeyword();}}}/>
          <button type="button" disabled={!query.trim()||keywords.length>=20} onClick={addKeyword}>Thêm</button>
        </div>
        <select aria-label="Loại Camp" value={kind} onChange={e=>{setKind(e.target.value);setPage(0);}}><option value="all">Tất cả Camp</option><option value="scale">Camp Nhân</option><option value="test">Camp Test</option></select>
        <select aria-label="Phân phối" value={status} onChange={e=>{setStatus(e.target.value);setPage(0);}}><option value="all">Mọi trạng thái</option><option value="active">Đang hoạt động</option><option value="off">Đã tắt</option><option value="other">Khác / chưa rõ</option></select>
        <button type="button" onClick={()=>{setAccountIds(null);setKeywords([]);setQuery('');setKind('all');setStatus('all');setPage(0);}}>Xóa bộ lọc</button>
      </div>;
  const bulkActions=<>{(bulkBusy||canControl&&selectedCount>0)&&<>
          {bulk?<><span className="vcd-selection-count" role="status">{(bulk.nextStatus==='ACTIVE'?'Đang bật ':'Đang tắt ')+bulk.confirmed+'/'+bulk.total}</span><button type="button" className="vcd-bulk-stop" disabled={bulk.stopping} onClick={stopBulk}>{bulk.stopping?'Đang dừng…':'Dừng'}</button></>:<>
            <button type="button" className="vcd-clear-selection" title="Bỏ tất cả Camp đã tick" aria-label="Bỏ chọn tất cả Camp" onClick={clearSelection}>Bỏ chọn</button>
            <button type="button" className="vcd-bulk-enable" disabled={controlLocked||!enableRows.length} onClick={()=>requestBulk('ACTIVE')}>Bật ({enableRows.length})</button>
            <button type="button" className="vcd-bulk-pause" disabled={controlLocked||!pauseRows.length} onClick={()=>requestBulk('PAUSED')}>Tắt ({pauseRows.length})</button>
          </>}
        </>}</>;
  const showMobileBulk=compactMobile&&(bulkBusy||canControl&&selectedCount>0);
  // Do not carry an old list scroll position into a new filtered result or page.
  useLayoutEffect(()=>{if(compactMobile&&tableRef.current){tableRef.current.scrollTop=0;mobileScroll.current.compact={top:0,left:0};}},[selectionScope]);
  const content=<section ref={ref} className="sd-panel vcd-section" data-expanded={expanded} data-mobile={mobile||undefined} data-mobile-compact={compactMobile||undefined} data-mobile-selection={showMobileBulk||undefined} aria-labelledby="vcd-title">
    <header className="vcd-head"><div><h2 id="vcd-title">Chi tiết chiến dịch</h2>{employeeName&&<p>{employeeName}</p>}</div>
      <div className="vcd-tools">
        <ValleyCampaignDatePicker range={range} today={today} month={month} onChange={applyRange} disabled={!employeeId||!connection||bulkBusy}/>
        <button type="button" className="vcd-sync-button" aria-label="Đồng bộ" title="Đồng bộ chiến dịch" onClick={()=>{setActive(true);setTick(t=>t+1);}} disabled={!canLoad||viewStatus==='loading'||Boolean(activating)||bulkBusy}><span className="vcd-sync-icon" aria-hidden="true">↻</span><span className="vcd-sync-label">Đồng bộ</span></button>
        {!compactMobile&&bulkActions}
        {(mobile||expanded)&&<button ref={expandButton} className="vcd-expand" type="button" aria-pressed={expanded} aria-label={expanded?'Thu nhỏ':'Mở rộng'} title={expanded?'Thoát toàn màn hình (Esc)':'Mở rộng toàn màn hình'} onClick={toggleExpanded}>
          <span aria-hidden="true" className="vcd-expand-icon">{expanded?'↙':'⛶'}</span><span className="vcd-expand-label">{expanded?'Thu nhỏ':'Mở rộng'}</span>
        </button>}
        {!mobile&&<button className="vcd-primary vcd-export-excel" type="button" disabled={!report||exporting||!sorted.length||bulkBusy} title="Xuất toàn bộ Camp đã lọc, gồm các trang khác" onClick={download}>{exporting?'Đang xuất…':'Xuất Excel'}</button>}
      </div>
    </header>
    {expanded&&mobile&&<p className="vcd-landscape-hint">Xoay ngang điện thoại để xem được nhiều cột hơn.</p>}
    {viewStatus==='unconfigured'?<div className="vcd-message" role="status">{!employeeId?'Chọn nhân viên để xem chiến dịch.':!connection?'Thiết lập Facebook Ads để xem chiến dịch.':'Đang chờ dữ liệu tỷ giá.'}</div>:(viewStatus==='waiting'||viewStatus==='loading')&&!report?<div className="vcd-message" role="status"><span className="vcd-spinner"/>Đang tải dữ liệu chiến dịch từ Facebook…</div>:viewStatus==='error'&&!report?<div className="vcd-message" role="alert">{current.error}<button type="button" onClick={()=>setTick(t=>t+1)}>Thử lại</button></div>:<>
      {report&&(viewStatus==='loading'||viewStatus==='error'||report.settingsOffline)&&<div className="vcd-control-notice" role="status">{viewStatus==='loading'?'Đang đồng bộ · Giữ số liệu đang xem.':viewStatus==='error'?'Giữ số liệu lần trước · '+(settingsReadFailed?'Chưa tải được thiết lập. Thao tác Camp xác minh trực tiếp với Facebook.':current.error):'Đang dùng thiết lập dự phòng · Camp vẫn thao tác trực tiếp qua Facebook.'}</div>}
      {mobile?<><div className="vcd-mobile-filter-tools">
        <button ref={filterTrigger} className="vcd-mobile-filter-trigger" type="button" aria-haspopup="dialog" aria-expanded={filterOpen} disabled={bulkBusy} onClick={()=>setFilterOpen(true)}>Bộ lọc{filterCount>0?' ('+filterCount+')':''}</button>
        <select aria-label="Sắp xếp Camp" value={sort.key} disabled={bulkBusy} onChange={e=>{setSort({key:e.target.value,direction:'desc'});setPage(0);}}>{CAMPAIGN_COLUMNS.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select>
        <button className="vcd-mobile-sort-direction" type="button" title={sort.direction==='desc'?'Đang giảm dần, đổi sang tăng dần':'Đang tăng dần, đổi sang giảm dần'} aria-label={sort.direction==='desc'?'Đổi sang tăng dần':'Đổi sang giảm dần'} onClick={()=>sortBy(sort.key)} disabled={bulkBusy}>{sort.direction==='desc'?'↓':'↑'}</button>
      </div>{filterOpen&&<MobileCampaignFilterSheet triggerRef={filterTrigger} onClose={()=>setFilterOpen(false)}>{filters}</MobileCampaignFilterSheet>}</>:filters}
      <div className="vcd-info"><span><strong>{number(filtered.length)}/{number(metrics.length)} Camp</strong> · Phí {number(report.feePercent)}% · Cập nhật {new Date(report.updatedAt).toLocaleString('vi-VN',{timeZone:'Asia/Bangkok'})}</span><span className="vcd-desktop-note">CP/DS = TCT + P / tiền hàng Pancake theo ID Camp. Ngân sách và phân phối là trạng thái hiện tại.</span>{report.pancakeRevenue?.status==='unavailable'||!report.pancakeRevenue?<span className="vcd-partial-info vcd-desktop-note">Chưa lấy được doanh số Pancake theo ID Camp; giữ nguyên chi phí Facebook.</span>:<span className={'vcd-desktop-note '+(report.pancakeRevenue.status==='partial'||report.pancakeRevenue.unmatchedOrders>0?'vcd-partial-info':'')}>Toàn bộ Camp: khớp {number(report.pancakeRevenue.matchedOrders)} đơn · Chưa khớp {number(report.pancakeRevenue.unmatchedOrders)} đơn ({money(report.pancakeRevenue.unmatchedRevenueThb*rate)}). {report.pancakeRevenue.status==='partial'?'Pancake trả nhóm chưa đủ.':''} {report.pancakeRevenue.adFallback==='checked'&&report.pancakeRevenue.unmatchedOrders>0?'Qua Ad ID: '+number(report.pancakeRevenue.noAdIdOrders)+' đơn thiếu ID, '+number(report.pancakeRevenue.unresolvedAdOrders)+' đơn chưa tra được, '+number(report.pancakeRevenue.outsideCampaignOrders)+' đơn ngoài danh sách Camp.':report.pancakeRevenue.adFallback==='unavailable'?'Chưa tải được nhóm Ad ID.':''} {revenueDiagnostic(report.pancakeRevenue)}</span>}{CAMPAIGN_COLUMNS.some(([key])=>campaignCoverageLabel(dayTotals,key))&&<span className="vcd-partial-info vcd-desktop-note">* Tổng theo số liệu hiện có; chỉ số tỷ lệ tính trên các Camp đủ dữ liệu.</span>}{report.metadataIncomplete&&<span>Chưa lấy được đầy đủ ngân sách/trạng thái; vẫn giữ số liệu chi phí.</span>}{exportError&&<span role="alert">{exportError}</span>}</div>
      {controlNotice&&<div className={"vcd-control-notice"+(controlError?" vcd-control-error":"")} role={controlError?"alert":"status"}>{controlNotice}<button type="button" aria-label="Đóng thông báo" onClick={()=>setControlNotice('')}>×</button></div>}
      {compactMobile?<><MobileCampaignList rows={visibleRows} selectedSet={selectedSet} accountMap={accountMap} renderCell={renderCell} renderSelect={renderSelect} renderSwitch={renderSwitch} renderSelectAll={renderSelectAll} canControl={canControl} scrollRef={tableRef}/>
      <MobileCampaignTotal count={filtered.length} renderTotal={key=>totalCell(dayTotals,key,filtered.length)} statusLines={campaignStatusTotals(dayTotals)}/></>:<>
      <div ref={tableRef} className="vcd-table-scroll" tabIndex={0} aria-label="Bảng chi tiết chiến dịch">
        <table className={"vcd-table"+(canControl?" vcd-controls-table":"")}><colgroup>{canControl&&<><col className="vcd-col-select"/><col className="vcd-col-switch"/></>}{CAMPAIGN_COLUMNS.map(([key])=><col key={key} className={key==='name'?'vcd-col-name':'vcd-col-metric'}/>)}</colgroup><thead><tr>{canControl&&<><th scope="col" className="vcd-select-cell">{renderSelectAll()}</th><th scope="col">Bật/Tắt</th></>}{CAMPAIGN_COLUMNS.map(([key,label])=><th key={key} aria-sort={sort.key===key?(sort.direction==='asc'?'ascending':'descending'):'none'}><button type="button" onClick={()=>sortBy(key)} disabled={bulkBusy}>{label}<span>{sort.key===key?(sort.direction==='asc'?'↑':'↓'):'↕'}</span></button></th>)}</tr></thead>
        <tbody>{visibleRows.map(r=><tr key={r.accountId+':'+r.id} className={selectedSet.has(campaignSelectionKey(r))?'vcd-camp-selected':undefined}>{canControl&&<><td className="vcd-select-cell">{renderSelect(r)}</td><td className="vcd-control-cell">{renderSwitch(r)}</td></>}{CAMPAIGN_COLUMNS.map(([key])=><td key={key} className={'vcd-cell-'+key}>{renderCell(r,key)}</td>)}</tr>)}
        {!sorted.length&&<tr><td colSpan={CAMPAIGN_COLUMNS.length+(canControl?2:0)} className="vcd-empty">Không có chiến dịch phù hợp.</td></tr>}</tbody>
        <tfoot><tr className="vcd-total-day">{canControl&&<><td aria-hidden="true">—</td><td aria-hidden="true">—</td></>}{CAMPAIGN_COLUMNS.map(([key])=><td key={key}>{totalCell(dayTotals,key,filtered.length)}</td>)}</tr></tfoot></table>
      </div>
      </>}
      <footer className="vcd-footer"><span>{sorted.length?currentPage*PAGE_SIZE+1:0}–{Math.min((currentPage+1)*PAGE_SIZE,sorted.length)} / {sorted.length} Camp</span><div><button type="button" disabled={currentPage===0||bulkBusy} onClick={()=>setPage(currentPage-1)}>‹ Trước</button><span>{currentPage+1}/{pages}</span><button type="button" disabled={currentPage>=pages-1||bulkBusy} onClick={()=>setPage(currentPage+1)}>Sau ›</button></div></footer>
    </>}
    {bulkConfirm&&<BulkConfirm count={bulkConfirm.count} onClose={()=>setBulkConfirm(null)} onConfirm={()=>{if(bulkConfirm.scope===selectionScope&&pauseRows.length===bulkConfirm.count)void startBulk('PAUSED',pauseRows);else setBulkConfirm(null);}}/>}
    {edit&&<ValleyCampaignEditDialog edit={edit} onClose={()=>setEdit(null)} onSave={saveEdit}/>}
  </section>;
  if(!expanded)return <>{content}{showMobileBulk&&createPortal(<div className="vcd-mobile-bulk-bar" role="toolbar" aria-label="Thao tác Camp đã tick">{bulkActions}</div>,document.body)}</>;
  return <><div className="vcd-fullscreen-placeholder" style={{height:placeholderHeight}} aria-hidden="true"/>{createPortal(<div className="sd-root vcd-fullscreen-shell" role="dialog" aria-modal="true" aria-labelledby="vcd-title">{content}</div>,document.body)}</>;
}
