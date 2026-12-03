'use strict';
const { DayOrdersError, createDayOrdersService } = require('../services/dayOrderDetails');
const { load } = createDayOrdersService();
function registerDayOrderDetailsRoute(router, readAccess) {
  // Dùng cùng quyền đọc báo cáo: công khai khi SALES_PUBLIC_READ=true.
  // Hạn chế tốc độ và chống lập chỉ mục nằm trong middleware readAccess.
  // Service chỉ trả các trường đơn hàng cần cho báo cáo, không trả dữ liệu khách hàng.
  router.get('/api/sales/day-orders', readAccess, async (req,res) => {
    res.set('Cache-Control','no-store');
    res.set('X-Robots-Tag','noindex, nofollow, noarchive');
    try {
      const result=await load({date:req.query.date,employeeId:req.query.employeeId,team:req.query.team || 'marketing'});
      res.json({success:true,...result});
    } catch(err) {
      if (err instanceof DayOrdersError) return res.status(err.status).json({success:false,message:err.message});
      return res.status(500).json({success:false,message:'Không tải được chi tiết đơn hàng.'});
    }
  });
}
module.exports={registerDayOrderDetailsRoute};
