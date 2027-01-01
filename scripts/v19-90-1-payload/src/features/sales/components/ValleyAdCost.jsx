import './ValleyAdCost.css';
const nf=new Intl.NumberFormat('vi-VN',{maximumFractionDigits:0});
const feeFormat=new Intl.NumberFormat('vi-VN',{maximumFractionDigits:2});
const money=(n)=>Number.isFinite(n)?nf.format(n)+' đ':'—';
const baht=(n)=>Number.isFinite(n)?'฿'+nf.format(n):'—';
const pct=(n)=>Number.isFinite(n)?(n*100).toLocaleString('vi-VN',{minimumFractionDigits:2,maximumFractionDigits:2})+'%':'—';
export function ValleyAdCostCells({value,total=false}){
  const items=[['qc',money(value?.total)],['ratio',pct(value?.ratio)],['scale',money(value?.scale)],['test',money(value?.test)]];
  return <>{items.map(([type,label])=><td key={type} className={'sd-valley-cost-cell sd-valley-cost-'+type+(total?' sd-valley-cost-total':'')}>{label}</td>)}</>;
}
export function ValleyAdCostSummary({state,costs,rate}){
  const t=costs?.totals,p=state.progress;
  const updated=costs?new Date(costs.updatedAt).toLocaleString('vi-VN',{timeZone:'Asia/Bangkok'}):'';
  const status=state.status==='idle'?'Chọn nhân viên để xem chi phí.':state.status==='unconfigured'?'Lưu tên nhận diện camp và phí để tải báo cáo.':state.status==='future'?'Tháng chưa đến, chưa có báo cáo quảng cáo.':state.status==='loading'?(p?`Đã tải ${p.completed}/${p.total} tài khoản`:'Đang tải chi phí Facebook…')+(costs?' · Đang giữ số liệu trước đó':''):state.status==='error'?state.error+(costs?' · Đang hiển thị số liệu cũ ('+updated+')':''):costs?`Cập nhật ${updated} · ${costs.accountCount} tài khoản · ${costs.matchedCampaigns} camp`:'Chưa đủ dữ liệu để quy đổi chi phí.';
  return <section className="sd-valley-ad-summary" aria-label="Thống kê chi phí Facebook">
    <div className="sd-section-heading sd-valley-cost-heading"><h2>Chi phí quảng cáo</h2><button type="button" className="sd-secondary sd-valley-cost-retry" disabled={state.status==='loading'||state.status==='idle'||state.status==='future'} onClick={state.retry}>{state.status==='error'?'Thử lại':'Đồng bộ'}</button></div>
    <p role="status" className={'sd-valley-cost-status'+(state.status==='error'?' is-error':'')}>{status}</p>
    {state.status==='loading'&&p&&<progress className="sd-valley-cost-progress" max={p.total} value={p.completed} aria-label={`Đã tải ${p.completed}/${p.total} tài khoản`}/>}
    <div className="sd-summary-stats sd-valley-cost-stats">
      <div className="sd-stats-header"><span>Chỉ số</span><span>THB</span><span>VND</span></div>
      <div className="sd-stats-row sd-stats-remaining sd-valley-stat-total">
        <span className="sd-stats-label" title="Tổng chi phí quảng cáo gồm phí">CPQC</span><strong className="sd-stats-thb">{baht(t?.total==null?null:t.total/rate)}</strong><strong className="sd-stats-vnd">{money(t?.total)}</strong>
      </div>
      <div className="sd-stats-row sd-stats-daily sd-valley-stat-ratio">
        <span className="sd-stats-label" title="Tổng chi phí / doanh số Pancake gốc">CP/DS</span><strong className="sd-stats-vnd">{pct(t?.ratio)}</strong>
      </div>
    </div>
    <div className="sd-valley-cost-breakdown">
      <span>CP NHÂN <strong>{money(t?.scale)}</strong></span><span>CP TEST <strong>{money(t?.test)}</strong></span>
      <span>Chi phí gốc <strong>{money(t?.base)}</strong></span><span>Phí{costs?' ('+feeFormat.format(costs.feePercent)+'%)':''} <strong>{money(t?.fee)}</strong></span>
    </div>
    <p className="sd-valley-cost-note">CPQC gồm phí; CP NHÂN/TEST chưa phí. Tỷ lệ dựa trên doanh số Pancake gốc.</p>
  </section>;
}
