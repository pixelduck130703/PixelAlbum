'use strict';
const { Router } = require('express');
const { getDailyEmployeeRanks } = require('../services/dailyEmployeeRanks');
const { getWeeklyEmployeeRanks } = require('../services/weeklyEmployeeRanks');
function createDailyEmployeeRanksRouter(readAccess) {
  const router = Router();
  router.get('/api/sales/daily-ranks', readAccess, async (req, res) => {
    try {
      const { month, employeeId, team } = req.query;
      const ranks = await getDailyEmployeeRanks(month, employeeId, team);
      res.json({ success: true, month, employeeId, team, ranks, updatedAt: new Date().toISOString() });
    } catch (error) {
      const status = Number.isSafeInteger(error.status) && error.status >= 400 && error.status < 600 ? error.status : 502;
      res.status(status).json({ success: false, message: status === 502 ? 'Không lấy được xếp hạng theo ngày từ Pancake.' : error.message });
    }
  });
  router.get('/api/sales/weekly-ranks', readAccess, async (req, res) => {
    try {
      const { month, employeeId, team } = req.query;
      const ranks = await getWeeklyEmployeeRanks(month, employeeId, team);
      res.json({ success: true, month, employeeId, team, ranks, updatedAt: new Date().toISOString() });
    } catch (error) {
      const status = Number.isSafeInteger(error.status) && error.status >= 400 && error.status < 600 ? error.status : 502;
      res.status(status).json({
        success: false,
        message: status === 502 ? 'Không lấy được xếp hạng theo tuần từ Pancake.' : error.message,
      });
    }
  });
  return router;
}
module.exports = { createDailyEmployeeRanksRouter };
