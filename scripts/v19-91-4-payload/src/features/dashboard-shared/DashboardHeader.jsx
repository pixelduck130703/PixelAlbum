import { NavLink, Link } from 'react-router-dom';
import './DashboardHeader.css';

export default function DashboardHeader({ active = 'marketing', preserveVideo = false }) {
  // Existing editor draft/export stays in its own browser tab when opening reports.
  const reportLinkProps = preserveVideo ? { target: '_blank', rel: 'noopener noreferrer' } : {};
  return <header className="sd-topbar sd-dashboard-topbar">
    <div className="sd-brand sd-dashboard-brand">
      <strong className="sd-dashboard-desktop-title">PXL VISION BY HÙNG BLACK VL (PIXEL)</strong><strong className="sd-dashboard-mobile-title">PXL VISION BY PIXEL</strong>
    </div>
    <nav className="sd-dashboard-tabs" aria-label="Chuyển tab dashboard">
      <NavLink {...reportLinkProps} to="/sales-dashboard" end className={({ isActive }) => `sd-dashboard-tab ${isActive || (active === 'marketing' && typeof window === 'undefined') ? 'is-active' : ''}`}>
        <span className="sd-tab-icon" aria-hidden="true">◫</span> Marketing
      </NavLink>
      <NavLink {...reportLinkProps} to="/mkt-valley" end className={({ isActive }) => `sd-dashboard-tab ${isActive || (active === 'valley' && typeof window === 'undefined') ? 'is-active' : ''}`}>
        <span className="sd-tab-icon" aria-hidden="true">◫</span> MKT VALLEY
      </NavLink>
      <NavLink {...reportLinkProps} to="/warehouse-dashboard" end className={({ isActive }) => `sd-dashboard-tab ${isActive || (active === 'warehouse' && typeof window === 'undefined') ? 'is-active' : ''}`}>
        <span className="sd-tab-icon" aria-hidden="true">▤</span> Cơ sở
      </NavLink>
      <NavLink to="/video-dashboard" end className={({ isActive }) => `sd-dashboard-tab ${isActive || (active === 'video' && typeof window === 'undefined') ? 'is-active' : ''}`}>
        <span className="sd-tab-icon" aria-hidden="true">▶</span> Video
      </NavLink>
      <NavLink {...reportLinkProps} to="/targets-dashboard" className={({ isActive }) => `sd-dashboard-tab ${isActive || (active === 'targets' && typeof window === 'undefined') ? 'is-active' : ''}`}>
        <span className="sd-tab-icon" aria-hidden="true">◎</span> Mục tiêu
      </NavLink>
    </nav>
    <Link {...reportLinkProps} className="sd-back sd-dashboard-back" to="/admin"><span aria-hidden="true">←</span> Quản trị</Link>
  </header>;
}
