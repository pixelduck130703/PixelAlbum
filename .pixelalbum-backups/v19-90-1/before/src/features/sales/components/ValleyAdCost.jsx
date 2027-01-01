import './ValleyAdCost.css';
const nf=new Intl.NumberFormat('vi-VN',{maximumFractionDigits:0});
const feeFormat=new Intl.NumberFormat('vi-VN',{maximumFractionDigits:2});
const money=(n)=>Number.isFinite(n)?nf.format(n)+' đ':'—';
const baht=(n)=>Number.isFinite(n)?'฿'+nf.format(n):'—';
const pct=(n)=>Number.isFinite(n)?(n*100).toLocaleString('vi-VN',{minimumFractionDigits:2,maximumFractionDigits:2})+'%':'—';
export function ValleyAdCostCell({value,total=false}){
  return <td className={'sd-valley-cost-cell'+(total?' sd-valley-cost-total':'')}>
    <strong>{money(value?.total)}</strong>
    <small title="Tổng chi phí gồm phí / doanh số Pancake gốc">{pct(value?.ratio)}</small>
  </td>;
}
export function ValleyAdCostSummary({state,costs,rate}){
  const t=costs?.totals;
  const status=state.status==='idle'?'Chọn nhân viên để xem chi phí.':state.status==='unconfigured'?'Lưu tên nhận diện camp và phí để tải báo cáo.':state.status==='future'?'Tháng chưa đến, chưa có báo cáo quảng cáo.':state.status==='loading'?'Đang tải chi phí Facebook…':state.status==='error'?state.error:costs?`Cập nhật ${new Date(costs.updatedAt).toLocaleString('vi-VN',{timeZone:'Asia/Bangkok'})} · ${costs.accountCount} tài khoản · ${costs.matchedCampaigns} camp có chi phí`:'Chưa đủ dữ liệu để quy đổi chi phí.';
  const items=[['Chi phí Facebook',t?.base],['Camp Test',t?.test],['Camp Nhân',t?.scale],[`Phí${costs?' ('+feeFormat.format(costs.feePercent)+'%)':''}`,t?.fee],['Tổng chi phí',t?.total]];
  return <section className="sd-valley-ad-summary" aria-label="Thống kê chi phí Facebook">
    <div className="sd-valley-cost-heading"><h3>Chi phí quảng cáo</h3><button type="button" className="sd-secondary sd-valley-cost-retry" disabled={state.status==='loading'||state.status==='idle'||state.status==='future'} onClick={state.retry}>{state.status==='error'?'Thử lại':'Đồng bộ'}</button></div>
    <p role="status" className={'sd-valley-cost-status'+(state.status==='error'?' is-error':'')}>{status}</p>
    <div className="sd-valley-cost-stats">
      <div className="sd-valley-cost-stat sd-valley-cost-stat-head"><span>Chỉ số</span><span>THB</span><span>VND</span></div>
      {items.map(([label,value],index)=><div className={'sd-valley-cost-stat'+(index===4?' is-total':index===1||index===2?' is-sub':'')} key={label}><span>{label}</span><b>{baht(value==null?null:value/rate)}</b><strong>{money(value)}</strong></div>)}
      <div className="sd-valley-cost-stat is-ratio"><span>Tỷ lệ chi phí / doanh số</span><strong>{pct(t?.ratio)}</strong></div>
    </div>
    <p className="sd-valley-cost-note">Phí theo thiết lập hiện tại; tỷ lệ dựa trên doanh số Pancake gốc, không tính chỉnh tạm. Test/Nhân chưa gồm phí.</p>
  </section>;
}
