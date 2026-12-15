import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './DashboardErrorDialog.css';

/** V19.55: Một hộp thoại tập trung cho lỗi đồng bộ Dashboard.
 * - Cùng một lỗi chỉ tự bật một lần, không bật lại mỗi phút khi auto-refresh.
 * - Thử lại dùng chính hàm đồng bộ của trang, không giả định dữ liệu đã thành công.
 * - Không che các cảnh báo về độ đầy đủ/tính chính xác của số liệu.
 */
export default function DashboardErrorDialog({ errors = [], onRetry, busy = false, title = 'Không thể tải dữ liệu' }) {
  const messages = useMemo(() => [...new Set((Array.isArray(errors) ? errors : [errors])
    .map((s) => typeof s === 'string' ? s.trim() : '')
    .filter(Boolean))], [errors]);
  const fingerprint = messages.join('\u241e');
  const [visibleKey, setVisibleKey] = useState('');
  const seenRef = useRef(new Set());
  const retryButtonRef = useRef(null);
  const shown = Boolean(fingerprint && visibleKey === fingerprint);

  useEffect(() => {
    if (!fingerprint) {
      setVisibleKey('');
      return;
    }
    if (seenRef.current.has(fingerprint)) return;
    seenRef.current.add(fingerprint);
    setVisibleKey(fingerprint);
  }, [fingerprint]);

  useEffect(() => {
    if (!shown) return undefined;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    retryButtonRef.current?.focus();
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setVisibleKey('');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [shown]);

  if (!shown || typeof document === 'undefined') return null;
  return createPortal(
    <div className="sd-error-dialog-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setVisibleKey(''); }}>
      <section className="sd-error-dialog-card" role="alertdialog" aria-modal="true" aria-labelledby="sd-error-dialog-heading" aria-describedby="sd-error-dialog-description">
        <div className="sd-error-dialog-symbol" aria-hidden="true">!</div>
        <div className="sd-error-dialog-heading" id="sd-error-dialog-heading">{title}</div>
        <p className="sd-error-dialog-description" id="sd-error-dialog-description">
          Dữ liệu có thể chưa được cập nhật. Vui lòng kiểm tra kết nối rồi nhấn Thử lại.
        </p>
        <ul className="sd-error-dialog-list">
          {messages.map((msg, index) => <li key={`${index}-${msg}`}>{msg}</li>)}
        </ul>
        <div className="sd-error-dialog-actions">
          <button ref={retryButtonRef} type="button" className="sd-error-dialog-retry" onClick={() => { if (typeof onRetry === 'function') onRetry(); }} disabled={busy}>
            {busy ? 'Đang kết nối…' : '↻ Thử lại'}
          </button>
          <button type="button" className="sd-error-dialog-close" onClick={() => setVisibleKey('')}>Đóng</button>
        </div>
      </section>
    </div>,
    document.body,
  );
}
