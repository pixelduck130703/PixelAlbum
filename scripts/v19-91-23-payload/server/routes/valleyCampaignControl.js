'use strict';
const {credentials}=require('../services/valleyAdConnection');
const {controlCampaign}=require('../services/valleyCampaignControl');
const {AdsReportError}=require('../services/valleyAdReport');
const {SettingsError}=require('../services/valleyAdSettings');
function registerValleyCampaignControlRoute(router,control=controlCampaign){
  router.post('/api/sales/valley-campaign-control',async(req,res)=>{
    res.set('Cache-Control','no-store');res.set('X-Robots-Tag','noindex, nofollow, noarchive');
    try{
      // No web-login requirement. Require the caller's own Facebook token and
      // selected accounts; the control service validates them against Meta.
      // Never substitute any server-side credential, even for an admin.
      credentials(req);
      return res.json({success:true,campaign:await control(req)});
    }
    catch(e){
      if(e instanceof AdsReportError||e instanceof SettingsError)return res.status(e.status).json({success:false,code:e.code||'ADS_CONTROL_INVALID',message:e.message,...(e.current?{current:e.current}:{})});
      return res.status(503).json({success:false,code:'ADS_CONTROL_UNAVAILABLE',message:'Không xác minh được thiết lập Camp. Đồng bộ trước khi thử lại.'});
    }
  });
}
module.exports={registerValleyCampaignControlRoute};
