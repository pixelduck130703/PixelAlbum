import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './ReportPeriodPicker.css';

// Mọi giá trị ngày dùng YYYY-MM-DD, chỉ hiển thị DD/MM/YYYY.
const MIN_DATE = '2000-01-01';
const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const pad = (n) => String(n).padStart(2, '0');
const parseIso = (iso) => new Date(`${iso}T00:00:00.000Z`);
const toIso = (date) => date.toISOString().slice(0, 10);
const formatDate = (iso) => /^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '';
const monthTitle = (month) => `Th ${Number(month.slice(5, 7))} ${month.slice(0, 4)}`;

function isValidDate(iso, today) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) return false;
  const date = parseIso(iso);
  return Number.isFinite(date.getTime()) && toIso(date) === iso && iso >= MIN_DATE && iso <= today;
}
function parseInputDate(input, today) {
  const match = String(input).trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!match) return '';
  const iso = `${match[3]}-${pad(match[2])}-${pad(match[1])}`;
  return isValidDate(iso, today) ? iso : '';
}
function nextMonth(month, offset) {
  const [year, n] = month.split('-').map(Number);
  const date = new Date(Date.UTC(year, n - 1 + offset, 1));
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}`;
}
function calendarDays(month) {
  const [year, n] = month.split('-').map(Number);
  const first = new Date(Date.UTC(year, n - 1, 1));
  const offset = (first.getUTCDay() + 6) % 7; // Tuần bắt đầu thứ Hai
  const base = Date.UTC(year, n - 1, 1 - offset);
  return Array.from({ length: 42 }, (_, index) => {
    const iso = toIso(new Date(base + index * 86400000));
    return { iso, day: Number(iso.slice(8)), inMonth: iso.slice(0, 7) === month };
  });
}
function intervalError(start, end, mode, today) {
  if (!isValidDate(start, today)) return 'Chọn ngày hợp lệ, không vượt quá hôm nay.';
  if (mode === 'single') return '';
  if (!isValidDate(end, today)) return 'Chọn đủ ngày bắt đầu và ngày kết thúc.';
  if (start > end) return 'Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.';
  if ((parseIso(end) - parseIso(start)) / 86400000 >= 366) return 'Chỉ chọn khoảng thời gian tối đa 366 ngày.';
  return '';
}

function MonthGrid({ month, start, end, mode, today, onPick }) {
  const days = calendarDays(month);
  return <section className="rp-calendar-month" aria-label={`Lịch tháng ${monthTitle(month)}`}>
    <div className="rp-month-title">{monthTitle(month)}</div>
    <div className="rp-weekday-row">{WEEKDAYS.map((d) => <span key={d}>{d}</span>)}</div>
    <div className="rp-calendar-grid">{days.map(({ iso, day, inMonth }) => {
      const disabled = iso < MIN_DATE || iso > today || !inMonth;
      const inRange = inMonth && mode === 'range' && Boolean(end && start && iso > start && iso < end);
      const selected = inMonth && (iso === start || (mode === 'range' && iso === end));
      return <button type="button" key={iso} disabled={disabled}
        className={`rp-date${inMonth ? '' : ' rp-outside'}${selected ? ' rp-selected' : ''}${inRange ? ' rp-in-range' : ''}${iso === today ? ' rp-today' : ''}`}
        aria-label={`${formatDate(iso)}${selected ? ' (đã chọn)' : ''}`} aria-pressed={selected}
        onClick={() => onPick(iso)}>{day}</button>;
    })}</div>
  </section>;
}

function DateSelectionDialog({ mode, today, start, end, onClose, onApply }) {
  const dateStart = isValidDate(start, today) ? start : today;
  const dateEnd = isValidDate(end, today) ? end : dateStart;
  const [startText, setStartText] = useState(formatDate(dateStart));
  const [endText, setEndText] = useState(formatDate(dateEnd));
  const [baseMonth, setBaseMonth] = useState(() => {
    const startMonth = dateStart.slice(0, 7);
    const currentMonth = today.slice(0, 7);
    // Với khoảng ngày hiện tại, ưu tiên hiển thị tháng trước + tháng này.
    return mode === 'range' && startMonth >= currentMonth ? nextMonth(currentMonth, -1) : startMonth;
  });
  const closeRef = useRef(null);
  const startIso = parseInputDate(startText, today);
  const endIso = mode === 'single' ? startIso : parseInputDate(endText, today);
  const error = intervalError(startIso, endIso, mode, today);

  useEffect(() => {
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    // Tập trung vào nút đóng để không bật bàn phím trên mobile.
    closeRef.current?.focus({ preventScroll: true });
    function escape(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation?.();
        onClose();
      }
    }
    window.addEventListener('keydown', escape, true);
    return () => {
      document.body.style.overflow = oldOverflow;
      window.removeEventListener('keydown', escape, true);
    };
  }, [onClose]);

  const pick = (iso) => {
    if (mode === 'single') { setStartText(formatDate(iso)); return; }
    if (!startIso || (startIso && endIso)) {
      setStartText(formatDate(iso));
      setEndText('');
    } else if (iso < startIso) {
      setEndText(formatDate(startIso));
      setStartText(formatDate(iso));
    } else {
      setEndText(formatDate(iso));
    }
  };
  const firstMonth = baseMonth;
  const secondMonth = nextMonth(baseMonth, 1);
  const canPrevious = firstMonth > '2000-01';
  const lastLeftMonth = mode === 'single' ? today.slice(0, 7) : nextMonth(today.slice(0, 7), -1);
  const canNext = firstMonth < lastLeftMonth;
  const shiftVisible = (offset) => setBaseMonth((current) => {
    const candidate = nextMonth(current, offset);
    return candidate < '2000-01' ? '2000-01' : candidate > lastLeftMonth ? lastLeftMonth : candidate;
  });
  return createPortal(<div className="rp-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="rp-dialog" role="dialog" aria-modal="true" aria-label={mode === 'single' ? 'Chọn một ngày' : 'Chọn khoảng ngày'}>
      <div className="rp-dialog-top">
        <div className="rp-dates-row">
          <label className="rp-top-date"><span>{mode === 'single' ? 'CHỌN NGÀY' : 'TỪ NGÀY'}</span><input type="text" inputMode="numeric" aria-label={mode === 'single' ? 'Ngày cần xem, định dạng ngày tháng năm' : 'Ngày bắt đầu, định dạng ngày tháng năm'} value={startText} placeholder="DD/MM/YYYY" onChange={e => setStartText(e.target.value)} /></label>
          {mode === 'range' && <><span className="rp-dates-arrow" aria-hidden="true">→</span><label className="rp-top-date"><span>ĐẾN NGÀY</span><input type="text" inputMode="numeric" aria-label="Ngày kết thúc, định dạng ngày tháng năm" value={endText} placeholder="DD/MM/YYYY" onChange={e => setEndText(e.target.value)} /></label></>}
        </div>
        <button ref={closeRef} className="rp-close" type="button" aria-label="Đóng lịch" onClick={onClose}>×</button>
      </div>
      <div className="rp-navigation">
        <button type="button" aria-label="Năm trước" disabled={!canPrevious} onClick={() => shiftVisible(-12)}>«</button>
        <button type="button" aria-label="Lùi một tháng" disabled={!canPrevious} onClick={() => shiftVisible(-1)}>‹</button>
        <div className="rp-nav-spacer"/>
        <button type="button" aria-label="Tiến một tháng" disabled={!canNext} onClick={() => shiftVisible(1)}>›</button>
        <button type="button" aria-label="Năm sau" disabled={!canNext} onClick={() => shiftVisible(12)}>»</button>
      </div>
      <div className={`rp-months${mode === 'single' ? ' rp-months-single' : ''}`}>
        <MonthGrid month={firstMonth} start={startIso} end={endIso} mode={mode} today={today} onPick={pick}/>
        {mode === 'range' && <MonthGrid month={secondMonth} start={startIso} end={endIso} mode={mode} today={today} onPick={pick}/>}</div>
      <div className="rp-dialog-bottom">
        <span className={`rp-error${error ? ' rp-error-visible' : ''}`} role="status">{error || (mode === 'single' ? 'Chọn 1 ngày bất kỳ.' : 'Chọn ngày bắt đầu và ngày kết thúc.')}</span>
        <button type="button" className="rp-cancel" onClick={onClose}>Đóng</button>
        <button type="button" className="rp-apply" disabled={Boolean(error)} onClick={() => onApply(startIso, endIso)}>Áp dụng</button>
      </div>
    </div>
  </div>, document.body);
}

/** Dùng chung Marketing, Sale, bảng xếp hạng và Cơ sở. */
export default function ReportPeriodPicker({ value, onChange, start, end, onDatesChange, today, options, fieldClass = 'sd-field' }) {
  const [mode, setMode] = useState(null);
  const id = useId();
  const open = (selected) => setMode(selected === 'single' ? 'single' : 'range');
  const close = () => setMode(null);
  const apply = (from, to) => {
    onDatesChange(from, to);
    onChange(mode === 'single' ? 'single' : 'custom');
    close();
  };
  return <div className={`${fieldClass} rp-field`}>
    <label htmlFor={id}>THỜI GIAN</label>
    <select id={id} aria-label="Thời gian thống kê" value={value} onChange={(e) => {
      const selected = e.target.value;
      if (selected === 'single' || selected === 'custom') open(selected);
      else onChange(selected);
    }}>
      {options.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select>
    {(value === 'single' || value === 'custom') && <button type="button" className="rp-edit-date" onClick={() => open(value)} aria-label="Mở lịch sửa ngày đã chọn">
      <span aria-hidden="true">▦</span> {value === 'single' ? formatDate(start) : `${formatDate(start)} → ${formatDate(end)}`}
    </button>}
    {mode && <DateSelectionDialog mode={mode} today={today} start={start} end={end} onClose={close} onApply={apply} />}
  </div>;
}
