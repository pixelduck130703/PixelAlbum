import { NavLink, Link } from 'react-router-dom';
import './DashboardHeader.css';

export default function DashboardHeader({ active = 'marketing' }) {
  return <header className="sd-topbar sd-dashboard-topbar">
    <div className="sd-brand sd-dashboard-brand">
      <strong className="sd-dashboard-desktop-title">PXL VISION BY HÙNG BLACK VL (PIXEL)</strong><strong className="sd-dashboard-mobile-title">PXL VISION BY PIXEL</strong>
    </div>
    <nav className="sd-dashboard-tabs" aria-label="Chuyển tab báo cáo">
      <NavLink to="/sales-dashboard" end className={({ isActive }) => `sd-dashboard-tab ${isActive || (active === 'marketing' && typeof window === 'undefined') ? 'is-active' : ''}`}>
        <span className="sd-tab-icon" aria-hidden="true">◫</span> Marketing
      </NavLink>
      <NavLink to="/mkt-valley" end className={({ isActive }) => `sd-dashboard-tab ${isActive || (active === 'valley' && typeof window === 'undefined') ? 'is-active' : ''}`}>
        <span className="sd-tab-icon" aria-hidden="true">◫</span> MKT VALLEY
      </NavLink>
      <NavLink to="/warehouse-dashboard" end className={({ isActive }) => `sd-dashboard-tab ${isActive || (active === 'warehouse' && typeof window === 'undefined') ? 'is-active' : ''}`}>
        <span className="sd-tab-icon" aria-hidden="true">▤</span> Cơ sở
      </NavLink>
      <NavLink to="/sale-dashboard" end className={({ isActive }) => `sd-dashboard-tab ${isActive || (active === 'sale' && typeof window === 'undefined') ? 'is-active' : ''}`}>
        <span className="sd-tab-icon" aria-hidden="true">▥</span> Sale
      </NavLink>
      <NavLink to="/targets-dashboard" className={({ isActive }) => `sd-dashboard-tab ${isActive || (active === 'targets' && typeof window === 'undefined') ? 'is-active' : ''}`}>
        <span className="sd-tab-icon" aria-hidden="true">◎</span> Mục tiêu
      </NavLink>
    </nav>
    <Link className="sd-back sd-dashboard-back" to="/admin"><span aria-hidden="true">←</span> Quản trị</Link>
  </header>;
}
