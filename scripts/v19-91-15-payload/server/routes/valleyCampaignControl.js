'use strict';
const verifyAdminToken=require('../middleware/auth');
const {controlCampaign}=require('../services/valleyCampaignControl');
const {AdsReportError}=require('../services/valleyAdReport');
const {SettingsError}=require('../services/valleyAdSettings');
function registerValleyCampaignControlRoute(router,control=controlCampaign){
  router.post('/api/sales/valley-campaign-control',(req,res,next)=>{
    res.set('Cache-Control','no-store');res.set('X-Robots-Tag','noindex, nofollow, noarchive');next();
  },verifyAdminToken,async(req,res)=>{
    try{return res.json({success:true,campaign:await control(req)});}
    catch(e){
      if(e instanceof AdsReportError||e instanceof SettingsError)return res.status(e.status).json({success:false,code:e.code||'ADS_CONTROL_INVALID',message:e.message,...(e.current?{current:e.current}:{})});
      return res.status(503).json({success:false,code:'ADS_CONTROL_UNAVAILABLE',message:'Không xác minh được thiết lập Camp. Đồng bộ trước khi thử lại.'});
    }
  });
}
module.exports={registerValleyCampaignControlRoute};
