'use strict';
const express = require('express');
const { verifyGoalsWrite, canEditGoals } = require('../middleware/goalsPublicWrite');
const { store } = require('../services/saleTargets');
const { validateMonth, validateChanges, TargetError } = require('../services/salesTargets');
const { getEmployees, PancakeError } = require('../services/pancakeSales');
const canEdit = canEditGoals;
function createSaleTargetsRouter(readAccess, targets = store, employees = getEmployees) {
  const router = express.Router();
  function fail(err, res) {
    if (err instanceof TargetError || err instanceof PancakeError) return res.status(err.status).json({ success:false, message:err.message });
    return res.status(503).json({ success:false, code:'TARGET_DB_UNAVAILABLE', message:'Không truy cập được cơ sở dữ liệu mục tiêu Sale.' });
  }
  router.get('/api/sales/sale-targets', readAccess, async (req, res) => {
    try {
      const month = req.query.month;
      validateMonth(month);
      res.set('Cache-Control', 'no-store');
      const rows = await targets.list(month);
      const offline = targets === store && require('../database/featureDb').databaseIsOffline();
      res.json({ success:true, month, canEdit:!offline && canEdit(req), targets:rows, ...(offline ? {targetOffline:true} : {}) });
    } catch (err) {
      if (targets === store && err?.code === 'DATABASE_UNAVAILABLE') {
        const cached = targets.cached(req.query.month);
        if (cached !== undefined) return res.json({ success: true, month: req.query.month, canEdit: false, targets: cached, targetOffline: true });
      }
      fail(err, res);
    }
  });
  // PUT dùng admin theo mặc định; chế độ public cần bật hai biến môi trường.
  router.put('/api/sales/sale-targets', verifyGoalsWrite, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      const {month, changes} = req.body || {};
      validateMonth(month); validateChanges(changes);
      const ids = new Set((await employees()).map(person => person.id));
      if (changes.some(item => !ids.has(item.employeeId))) throw new TargetError('Nhân viên không tồn tại trong Pancake.');
      await targets.save(month,changes);
      res.json({success:true,month,canEdit:true,targets:changes});
    } catch(err) { fail(err,res); }
  });
  return router;
}
module.exports = {createSaleTargetsRouter};
