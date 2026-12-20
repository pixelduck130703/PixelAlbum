import { AlertTriangle } from 'lucide-react';

export default function TargetOfflineNotice({ cached }) {
  return <div className="sd-target-offline-note" role="status">
    <AlertTriangle size={17} aria-hidden="true"/>
    <span><strong>Mục tiêu chưa đồng bộ.</strong> {cached ? 'Đang xem dữ liệu mục tiêu đã tải trước đó; không thể chỉnh sửa.' : 'Tạm thời không lấy được mục tiêu; không thể chỉnh sửa.'} Doanh số Pancake vẫn đồng bộ độc lập.</span>
  </div>;
}
