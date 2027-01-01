import './ValleyAdCost.css';
import {valleyRatioTone} from '../models/valleyAdCostModel';
const nf=new Intl.NumberFormat('vi-VN',{maximumFractionDigits:0});
const money=(n)=>Number.isFinite(n)?nf.format(n)+' đ':'—';
const baht=(n)=>Number.isFinite(n)?'฿'+nf.format(n):'—';
const pct=(n)=>Number.isFinite(n)?(n*100).toLocaleString('vi-VN',{minimumFractionDigits:2,maximumFractionDigits:2})+'%':'—';
export function ValleyAdCostCells({value,total=false,onOpenCampaigns}){
  const items=[['scale',money(value?.scale)],['test',money(value?.test)],['qc',money(value?.total)],['ratio',pct(value?.ratio)]];
  return <>{items.map(([type,label])=><td key={type} className={'sd-valley-cost-cell sd-valley-cost-'+type+(total?' sd-valley-cost-total':'')}>{type==='ratio'?<span className={'sd-valley-ratio-badge sd-valley-tone-'+valleyRatioTone(value?.ratio)} title="Chi phí quảng cáo gồm phí / doanh số Pancake gốc">{label}</span>:type==='qc'&&onOpenCampaigns?<button type="button" className="sd-valley-campaign-open" onClick={onOpenCampaigns} title="Xem chi tiết chiến dịch" aria-label={"Xem chi tiết chiến dịch: "+label}>{label}</button>:label}</td>)}</>;
}
export function ValleyAdCostSummary({state,costs,rate,onOpenCampaigns,canOpenCampaigns}){
  const t=costs?.totals,p=state.progress;
  const updated=costs?new Date(costs.updatedAt).toLocaleString('vi-VN',{timeZone:'Asia/Bangkok'}):'';
  const status=state.status==='local-unconfigured'?'Nhập token Facebook Ads trên thiết bị này.':state.status==='idle'?'Chọn nhân viên để xem chi phí.':state.status==='warmed'?'Đã đồng bộ tài khoản; chọn nhân viên và lưu tên nhận diện camp.':state.status==='unconfigured'?'Lưu tên nhận diện camp và phí để tải báo cáo.':state.status==='future'?'Tháng chưa đến, chưa có báo cáo quảng cáo.':state.status==='loading'?(p?`Đã tải ${p.completed}/${p.total} tài khoản`:'Đang tải chi phí Facebook…')+(costs?' · Đang giữ số liệu trước đó':''):state.status==='error'?state.error+(costs?' · Đang hiển thị số liệu cũ ('+updated+')':''):costs?`Cập nhật ${updated} · ${costs.accountCount} tài khoản · ${costs.matchedCampaigns} camp`:'Chưa đủ dữ liệu để quy đổi chi phí.';
  return <section className="sd-valley-ad-summary" aria-label="Thống kê chi phí Facebook">
    <div className="sd-section-heading sd-valley-cost-heading"><h2>Chi phí quảng cáo</h2><div className="sd-valley-cost-actions"><button type="button" className="sd-secondary sd-valley-cost-retry" disabled={!canOpenCampaigns} onClick={onOpenCampaigns}>Chi tiết Camp</button><button type="button" className="sd-secondary sd-valley-cost-retry" disabled={state.status==='loading'||state.status==='idle'||state.status==='future'||state.status==='local-unconfigured'} onClick={state.retry}>{state.status==='error'?'Thử lại':'Đồng bộ'}</button></div></div>
    <p role="status" className={'sd-valley-cost-status'+(state.status==='error'?' is-error':'')}>{status}</p>
    {state.status==='loading'&&p&&<progress className="sd-valley-cost-progress" max={p.total} value={p.completed} aria-label={`Đã tải ${p.completed}/${p.total} tài khoản`}/>}
    <div className="sd-summary-stats sd-valley-cost-stats">
      <div className="sd-stats-header"><span>Chỉ số</span><span>THB</span><span>VND</span></div>
      <div className="sd-stats-row sd-stats-remaining sd-valley-stat-total">
        <span className="sd-stats-label" title="Tổng chi phí quảng cáo gồm phí">CPQC</span><strong className="sd-stats-thb">{baht(t?.total==null?null:t.total/rate)}</strong><strong className="sd-stats-vnd">{money(t?.total)}</strong>
      </div>
    </div>
    <div className={'sd-completion sd-valley-stat-ratio sd-valley-tone-'+valleyRatioTone(t?.ratio)} title="Chi phí quảng cáo gồm phí / doanh số Pancake gốc">
      <span>CP/DS</span><strong>{pct(t?.ratio)}</strong>
    </div>
  </section>;
}
