import {useMemo} from 'react';
import {hourlyOrderStats} from '../models/hourlyOrderModel.js';

const money = new Intl.NumberFormat('vi-VN',{maximumFractionDigits:2});
const short = new Intl.NumberFormat('vi-VN',{maximumFractionDigits:1});
const compact = value => {
  const abs = Math.abs(value);
  return abs >= 1e6 ? short.format(value/1e6)+'M' : abs >= 1000 ? short.format(value/1000)+'K' : money.format(value);
};
const hourText = hour => String(hour).padStart(2,'0')+'h';
const amountText = bucket => bucket.count && bucket.count === bucket.missing ? 'Chưa có giá trị' : '฿'+money.format(bucket.amount)+(bucket.missing?'*':'');

export default function HourlyOrderChart({orders,selectedHour,onSelect,truncated}) {
  const stats = useMemo(()=>hourlyOrderStats(orders),[orders]);
  const selected = selectedHour === null ? null : stats.hours[selectedHour];
  return <section className="sd-hourly-chart" id="sd-hourly-orders-chart" aria-label="Biểu đồ giá trị đơn theo giờ">
    <div className="sd-hourly-heading">
      <div><h4>Doanh số theo giờ <small>(THB)</small></h4><p>Giá trị đơn chi tiết · Giờ tạo Bangkok</p></div>
      {selected && <button type="button" className="sd-hourly-reset" onClick={()=>onSelect(null)}>Tất cả giờ</button>}
    </div>
    <div className="sd-hourly-scroll" tabIndex={0} aria-label="24 giờ trong ngày">
      <div className="sd-hourly-grid" style={{'--hour-zero':stats.zero+'%'}}>
        {stats.hours.map(bucket=>{
          const {hour,count,amount,missing,top,height}=bucket;
          const label=hourText(hour)+' · '+money.format(count)+' đơn · '+amountText(bucket);
          return <button key={hour} type="button" className="sd-hourly-column" data-hour={hour}
            aria-label={label} title={label} aria-pressed={selectedHour===hour}
            onClick={()=>onSelect(selectedHour===hour?null:hour)}>
            <span className="sd-hourly-plot">
              <span className="sd-hourly-baseline"/>
              {count>0 && amount!==0 && <span className="sd-hourly-bar" style={{top:top+'%',height:height+'%'}}>
                {height>=14 && <span className="sd-hourly-order-count">{count}</span>}
              </span>}
              {count>0 && <span className="sd-hourly-value" style={{top:Math.max(0,amount<0?stats.zero:top)+'%'}}>{count===missing?'—':compact(amount)+(missing?'*':'')}</span>}
            </span>
            <span className="sd-hourly-hour">{hourText(hour)}</span>
            <span className="sd-hourly-count">{count>0 && (height<14 || amount===0)?count+' đơn':'\u00a0'}</span>
          </button>;
        })}
      </div>
    </div>
    <div className="sd-hourly-foot" aria-live="polite">
      {selected ? <strong>{hourText(selected.hour)} – {String(selected.hour).padStart(2,'0')}:59 · {selected.count} đơn · {amountText(selected)}</strong> : <span>Bấm cột giờ để lọc đơn hàng bên dưới.</span>}
      {stats.missing>0 && <span>* Có {stats.missing} đơn thiếu giá trị; chỉ cộng phần đã biết.</span>}
      {stats.unknownTime>0 && <span>{stats.unknownTime} đơn thiếu giờ tạo, không được tính vào cột.</span>}
      {truncated && <span>Danh sách Pancake chưa đầy đủ; biểu đồ chỉ tính các đơn đã tải.</span>}
    </div>
  </section>;
}
