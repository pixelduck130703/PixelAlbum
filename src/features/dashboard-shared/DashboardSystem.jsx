import './DashboardSystem.css';
import { VALLEY_SCOPE } from './systemScope.js';

// Each report owns its selection. No dashboard-wide provider or shared selection.
export default function DashboardSystemFilter({ system, onChange, fieldClass = 'sd-field', ariaLabel = 'Hệ thống' }) {
  if (system === VALLEY_SCOPE) return <label className={fieldClass}>
    <span>HỆ THỐNG</span>
    <select aria-label={ariaLabel} value="VINNY" disabled title="MKT VALLEY thuộc hệ thống VINNY"><option value="VINNY">VINNY</option></select>
  </label>;
  return <label className={fieldClass}>
    <span>HỆ THỐNG</span>
    <select aria-label={ariaLabel} value={system} onChange={(event) => onChange(event.target.value)}>
      <option value="all">Tất cả hệ thống</option>
      <option value="NTN">NTN</option>
      <option value="VINNY">VINNY</option>
    </select>
  </label>;
}
