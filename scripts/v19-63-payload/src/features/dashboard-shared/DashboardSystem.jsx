import { createContext, useContext, useState } from 'react';
import { SYSTEM_ALL } from './systemScope.js';
import './DashboardSystem.css';
const SystemContext = createContext({ system: SYSTEM_ALL, setSystem: () => {} });
export function DashboardSystemProvider({ children }) {
  const [system, setSystem] = useState(SYSTEM_ALL);
  return <SystemContext.Provider value={{system,setSystem}}>{children}</SystemContext.Provider>;
}
export const useDashboardSystem = () => useContext(SystemContext);
export default function DashboardSystemFilter() {
  const {system,setSystem} = useDashboardSystem();
  return <div className="sd-system-filter">
    <span className="sd-system-label" id="sd-system-label">HỆ THỐNG</span>
    <div className="sd-system-options" role="group" aria-labelledby="sd-system-label">
      {[['all','Tất cả hệ thống'],['NTN','NTN'],['VINNY','VINNY']].map(([value,label]) =>
        <button key={value} type="button" aria-pressed={system===value} className={system===value?'is-active':''} onClick={()=>setSystem(value)}>{label}</button>)}
    </div>
  </div>;
}
