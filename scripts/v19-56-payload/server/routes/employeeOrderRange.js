'use strict';
const { DayOrdersError } = require('../services/dayOrderDetails');
const { createEmployeeOrderRangeService } = require('../services/employeeOrderRange');
const { load } = createEmployeeOrderRangeService();

function registerEmployeeOrderRangeRoute(router, readAccess) {
  router.get('/api/sales/employee-orders', readAccess, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
    try {
      const { start, end, employeeId, team = 'marketing' } = req.query;
      const result = await load({ start, end, employeeId, team });
      res.json({ success: true, ...result });
    } catch (error) {
      if (error instanceof DayOrdersError)
        return res.status(error.status).json({ success: false, message: error.message });
      console.error('[employee-orders] Error loading order range:', error?.message);
      res.status(500).json({ success: false, message: 'Không tải được đơn hàng trong khoảng ngày.' });
    }
  });
}
module.exports = { registerEmployeeOrderRangeRoute };
