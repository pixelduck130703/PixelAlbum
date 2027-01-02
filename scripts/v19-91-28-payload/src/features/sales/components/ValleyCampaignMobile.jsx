import {useEffect,useRef,useSyncExternalStore} from 'react';
import {campaignSelectionKey} from '../models/valleyCampaignBulkModel';

const MOBILE_QUERY='(max-width: 767px)';
function subscribeMobile(onChange){
  const media=window.matchMedia(MOBILE_QUERY);
  if(media.addEventListener){media.addEventListener('change',onChange);return()=>media.removeEventListener('change',onChange);}
  media.addListener(onChange);return()=>media.removeListener(onChange);
}
const mobileSnapshot=()=>typeof window!=='undefined'&&window.matchMedia(MOBILE_QUERY).matches;
export function useCampaignMobile(){return useSyncExternalStore(subscribeMobile,mobileSnapshot,()=>false);}

export function MobileCampaignFilterSheet({children,onClose,triggerRef}){
  const ref=useRef(null);
  useEffect(()=>{
    const dialog=ref.current;
    if(!dialog)return;
    dialog.showModal();
    return()=>{if(dialog.open)dialog.close();triggerRef.current?.focus({preventScroll:true});};
  },[triggerRef]);
  return <dialog ref={ref} className="vcd-mobile-filter-sheet" aria-labelledby="vcd-mobile-filter-title"
    onCancel={e=>{e.preventDefault();onClose();}} onClick={e=>{if(e.target===ref.current)onClose();}}>
    <div className="vcd-mobile-sheet-inner">
      <header><h3 id="vcd-mobile-filter-title">Bộ lọc chiến dịch</h3><button type="button" aria-label="Đóng bộ lọc" onClick={onClose}>×</button></header>
      <div className="vcd-mobile-sheet-body">{children}</div>
      <button type="button" className="vcd-primary vcd-mobile-filter-done" onClick={onClose}>Xong</button>
    </div>
  </dialog>;
}

const MAIN_METRICS=[['cost','TCT + P'],['budget','Ngân sách'],['data','DATA'],['priceData','Giá DATA'],['purchases','Lượt mua'],['cpds','CP/DS']];
const EXTRA_METRICS=[['base','Chi tiêu gốc'],['cpc','CPC'],['ctr','CTR'],['cpm','CPM']];
const TOTAL_MAIN=[['cost','TCT + P'],['data','DATA'],['cpds','CP/DS']];
const TOTAL_EXTRA=[['budget','Ngân sách'],['priceData','Giá DATA'],['purchases','Lượt mua'],...EXTRA_METRICS];
function Metrics({fields,render}){
  return <dl className="vcd-mobile-metrics">{fields.map(([key,label])=><div key={key} className={'vcd-mobile-metric vcd-cell-'+key} data-metric={key}><dt>{label}</dt><dd>{render(key)}</dd></div>)}</dl>;
}

export function MobileCampaignList({rows,selectedSet,accountMap,renderCell,renderSelect,renderSwitch,renderSelectAll,canControl,scrollRef}){
  return <>
    {canControl&&<div className="vcd-mobile-page-select"><label>{renderSelectAll()}<span>Chọn cả trang</span></label></div>}
    <div ref={scrollRef} className="vcd-mobile-list" tabIndex={0} aria-label="Danh sách chi tiết chiến dịch">
      {rows.map(row=>{
        const key=campaignSelectionKey(row),selected=selectedSet.has(key),account=accountMap.get(row.accountId);
        return <article key={key} data-campaign-key={key} className={'vcd-mobile-camp'+(selected?' is-selected':'')}>
          <div className="vcd-mobile-camp-head">
            {canControl&&<label className="vcd-mobile-check-target">{renderSelect(row)}</label>}
            <div className="vcd-mobile-identity">{renderCell(row,'name')}{renderCell(row,'status')}</div>
            {canControl&&<div className="vcd-mobile-switch-target">{renderSwitch(row)}</div>}
          </div>
          <Metrics fields={MAIN_METRICS} render={k=>renderCell(row,k)}/>
          <details className="vcd-mobile-extra"><summary>Chi tiết</summary>
            <div className="vcd-mobile-account">{account?.name||'Tài khoản quảng cáo'} · {row.accountId}<br/>Camp ID: {row.id}</div>
            <Metrics fields={EXTRA_METRICS} render={k=>renderCell(row,k)}/>
          </details>
        </article>;
      })}
      {!rows.length&&<p className="vcd-mobile-empty">Không có chiến dịch phù hợp.</p>}
    </div>
  </>;
}

export function MobileCampaignTotal({count,renderTotal,statusLines,partial}){
  return <section className="vcd-mobile-total" aria-label="Tổng ngày theo bộ lọc">
    <header><strong>TỔNG NGÀY</strong><span>{count.toLocaleString('vi-VN')} Camp</span></header>
    <Metrics fields={TOTAL_MAIN} render={renderTotal}/>
    <details className="vcd-mobile-extra"><summary>Tổng chi tiết</summary>
      {!!statusLines.length&&<p className="vcd-mobile-total-status">{statusLines.join(' · ')}</p>}
      <Metrics fields={TOTAL_EXTRA} render={renderTotal}/>
      {partial&&<p className="vcd-mobile-coverage">* Chỉ cộng / tính tỷ lệ trên Camp có đủ dữ liệu.</p>}
    </details>
    {partial&&<span className="vcd-mobile-coverage vcd-mobile-coverage-short">* Số liệu hiện có</span>}
  </section>;
}
