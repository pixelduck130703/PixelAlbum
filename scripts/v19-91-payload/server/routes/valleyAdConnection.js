'use strict';
const {AdsReportError}=require('../services/valleyAdReport');
const {checkConnection}=require('../services/valleyAdConnection');
const {adsReadAccess}=require('./valleyAdReport');
function registerValleyAdConnectionRoutes(router,readAccess,{access=adsReadAccess(readAccess),validate=checkConnection}={}){
  let start=0,count=0,active=0;
  router.post('/api/sales/valley-ad-connection/check',access,async(req,res)=>{
    const now=Date.now();if(now-start>=60000){start=now;count=0;}
    if(++count>20||active>=3){res.set('Retry-After','60');return res.status(429).json({success:false,message:'Quá nhiều lần kiểm tra. Thử lại sau một phút.'});}
    active++;
    try{
      const accounts=await validate(req,{verifySelection:req.body?.verifySelection===true});
      res.json({success:true,accounts});
    }catch(e){
      if(e instanceof AdsReportError)return res.status(e.status).json({success:false,code:e.code,message:e.message});
      return res.status(503).json({success:false,message:'Không kiểm tra được kết nối Facebook. Vui lòng thử lại.'});
    }finally{active--;}
  });
}
module.exports={registerValleyAdConnectionRoutes};
