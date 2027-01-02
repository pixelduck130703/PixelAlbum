// A phone stays in the mobile layout after rotating, even if its width
// crosses the portrait breakpoint. Desktop stays responsive by width.
export const CAMPAIGN_MOBILE_QUERY='(max-width: 767px), (max-width: 1100px) and (orientation: landscape) and (hover: none) and (pointer: coarse)';

// The CSS full-screen table is always available. Native orientation locking
// is progressive enhancement: requestFullscreen must start in the click
// handler and on a persistent element (the React table moves into a portal).
export function startCampaignLandscape(doc,screen){
  const root=doc?.documentElement,orientation=screen?.orientation;
  if(!root||!orientation||typeof orientation.lock!=='function'||typeof root.requestFullscreen!=='function'||doc.fullscreenEnabled===false||doc.fullscreenElement)return null;
  let stopped=false,owned=false,locked=false,cleanupPromise=null;
  async function release(){
    if(locked&&(!doc.fullscreenElement||doc.fullscreenElement===root)){
      try{orientation.unlock?.();}catch{}
    }
    locked=false;
    if(owned&&doc.fullscreenElement===root){
      try{await doc.exitFullscreen?.();}catch{}
    }
    owned=false;
  }
  let requesting;
  try{requesting=root.requestFullscreen();}catch{return null;}
  const ready=(async()=>{
    try{
      await requesting;
      owned=doc.fullscreenElement===root;
      if(!owned||stopped)return;
      await orientation.lock('landscape');
      locked=true;
    }catch{
      // Denial / unsupported browser: return to normal browser chrome.
      // The React table stays expanded and can still be rotated manually.
      await release();
    }
  })();
  return {ready,stop(){
    stopped=true;
    if(!cleanupPromise)cleanupPromise=ready.then(release);
    return cleanupPromise;
  }};
}
