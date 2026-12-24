import { RefreshCw } from 'lucide-react';

export default function TargetOfflineNotice({ cached }) {
  return <div className="sd-target-offline-note" role="status">
    <RefreshCw size={16} aria-hidden="true"/>
    <span><strong>Đang đồng bộ mục tiêu.</strong> {cached ? 'Đang xem dữ liệu mục tiêu đã tải trước đó. ' : ''}Dữ liệu sẽ tự cập nhật khi kết nối sẵn sàng. Doanh số Pancake vẫn đồng bộ độc lập.</span>
  </div>;
}
