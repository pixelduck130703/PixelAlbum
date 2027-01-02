import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import './DashboardLoadingNotice.css';

// Only an unfinished foreground scope (initial load, changed filter or manual
// refresh) may show the notice. The periodic refresh does not change scope.
export function useForegroundLoading(pending, foregroundKey) {
  const [settledKey, setSettledKey] = useState(null);
  useEffect(() => {
    if (!pending) setSettledKey(foregroundKey);
  }, [pending, foregroundKey]);
  return Boolean(pending && settledKey !== foregroundKey);
}

// A non-modal live status: it never steals focus or blocks exiting the page.
// Errors and version-update prompts keep their existing, higher priority.
export default function DashboardLoadingNotice({ active }) {
  if (!active || typeof document === 'undefined') return null;
  return createPortal(
    <div className="sd-loading-backdrop">
      <section className="sd-loading-card" role="status" aria-live="polite" aria-atomic="true">
        <div className="sd-loading-spinner" aria-hidden="true"/>
        <h2 className="sd-loading-title">ĐANG TẢI DỮ LIỆU</h2>
        <p className="sd-loading-description">Đang đồng bộ doanh số từ Pancake POS.<br/>Vui lòng chờ trong giây lát...</p>
        <div className="sd-loading-progress" aria-hidden="true"><span/></div>
      </section>
    </div>,
    document.body,
  );
}
