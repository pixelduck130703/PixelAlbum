import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { RefreshCw } from 'lucide-react';
import { getUpdateAction, isUpdateVisible, SNOOZE_INTERVAL, watchAppVersion } from './versionWatcher.js';
import './AppUpdateNotice.css';

/* global __PIXELALBUM_BUILD_ID__ */
const currentBuildId = typeof __PIXELALBUM_BUILD_ID__ === 'string' ? __PIXELALBUM_BUILD_ID__ : null;

export function UpdateNoticeCard({ busy = false, hasDraft = false, confirming = false, onLater, onUpdate, onCancel }) {
  return (
    <aside className="pa-update-card" aria-label="Cập nhật PixelAlbum">
      <div className="pa-update-header">
        <span className="pa-update-icon"><RefreshCw size={21} aria-hidden="true" /></span>
        <div role="status" aria-live="polite">
          <strong>Đã có phiên bản mới!</strong>
          <p>{busy
            ? 'Đợi xử lý video hoàn tất để cập nhật.'
            : confirming
              ? 'Tải lại sẽ mất tư liệu và kết quả chưa lưu. Bạn có muốn tiếp tục không?'
              : hasDraft
                ? 'Hãy lưu video và tư liệu trước khi cập nhật.'
                : 'Tải lại trang để sử dụng bản mới nhất.'}</p>
        </div>
      </div>
      <div className="pa-update-actions">
        <button type="button" className="pa-update-later" onClick={confirming ? onCancel : onLater}>
          {confirming ? 'Quay lại' : 'Để sau'}
        </button>
        <button type="button" className="pa-update-now" disabled={busy} onClick={onUpdate}>
          {confirming ? 'Vẫn tải lại' : 'Cập nhật ngay'}
        </button>
      </div>
    </aside>
  );
}

export default function AppUpdateNotice({ guard, routeKey }) {
  const monitorRef = useRef(null);
  const [latest, setLatest] = useState(null);
  const [snooze, setSnooze] = useState(null);
  const [confirmBuild, setConfirmBuild] = useState(null);
  useEffect(() => {
    if (!import.meta.env.PROD || !currentBuildId) return undefined;
    const stop = watchAppVersion({ currentBuildId, onVersion: (manifest, checkedAt) => {
      setLatest(manifest ? { manifest, checkedAt } : null);
    } });
    monitorRef.current = stop;
    return () => { monitorRef.current = null; stop(); };
  }, []);
  // A route change rechecks without reinstalling the watcher or clearing snooze.
  useEffect(() => { monitorRef.current?.checkNow?.(); }, [routeKey]);
  if (!isUpdateVisible(latest?.manifest, snooze, latest?.checkedAt)) return null;
  const buildId = latest.manifest.buildId;
  const busy = guard?.busy === true;
  const hasDraft = guard?.hasDraft === true;
  const confirming = hasDraft && confirmBuild === buildId && !busy;
  function later() {
    setSnooze({ buildId, until: Date.now() + SNOOZE_INTERVAL });
    setConfirmBuild(null);
  }
  function update() {
    const action = getUpdateAction(guard, confirming);
    if (action === 'wait') return;
    if (action === 'confirm') { setConfirmBuild(buildId); return; }
    // Reload only after an explicit click; no automatic navigation or writes.
    window.location.reload();
  }
  // Portal avoids route-level stacking contexts, clipped layouts and page modals.
  if (typeof document === 'undefined' || !document.body) return null;
  return createPortal(<UpdateNoticeCard busy={busy} hasDraft={hasDraft} confirming={confirming}
    onLater={later} onUpdate={update} onCancel={() => setConfirmBuild(null)} />, document.body);
}
