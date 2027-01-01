import {
  Routes,
  Route,
  Navigate,
  useLocation,
} from "react-router-dom";
import { useEffect, useState } from "react";

import Home from "./pages/Home";
import Detail from "./pages/Detail";
import Dashboard from "./pages/admin/Dashboard";
import Login from "./pages/admin/Login";
import ProtectedRoute from "./components/admin/ProtectedRoute";
import Invitation from "./pages/Invitation";
import Invitation2 from "./pages/Invitation2";
import Invitation3 from "./pages/Invitation3";
import BackendWakeNotice from "./components/BackendWakeNotice";
import AppUpdateNotice from "./features/app-update/AppUpdateNotice";
import HomeMusicPlayer from "./components/HomeMusicPlayer";
import VideoDashboard from "./features/dashboard-shared/VideoDashboard";
import ImageDescriber from "./pages/ImageDescriber";
import NewYear2027 from "./pages/NewYear2027";
import SalesDashboard from "./features/sales/SalesDashboard";
import WarehouseDashboard from './features/warehouse/WarehouseDashboard';
import GoalsDashboard from './features/goals/GoalsDashboard';
import VisitorLocationDialog from "./components/VisitorLocationDialog";
import { getVisitorLocationPreference, saveVisitorLocationPreference, clearVisitorLocation, getVisitorLocation, VISITOR_LOCATION_KEY } from "./services/visitorLocation";

import './features/dashboard-shared/LiquidGlass.css';
import './features/dashboard-shared/LiquidGlassV1937Fix.css';

import './features/dashboard-shared/LiquidGlassV1938Dropdowns.css';
import './features/dashboard-shared/UniformDashboardControls.css';
function App() {
  const location = useLocation();
  // The revenue dashboards have a single foreground loading notice. Avoid
  // duplicating it with the global backend-wakeup toast or showing a centered
  // popup when a scheduled refresh wakes the backend.
  const hasRevenueLoadingNotice = /^\/(?:(sales|sale|warehouse)-dashboard|mkt-valley)\/?$/i.test(location.pathname);
  const [videoUpdateGuard, setVideoUpdateGuard] = useState(null);

  const showMusic =
    location.pathname === "/" ||
    location.pathname.startsWith("/person/");
  const [locationChoice, setLocationChoice] = useState(getVisitorLocationPreference);
  const [reviewLocation, setReviewLocation] = useState(false);

  useEffect(() => {
    const sync = event => {
      if (event.key !== VISITOR_LOCATION_KEY && event.key !== null) return;
      clearVisitorLocation();
      setLocationChoice(getVisitorLocationPreference());
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  function chooseLocation(choice) {
    clearVisitorLocation();
    const saved = saveVisitorLocationPreference(choice);
    setLocationChoice(saved ? choice : "none");
    setReviewLocation(false);
    if (saved && choice !== "none") void getVisitorLocation({ allowPrompt: true }).catch(() => {});
  }

  const openLocationSettings = () => setReviewLocation(true);

  return (
    <>
      {!hasRevenueLoadingNotice && <BackendWakeNotice />}
      {/* One production version monitor for every route, including public and admin pages. */}
      <AppUpdateNotice guard={videoUpdateGuard} routeKey={location.pathname + location.search} />
      <HomeMusicPlayer visible={showMusic} />
      {showMusic && (locationChoice === null || reviewLocation) && (
        <VisitorLocationDialog currentChoice={locationChoice} review={reviewLocation} onChoose={chooseLocation} onClose={() => reviewLocation ? setReviewLocation(false) : chooseLocation("none")} />
      )}

      <Routes>
        <Route path="/sales-dashboard" element={<SalesDashboard key="marketing-all" />} />
        <Route path="/mkt-valley" element={<SalesDashboard key="marketing-valley" valleyOnly />} />
        <Route path="/video-dashboard" element={<VideoDashboard guard={videoUpdateGuard} onUpdateGuardChange={setVideoUpdateGuard} />} />
        <Route path="/sale-dashboard" element={<Navigate replace to="/sales-dashboard" />} />
        <Route path="/warehouse-dashboard" element={<WarehouseDashboard />} />
        <Route path="/targets-dashboard" element={<GoalsDashboard />} />
        <Route path="/" element={<Home locationChoice={locationChoice} onReviewLocation={openLocationSettings} />} />

        <Route
          path="/person/:publicId"
          element={<Detail locationChoice={locationChoice} onReviewLocation={openLocationSettings} />}
        />

        <Route
          path="/admin/login"
          element={<Login />}
        />

        <Route
          path="/invitation"
          element={<Invitation />}
        />

        <Route
          path="/invitation2"
          element={<Invitation2 />}
        />

        <Route
          path="/invitation3"
          element={<Invitation3 />}
        />

        <Route
          path="/admin"
          element={
            <ProtectedRoute>
              <Dashboard />
            </ProtectedRoute>
          }
        />

        <Route
          path="/create-video"
          element={<Navigate replace to="/video-dashboard" />}
        />

        <Route
          path="/image-describer"
          element={<ImageDescriber />}
        />

        <Route
          path="/new-year-2027"
          element={<NewYear2027 />}
        />
      </Routes>
    </>
  );
}

export default App;
