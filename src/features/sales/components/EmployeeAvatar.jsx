import { useState } from 'react';

// Avatar dùng chung cho bảng xếp hạng, quản lý mục tiêu và bộ lọc nhân viên.
// Khi Pancake không có ảnh hoặc URL ảnh lỗi, hiện chữ viết tắt của tên.
export default function EmployeeAvatar({ name, src }) {
  const [failedUrl, setFailedUrl] = useState('');
  const url = typeof src === 'string' && src.startsWith('https://') ? src : '';
  const initials = (name || '?').trim().split(/\s+/).slice(-2).map((part) => part.charAt(0)).join('').toLocaleUpperCase('vi-VN') || '?';

  return <span className="sd-ranking-avatar" aria-hidden="true">
    {url && failedUrl !== url
      ? <img src={url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailedUrl(url)} />
      : <span className="sd-ranking-avatar-fallback">{initials}</span>}
  </span>;
}
