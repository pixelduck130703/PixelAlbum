import DashboardHeader from './DashboardHeader';
import VideoCreator from '../../pages/VideoCreator';
import './VideoDashboard.css';

// No separate implementation of the editor: reuse its original component,
// its local drafts/stats and its preview/export/update guard as-is.
export default function VideoDashboard({guard,onUpdateGuardChange}){
  return <div className="sd-video-dashboard">
    <div className="sd-root sd-video-nav">
      <DashboardHeader active="video" preserveVideo={Boolean(guard?.busy||guard?.hasDraft)}/>
    </div>
    <VideoCreator onUpdateGuardChange={onUpdateGuardChange}/>
  </div>;
}
