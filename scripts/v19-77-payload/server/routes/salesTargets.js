const express = require('express');
const { verifyGoalsWrite, canEditGoals } = require('../middleware/goalsPublicWrite');
const { TargetError, validateMonth, validateChanges, store } = require('../services/salesTargets');
const { getEmployees, getMarketingReportEmployeesForMonth, PancakeError } = require('../services/pancakeSales');

const canEdit = canEditGoals;

function createSalesTargetsRouter(readAccess, targets = store, employees = getEmployees, reportEmployees = employees === getEmployees ? getMarketingReportEmployeesForMonth : async () => []) {
  const router = express.Router();
  function fail(error, res) {
    if (error instanceof TargetError || error instanceof PancakeError) return res.status(error.status).json({ success: false, message: error.message });
    return res.status(503).json({ success: false, code: 'TARGET_DB_UNAVAILABLE', message: 'Không truy cập được cơ sở dữ liệu mục tiêu.' });
  }
  router.get('/api/sales/targets', readAccess, async (req, res) => {
    try {
      const month = req.query.month;
      validateMonth(month);
      const rows = await targets.list(month);
      const offline = targets === store && require('../database/featureDb').databaseIsOffline();
      res.json({ success: true, month, canEdit: !offline && canEdit(req), targets: rows, ...(offline ? { targetOffline: true } : {}) });
    } catch (error) {
      if (targets === store && error?.code === 'DATABASE_UNAVAILABLE') {
        const cached = targets.cached(req.query.month);
        if (cached !== undefined) return res.json({ success: true, month: req.query.month, canEdit: false, targets: cached, targetOffline: true });
      }
      fail(error, res);
    }
  });
  // Quyền ghi admin theo mặc định; có thể bật public qua SALES_PUBLIC_TARGETS_WRITE.
  router.put('/api/sales/targets', verifyGoalsWrite, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      const { month, changes } = req.body || {};
      validateMonth(month);
      validateChanges(changes);
      const known = new Set((await employees()).map((person) => person.id));
      if (changes.some(row => !known.has(row.employeeId))) {
        // A valid marketer may exist in analytics even when /users omits them.
        for (const person of await reportEmployees(month)) known.add(person.id);
      }
      if (changes.some((row) => !known.has(row.employeeId))) throw new TargetError('Nhân viên không tồn tại trong shop Pancake.');
      await targets.save(month, changes);
      res.json({ success: true, month, canEdit: true, targets: changes });
    } catch (error) { fail(error, res); }
  });
  return router;
}
module.exports = { createSalesTargetsRouter };
