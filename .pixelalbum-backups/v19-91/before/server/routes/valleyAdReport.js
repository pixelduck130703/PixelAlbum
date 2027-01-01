'use strict';
const {AdsReportError,service}=require('../services/valleyAdReport');
const {SettingsError,validateId}=require('../services/valleyAdSettings');
function registerValleyAdReportRoute(router,readAccess,reporter=service,access=(req,res,next)=>{
  // Separate opt-in for advertising costs, without broadening default sales access.
  if(process.env.SALES_PUBLIC_READ==='true'&&process.env.SALES_PUBLIC_ADS_READ==='true')return readAccess(req,res,next);
  res.set('Cache-Control','no-store');res.set('X-Robots-Tag','noindex, nofollow, noarchive');
  return require('../middleware/auth')(req,res,next);
}){
  router.get('/api/sales/valley-ad-report',access,async(req,res)=>{
    try{
      const employeeId=validateId(req.query.employeeId),month=req.query.month;
      if(req.query.progress==='1')return res.json({success:true,month,progress:reporter.progress(month)});
      const result=await (req.query.cached==='1'?reporter.cachedReport(employeeId,month):reporter.report(employeeId,month));
      res.json({success:true,employeeId,month,...result});
    }catch(error){
      if(error instanceof AdsReportError||error instanceof SettingsError)return res.status(error.status).json({success:false,code:error.code||'ADS_SETTINGS_UNAVAILABLE',message:error.message});
      return res.status(503).json({success:false,code:'ADS_SETTINGS_UNAVAILABLE',message:'Chưa tải được thiết lập Facebook từ Supabase. Vui lòng thử lại.'});
    }
  });
}
module.exports={registerValleyAdReportRoute};
