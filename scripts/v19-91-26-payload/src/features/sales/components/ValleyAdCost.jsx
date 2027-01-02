import './ValleyAdCost.css';
import {valleyRatioTone,valleyClosingRate} from '../models/valleyAdCostModel';
const nf=new Intl.NumberFormat('vi-VN',{maximumFractionDigits:0});
const count=new Intl.NumberFormat('vi-VN',{maximumFractionDigits:2});
const money=(n)=>Number.isFinite(n)?nf.format(n)+' đ':'—';
const baht=(n)=>Number.isFinite(n)?'฿'+nf.format(n):'—';
const pct=(n)=>Number.isFinite(n)?(n*100).toLocaleString('vi-VN',{minimumFractionDigits:2,maximumFractionDigits:2})+'%':'—';
export function ValleyAdCostCells({value,total=false}){
  const items=[['scale',money(value?.scale)],['test',money(value?.test)],['qc',money(value?.total)],['data',Number.isFinite(value?.data)?count.format(value.data):'—']];
  return <>{items.map(([type,label])=><td key={type} className={'sd-valley-cost-cell sd-valley-cost-'+type+(total?' sd-valley-cost-total':'')} title={type==='data'?'Lượt bắt đầu cuộc trò chuyện + bình luận bài viết. Dấu —: chưa có dữ liệu đầy đủ.':undefined}>{label}</td>)}</>;
}
export function ValleyClosingRateCell({orders,data,total=false}){
  return <td className={'sd-valley-cost-cell sd-valley-cost-tlc'+(total?' sd-valley-cost-total':'')} title="Tỷ lệ chốt = số đơn Pancake / DATA × 100%. Dấu —: DATA bằng 0 hoặc thiếu số liệu.">{pct(valleyClosingRate(orders,data))}</td>;
}
export function ValleyAdRatioCell({value,total=false}){
  return <td className={'sd-valley-cost-cell sd-valley-cost-ratio'+(total?' sd-valley-cost-total':'')}><span className={'sd-valley-ratio-badge sd-valley-tone-'+valleyRatioTone(value?.ratio)} title="Chi phí quảng cáo gồm phí / doanh số Pancake gốc">{pct(value?.ratio)}</span></td>;
}
export function ValleyAdCostSync({state}){
  return <button type="button" className="sd-secondary sd-valley-cost-retry" title="Đồng bộ chi phí quảng cáo Facebook" disabled={state.status==='loading'||state.status==='idle'||state.status==='future'||state.status==='local-unconfigured'} onClick={state.retry}>{state.status==='error'?'Thử lại':'Đồng bộ'}</button>;
}
export function ValleyAdCostStatus({state,costs}){
  const p=state.progress;
  const updated=costs?new Date(costs.updatedAt).toLocaleString('vi-VN',{timeZone:'Asia/Bangkok'}):'';
  const status=state.status==='local-unconfigured'?'Nhập token Facebook Ads trên thiết bị này.':state.status==='idle'?'Chọn nhân viên để xem chi phí.':state.status==='warmed'?'Đã đồng bộ tài khoản; chọn nhân viên và lưu tên nhận diện camp.':state.status==='unconfigured'?'Lưu tên nhận diện camp và phí để tải báo cáo.':state.status==='future'?'Tháng chưa đến, chưa có báo cáo quảng cáo.':state.status==='loading'?(p?`Đã tải ${p.completed}/${p.total} tài khoản`:'Đang tải chi phí Facebook…')+(costs?' · Đang giữ số liệu trước đó':''):state.status==='error'?state.error+(costs?' · Đang hiển thị số liệu cũ ('+updated+')':''):costs?`Cập nhật ${updated} · ${costs.accountCount} tài khoản · ${costs.matchedCampaigns} camp`:'Chưa đủ dữ liệu để quy đổi chi phí.';
  return <div className="sd-valley-cost-feedback" aria-label="Trạng thái đồng bộ chi phí quảng cáo">
    <p role="status" className={'sd-valley-cost-status'+(state.status==='error'?' is-error':'')}>{status}{state.report?.settingsOffline&&' · Đang dùng thiết lập dự phòng'}</p>
    {state.status==='loading'&&p&&<progress className="sd-valley-cost-progress" max={p.total} value={p.completed} aria-label={`Đã tải ${p.completed}/${p.total} tài khoản`}/>}
  </div>;
}
export function ValleyAdCostSummaryRow({costs,rate}){
  const t=costs?.totals;
  return <div className="sd-stats-row sd-stats-remaining sd-valley-stat-total">
    <span className="sd-stats-label" title="Tổng chi phí quảng cáo gồm phí">CPQC</span><strong className="sd-stats-thb">{baht(t?.total==null?null:t.total/rate)}</strong><strong className="sd-stats-vnd">{money(t?.total)}</strong>
  </div>;
}
export function ValleyAdCostRatio({costs}){
  const t=costs?.totals;
  return <div className={'sd-completion sd-valley-stat-ratio sd-valley-tone-'+valleyRatioTone(t?.ratio)} title="Chi phí quảng cáo gồm phí / doanh số Pancake gốc">
    <span>CP/DS</span><strong>{pct(t?.ratio)}</strong>
  </div>;
}
