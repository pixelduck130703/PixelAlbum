'use strict';

// Explicit operator command: connect and initialize only the private feature schema.
// Never read Neon or print any connection string or credentials.
require('dotenv').config({ path: require('node:path').join(__dirname, '..', '.env'), quiet: true });
const featureDb = require('../database/featureDb');
(async () => {
  if (featureDb.provider !== 'supabase') {
    console.error('Chưa chọn Supabase. Đặt PIXELALBUM_FEATURE_DB=supabase và SUPABASE_DATABASE_URL trong môi trường backend.');
    process.exitCode = 1;
    return;
  }
  try {
    await featureDb.initializeDatabase();
    const { rows } = await featureDb.pool.query(`
      SELECT
        (SELECT COUNT(*) FROM ${featureDb.table('stats')}) AS stats_days,
        (SELECT COUNT(*) FROM ${featureDb.table('marketing')}) AS marketing_targets,
        (SELECT COUNT(*) FROM ${featureDb.table('sale')}) AS sale_targets
    `);
    console.log('PASS: Supabase TLS, schema riêng và truy vấn 3 bảng.');
    console.log(rows[0]);
  } catch (err) {
    console.error('FAIL: Supabase không khả dụng. Kiểm tra URL Session pooler, mật khẩu, certificate, trạng thái project. Mã:', err.code || 'UNKNOWN');
    process.exitCode = 1;
  } finally { await featureDb.pool.end(); }
})().catch(() => { console.error('FAIL: Không thể kiểm tra Supabase.'); process.exitCode = 1; });
