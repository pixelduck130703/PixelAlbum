import AnimatedNumber from '../../dashboard-shared/AnimatedNumber';
import { formatChartRevenue } from '../models/salesDashboardModel';
import { valleyRatioTone } from '../models/valleyAdCostModel';
import { salesChartHeightPercent } from '../models/salesChartGuides';

const shortWeekdays = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const WEEK_CHART_COLORS = ['#396BA5', '#0F8279', '#7154A6', '#AF672C', '#A34A6A', '#306C85'];
const vi = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 });
const number = value => value == null ? '—' : vi.format(value);
const thb = value => value == null ? '—' : `฿${number(value)}`;

// The day tracks and the spanning week headers share one responsive grid.
// Desktop can shrink all tracks; phone retains useful day widths for scrolling.
// A short week reserves only enough room for the compact 2-row header.
function chartGridStyle(weeks) {
  const days = weeks.reduce((sum, week) => sum + week.rows.length, 0);
  const columns = weeks.map(week => {
    const count = week.rows.length;
    const min = `max(var(--sd-chart-day-min), calc(var(--sd-chart-week-min) / ${count}))`;
    return `repeat(${count}, minmax(${min}, 1fr))`;
  }).join(' ');
  const minTracks = weeks.map(week => `max(calc(${week.rows.length} * var(--sd-chart-day-min)), var(--sd-chart-week-min))`).join(' + ') || '0px';
  return {
    gridTemplateColumns: columns || 'none',
    '--sd-chart-min-width': `calc(${minTracks} + ${Math.max(0, days - 1)} * var(--sd-chart-gap) + 2 * var(--sd-chart-padding))`,
  };
}

export default function SalesRevenueChart({ weekGroups, chartGuides, chartRef, chartVisible, futureForecastDays, canOpenOrders, openDayOrders, rankLabel, weeklyRankLabel, weeklyThb, today, valleyOnly=false, adCosts }) {
  const chartHeight = value => salesChartHeightPercent(value, chartGuides.scale);
  const gridStyle = chartGridStyle(weekGroups);
  const ratioFor = date => adCosts?.days?.get(date)?.ratio;
  const ratioText = date => Number.isFinite(ratioFor(date)) ? (ratioFor(date)*100).toLocaleString('vi-VN',{minimumFractionDigits:2,maximumFractionDigits:2})+'%' : '—';
  return (
    <section className="sd-panel sd-chart-panel" id="sd-chart">
        <div className="sd-section-heading"><div><h2>Biểu đồ doanh số</h2><p className="sd-detail-hint">Nhấn vào <strong>cột</strong> để xem chi tiết đơn hàng theo ngày.</p></div><span className="sd-chart-unit">฿</span></div>
        <div className="sd-chart-guides" aria-label="Đường tham chiếu biểu đồ (THB)">
          {chartGuides.averageThb !== null && <span className="sd-chart-guide-key"><i className="sd-chart-guide-swatch sd-chart-guide-average"/><span>Trung bình doanh số/ngày</span><strong>{thb(Math.round(chartGuides.averageThb))}</strong></span>}
          {chartGuides.neededThb !== null && <span className="sd-chart-guide-key sd-chart-guide-needed-value">{chartGuides.neededLineThb !== null && <i className="sd-chart-guide-swatch sd-chart-guide-needed"/>}<span>Mỗi ngày cần</span><strong>{thb(Math.round(chartGuides.neededThb))}</strong></span>}
          {valleyOnly && <span className="sd-chart-guide-key sd-valley-chart-legend"><strong>CP/DS</strong><i className="sd-valley-tone-green">&lt;21%</i><i className="sd-valley-tone-yellow">21–&lt;26%</i><i className="sd-valley-tone-red">26–&lt;30%</i><i className="sd-valley-tone-purple">≥30%</i></span>}
          {futureForecastDays > 0 && <span className="sd-chart-guide-key sd-chart-guide-planned">Cột có sọc: dự kiến</span>}
        </div>
        <p className="sd-mobile-only sd-mobile-chart-hint">Vuốt ngang để xem đủ các ngày trong tháng →</p>
        <div className="sd-chart-scroller" tabIndex={0} role="region" aria-label="Biểu đồ doanh số theo ngày">
          <div ref={chartRef} className={`sd-chart sd-chart-with-weeks${valleyOnly ? ' sd-valley-chart' : ''}${chartVisible ? ' sd-countup-chart-visible' : ''}`} style={gridStyle} aria-label={valleyOnly?"Biểu đồ doanh số theo ngày, tổng tuần và tỷ lệ CP/DS":"Biểu đồ doanh số theo ngày: tổng doanh số cả tuần (thứ Hai–Chủ Nhật) và hạng từng tuần; số đơn và xếp hạng hiển thị khi cột đủ cao"}>
            {weekGroups.map((week, weekIndex) => {
              const totalThb = weeklyThb(week);
              const hasForecast = week.hasForecast;
              const weeklyRank = weeklyRankLabel(week);
              return <div key={week.rows[0].date} className="sd-chart-week-summary"
                style={{ gridColumn: `${week.rows[0].day} / span ${week.rows.length}`, '--sd-chart-week-color': WEEK_CHART_COLORS[weekIndex % WEEK_CHART_COLORS.length] }}
                title={`Tuần ${weekIndex + 1} · ${week.startDate} – ${week.endDate} · Tổng cả tuần: ${thb(totalThb)}${week.pending ? ' (chưa đủ dữ liệu giáp tháng)' : hasForecast ? ' (gồm dự kiến)' : ''}`}>
                <div className="sd-chart-week-inner">
                  <div className="sd-chart-week-values">
                    <span className={`sd-chart-week-name${hasForecast ? ' sd-chart-week-has-forecast' : ''}`}>Tuần {weekIndex + 1}{hasForecast && <span className="sd-chart-week-forecast"> · Dự kiến</span>}</span>
                    <strong>{thb(totalThb)}</strong>
                  </div>
                  {!valleyOnly && <span className="sd-chart-week-rank" aria-label={`Hạng tuần: ${weeklyRank}`}
                    title="Hạng tuần theo doanh số gốc Pancake (thứ Hai–Chủ Nhật), không tính chỉnh tạm hoặc dự kiến">{weeklyRank}</span>}
                </div>
              </div>;
            })}
            {weekGroups.flatMap((week, weekIndex) => week.rows.map((r, dayIndex) => (
              <button type="button" key={r.date} onClick={() => openDayOrders(r.date)} disabled={!canOpenOrders}
                aria-label={`Xem đơn hàng ngày ${r.date}, ${thb(r.revenueThb)}, Số đơn: ${number(r.orders)}, Hạng: ${rankLabel(r.date)}${valleyOnly ? ' · CP/DS: '+ratioText(r.date) : ''}${r.temporaryForecast ? ', dự kiến' : ''}`}
                data-week-number={weekIndex + 1}
                className={`sd-bar-col ${dayIndex === 0 && weekIndex > 0 ? 'sd-bar-col-week-start' : ''}`}
                style={{ gridColumn: r.day, '--sd-chart-week-color': WEEK_CHART_COLORS[weekIndex % WEEK_CHART_COLORS.length] }}
                title={`Tuần ${weekIndex + 1} · ${r.date} (${shortWeekdays[r.weekday]}): ${thb(r.revenueThb)} · Số đơn: ${number(r.orders)} · Hạng: ${rankLabel(r.date)}${valleyOnly ? ' · CP/DS: '+ratioText(r.date) : ''}${r.temporaryForecast ? ' · Dự kiến' : ''}`}>
                <div className="sd-bar-space">
                  <div className={`sd-bar ${r.date === today ? 'sd-bar-current' : ''} ${r.temporaryForecast ? 'sd-bar-forecast' : ''}`}
                    style={{ '--sd-chart-week-color': WEEK_CHART_COLORS[weekIndex % WEEK_CHART_COLORS.length], '--sd-column-order': r.day - 1, height: `${r.recorded && r.revenueThb > 0 ? chartHeight(r.revenueThb) : 0}%` }}>
                    {r.recorded && <span className="sd-bar-label"><AnimatedNumber value={formatChartRevenue(r.revenueThb)} duration={1000}/></span>}
                    {r.recorded && r.revenueThb > 0 && <span className="sd-bar-stats-v1958" aria-hidden="true">
                      <span className="sd-bar-orders-v1958" title={`Số đơn: ${r.orders ?? 'Chưa có'}`}>{Number.isSafeInteger(r.orders) ? r.orders : '—'}</span>
                      <span className="sd-bar-rank-v1958" title="Hạng ngày theo doanh số gốc Pancake">{rankLabel(r.date)}</span>
                    </span>}
                  </div>
                </div>
                <small className="sd-chart-day"><span className="sd-chart-day-number">{r.day}</span><span className="sd-chart-weekday">{shortWeekdays[r.weekday]}</span></small>
                {valleyOnly && <span className={'sd-valley-chart-ratio sd-valley-tone-'+valleyRatioTone(ratioFor(r.date))} title={'CP/DS: '+ratioText(r.date)}><span className="sd-valley-chart-ratio-full">{ratioText(r.date)}</span><span className="sd-valley-chart-ratio-short" aria-hidden="true">{Number.isFinite(ratioFor(r.date))?Math.floor(Math.round(ratioFor(r.date)*10000)/100)+'%':'—'}</span></span>}
              </button>
            )))}
            <div className="sd-chart-reference-overlay" aria-hidden="true">
              {chartGuides.averageThb !== null && <div className="sd-chart-reference-line sd-chart-reference-average" style={{ bottom: `${chartHeight(chartGuides.averageThb)}%` }} />}
              {chartGuides.neededLineThb !== null && <div className="sd-chart-reference-line sd-chart-reference-needed" style={{ bottom: `${chartHeight(chartGuides.neededLineThb)}%` }} />}
            </div>
          </div>
        </div>
      </section>
  );
}
