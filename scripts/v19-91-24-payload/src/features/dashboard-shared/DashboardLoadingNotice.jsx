import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import './DashboardLoadingNotice.css';

// A foreground load is only new until it settles. Background refresh, goals,
// settings and exchange-rate requests never create a new foreground scope.
export function useForegroundLoading(pending, foregroundKey) {
  const [settledKey, setSettledKey] = useState(null);
  useEffect(() => {
    if (!pending) setSettledKey(foregroundKey);
  }, [pending, foregroundKey]);
  return Boolean(pending && settledKey !== foregroundKey);
}

export const DASHBOARD_NOTICE_DELAY=1500;
// Quiet, delayed status: no dimming/blur or overlay over the current report.
export default function DashboardLoadingNotice({ active }) {
  const [visible,setVisible]=useState(false);
  useEffect(()=>{
    setVisible(false);
    if(!active)return;
    const timer=setTimeout(()=>setVisible(true),DASHBOARD_NOTICE_DELAY);
    return()=>clearTimeout(timer);
  },[active]);
  if (!active || !visible || typeof document === 'undefined') return null;
  return createPortal(
    <section className="sd-loading-card" role="status" aria-live="polite" aria-atomic="true">
      <span className="sd-loading-spinner" aria-hidden="true"/>
      <span>Đang đồng bộ Pancake POS…</span>
    </section>,
    document.body,
  );
}
