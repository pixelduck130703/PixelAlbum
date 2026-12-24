import { useSyncExternalStore } from 'react';
import { backendWakeup } from '../services/api';

export default function BackendWakeNotice() {
  const warming = useSyncExternalStore(backendWakeup.subscribe, backendWakeup.getSnapshot, () => false);
  if (!warming) return null;
  return <div role="status" style={{
    position: 'fixed', zIndex: 9999, bottom: 'max(12px, env(safe-area-inset-bottom))',
    left: '50%', transform: 'translateX(-50%)', width: 'max-content', maxWidth: 'calc(100% - 32px)',
    boxSizing: 'border-box', padding: '10px 16px', background: '#e8f4ff', color: '#174c77',
    border: '1px solid #bcd9ec', borderRadius: 16, boxShadow: '0 4px 20px #173a6222',
    fontSize: 13, fontWeight: 600, textAlign: 'center', pointerEvents: 'none',
  }}>Đang kết nối máy chủ… Dữ liệu sẽ tự tải khi sẵn sàng.</div>;
}
