'use strict';
const {AdsReportError}=require('../services/valleyAdReport');
const {SettingsError,validateId}=require('../services/valleyAdSettings');
const {credentialReports}=require('../services/valleyAdConnection');
function adsReadAccess(readAccess){
  return (req,res,next)=>{
    res.set('Cache-Control','no-store');res.set('X-Robots-Tag','noindex, nofollow, noarchive');
    if(process.env.SALES_PUBLIC_READ==='true'&&process.env.SALES_PUBLIC_ADS_READ==='true')return readAccess(req,res,next);
    return require('../middleware/auth')(req,res,next);
  };
}
function registerValleyAdReportRoute(router,readAccess,reporter,access=adsReadAccess(readAccess)){
  router.get('/api/sales/valley-ad-report',access,async(req,res)=>{
    try{
      const warm=req.query.warm==='1',month=req.query.month;
      if(req.query.detail==='1'){
        const employeeId=validateId(req.query.employeeId);
        const scoped=reporter||credentialReports.get(req);
        const args=[employeeId,month,req.query.start,req.query.end];
        if(req.query.pancake==='1')args.push({includePancake:true});
        const result=await scoped.campaignDetails(...args);
        return res.json({success:true,employeeId,month,...result});
      }
      const employeeId=warm&&!req.query.employeeId?'':validateId(req.query.employeeId);
      const cached=req.query.cached==='1',progress=req.query.progress==='1';
      const scoped=reporter||credentialReports.get(req,{create:!cached&&!progress});
      if(progress)return res.json({success:true,month,progress:scoped?await scoped.progress(month):null});
      let result;
      if(warm&&!cached){
        const warmed=await scoped.prefetch(month);
        if(warmed.future||!employeeId)result=warmed;
        else {
          const report=await scoped.report(employeeId,month);
          result=report.configured?report:{...warmed,...report};
        }
      }else result=scoped?await (cached?scoped.cachedReport(employeeId,month):scoped.report(employeeId,month)):{configured:false,cached:false};
      res.json({success:true,employeeId,month,...result});
    }catch(error){
      if(error instanceof AdsReportError||error instanceof SettingsError)return res.status(error.status).json({success:false,code:error.code||'ADS_SETTINGS_UNAVAILABLE',message:error.message});
      return res.status(503).json({success:false,code:'ADS_SETTINGS_UNAVAILABLE',message:'Chưa tải được thiết lập Facebook từ Supabase. Vui lòng thử lại.'});
    }
  });
}
module.exports={registerValleyAdReportRoute,adsReadAccess};
