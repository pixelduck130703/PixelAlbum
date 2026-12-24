import { useId } from 'react';

// Presentation only. The parent retains the existing live/fallback rate,
// validation, storage and conversion logic.
export default function SalesRateField({
  selectedRateMode, setSelectedRateMode, customRateInput, setCustomRateInput,
  hasCustomRate, onlineRateOffline, hasLiveRate, exchange,
}) {
  const id = useId();
  const statusId = id + '-status';
  const custom = selectedRateMode === 'custom';
  let status = null;
  if (custom && !hasCustomRate) {
    status = { short: 'Tạm 750', message: 'Nhập tỷ giá lớn hơn 0; tạm tính 750.' };
  } else if (onlineRateOffline) {
    status = { short: 'Tạm 750', message: exchange?.unavailable
      ? 'Mất kết nối tỉ giá · đang tạm tính 750' : 'Đang tải tỉ giá · tạm tính 750' };
  } else if (selectedRateMode === 'online' && hasLiveRate && exchange?.stale) {
    status = { short: 'Tỉ giá cũ', message: 'Đang dùng tỉ giá cũ đã lưu' };
  }
  return <div className="sd-field sd-rate-group">
    <div className="sd-rate-heading">
      <label htmlFor={id}>TỈ GIÁ (VND/THB)</label>
      {status && <small className="sd-fx-inline-status" id={statusId} role="status" title={status.message} aria-label={status.message}>{status.short}</small>}
    </div>
    <div className={`sd-rate-controls${custom ? ' is-custom' : ''}`}>
      <select id={id} aria-label="Chọn tỉ giá quy đổi" aria-describedby={status ? statusId : undefined}
        value={selectedRateMode} onChange={event => setSelectedRateMode(event.target.value)}>
        <option value="750">750</option><option value="780">780</option>
        <option value="online">Trực tuyến</option><option value="custom">Tự nhập</option>
      </select>
      {custom && <input className="sd-custom-rate-input" type="number" inputMode="decimal"
        min="1" max="1000000" step="0.01" aria-label="Nhập tỷ giá VND cho một THB"
        aria-invalid={!hasCustomRate} aria-describedby={status ? statusId : undefined}
        placeholder="750" value={customRateInput} onChange={event => setCustomRateInput(event.target.value)} />}
    </div>
  </div>;
}
