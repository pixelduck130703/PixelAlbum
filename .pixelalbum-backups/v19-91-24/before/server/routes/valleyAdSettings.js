'use strict';
const {SettingsError,validateId,normalizeSettings,store,verifyValleyEmployee}=require('../services/valleyAdSettings');
const route='/api/sales/valley-ad-settings';
const publicWrite=()=>process.env.SALES_PUBLIC_READ==='true'&&process.env.SALES_PUBLIC_ADS_SETTINGS_WRITE==='true';
function canEdit(req){
  if(publicWrite()||req.admin?.role==='admin')return true;
  const auth=req.headers.authorization;
  if(typeof auth!=='string'||!auth.startsWith('Bearer '))return false;
  try{return require('jsonwebtoken').verify(auth.slice(7),process.env.JWT_SECRET).role==='admin';}catch{return false;}
}
let since=0,count=0;
function writeAccess(req,res,next){
  res.set('Cache-Control','no-store');res.set('X-Robots-Tag','noindex, nofollow, noarchive');
  if(!publicWrite())return require('../middleware/auth')(req,res,next);
  const now=Date.now();
  if(now-since>=60000){since=now;count=0;}
  if(++count>30){res.set('Retry-After','60');return res.status(429).json({success:false,message:'Quá nhiều lượt lưu, thử lại sau một phút.'});}
  next();
}
function registerValleyAdSettingsRoutes(router,readAccess,{settings=store,authorizeWrite=writeAccess,editable=canEdit,verifyEmployee=verifyValleyEmployee}={}){
  function fail(error,res){
    if(error instanceof SettingsError)return res.status(error.status).json({success:false,message:error.message});
    if(error?.name==='PancakeError'||error?.name==='SaleReportError')return res.status(503).json({success:false,message:'Chưa xác minh được nhân viên VALLEY trên Pancake. Thử lại.'});
    return res.status(503).json({success:false,code:'ADS_SETTINGS_UNAVAILABLE',message:'Chưa kết nối được dữ liệu thiết lập. Thử lại sau.'});
  }
  router.get(route,readAccess,async(req,res)=>{
    try{
      const id=validateId(req.query.employeeId);
      const result=await settings.load(id);
      res.json({success:true,employeeId:id,canEdit:editable(req),...result});
    }catch(error){fail(error,res);}
  });
  router.put(route,authorizeWrite,async(req,res)=>{
    try{
      const {employeeId,month,...raw}=req.body||{};
      validateId(employeeId);
      const values=normalizeSettings(raw);
      if(typeof month!=='string'||!/^(20\d{2}|2100)-(0[1-9]|1[0-2])$/.test(month))throw new SettingsError('Tháng không hợp lệ.');
      await verifyEmployee(employeeId,month);
      const result=await settings.save(employeeId,values);
      res.json({success:true,employeeId,canEdit:true,...result});
    }catch(error){fail(error,res);}
  });
}
module.exports={registerValleyAdSettingsRoutes,publicWrite};
