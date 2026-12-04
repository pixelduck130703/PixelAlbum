'use strict';

// Goal editing without admin login is an EXPLICIT opt-in. This only covers
// Marketing/Sale goals, never the rest of the admin API.
// WARNING: Public write mode means ANY visitor who reaches this backend can
// edit goals. Use only for a trusted/private dashboard deployment.
const jwt = require('jsonwebtoken');
const verifyAdminToken = require('./auth');
const hits = new Map();
const WINDOW_MS = 60_000;
const MAX_PUBLIC_WRITES = 20;

function isPublicGoalsWriteEnabled() {
  return process.env.SALES_PUBLIC_READ === 'true' &&
    process.env.SALES_PUBLIC_TARGETS_WRITE === 'true';
}

function canEditGoals(req) {
  if (isPublicGoalsWriteEnabled()) return true;
  if (req.admin?.role === 'admin') return true;
  const authorization = req.headers.authorization;
  if (typeof authorization !== 'string' || !authorization.startsWith('Bearer ')) return false;
  try {
    return jwt.verify(authorization.slice(7), process.env.JWT_SECRET).role === 'admin';
  } catch { return false; }
}

function verifyGoalsWrite(req, res, next) {
  if (!isPublicGoalsWriteEnabled()) return verifyAdminToken(req, res, next);

  // Small per-IP in-memory throttle to limit accidental/spam updates.
  // Existing month, employee, and amount validation stays inside each route.
  const now = Date.now();
  const ip = String(req.ip || req.socket?.remoteAddress || 'unknown');
  let entry = hits.get(ip);
  if (!entry || now - entry.since >= WINDOW_MS) {
    entry = { since: now, count: 0 };
    hits.set(ip, entry);
  }
  entry.count += 1;
  if (hits.size > 3000) {
    for (const [key, record] of hits) {
      if (now - record.since >= WINDOW_MS) hits.delete(key);
    }
  }
  if (entry.count > MAX_PUBLIC_WRITES) {
    res.set('Retry-After', '60');
    return res.status(429).json({ success: false, message: 'Quá nhiều lần cập nhật mục tiêu. Thử lại sau một phút.' });
  }
  res.set('Cache-Control', 'no-store');
  next();
}

module.exports = { isPublicGoalsWriteEnabled, canEditGoals, verifyGoalsWrite };
