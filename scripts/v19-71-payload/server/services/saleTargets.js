'use strict';
// V19.9: mục tiêu Sale độc lập với bảng sales_employee_targets của Marketing.
// Không được dùng cùng khóa (shop, month, employee) vì một người có thể kiêm cả hai vai trò.
const { validateMonth, validateChanges, TargetError } = require('./salesTargets');
const { createDbReadCache } = require('./dbReadCache');
const SCHEMA = `CREATE TABLE IF NOT EXISTS sales_sale_targets (
  shop_id TEXT NOT NULL,
  employee_id TEXT NOT NULL,
  target_month DATE NOT NULL CHECK (EXTRACT(DAY FROM target_month) = 1),
  target_vnd BIGINT NOT NULL CHECK (target_vnd >= 0 AND target_vnd <= 9007199254740991),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (shop_id, target_month, employee_id)
)`;
// Separate cache and database table for Sale; same validated names and SQL.
function createSaleTargetStore(pool, getShopId = () => process.env.PANCAKE_SHOP_ID, cacheOptions, table = 'sales_sale_targets', initializeTable = () => pool.query(SCHEMA)) {
  if (!['sales_sale_targets', 'pixelalbum_private.sales_sale_targets'].includes(table)) throw new Error('Invalid Sale table');
  const cache = createDbReadCache(cacheOptions);
  const cacheKey = (shop, date) => JSON.stringify([shop, date]);
  let initialized;
  async function ensureSchema() {
    if (!initialized) initialized = initializeTable().catch(error => { initialized = null; throw error; });
    await initialized;
  }
  function shopId() {
    const id = String(getShopId() || '').trim();
    if (!/^\d+$/.test(id)) throw new TargetError('Chưa cấu hình PANCAKE_SHOP_ID.', 503);
    return id;
  }
  return {
    ensureSchema,
    cached(month) { return cache.peek(cacheKey(shopId(), validateMonth(month))); },
    async list(month, options) {
      const date = validateMonth(month);
      const shop = shopId();
      return cache.read(cacheKey(shop, date), async () => {
        await ensureSchema();
        const { rows } = await pool.query(
          `SELECT employee_id, target_vnd FROM ${table} WHERE shop_id = $1 AND target_month = $2::date ORDER BY employee_id`,
          [shop, date]);
        return rows.map(row => ({ employeeId: row.employee_id, targetVnd: Number(row.target_vnd) }));
      }, options);
    },
    async save(month, changes) {
      const date = validateMonth(month);
      validateChanges(changes);
      const shop = shopId();
      await ensureSchema();
      await pool.query(`INSERT INTO ${table} (shop_id,target_month,employee_id,target_vnd)
        SELECT $1, $2::date, item.employee_id, item.target_vnd
        FROM unnest($3::text[], $4::bigint[]) AS item(employee_id,target_vnd)
        ON CONFLICT (shop_id,target_month,employee_id)
        DO UPDATE SET target_vnd = EXCLUDED.target_vnd, updated_at = NOW()`,
        [shop, date, changes.map(row => row.employeeId), changes.map(row => row.targetVnd)]);
      cache.invalidate(cacheKey(shop,date));
    },
  };
}
let defaultStore;
function getDefaultStore() {
  if (!defaultStore) {
    const featureDb = require('../database/featureDb');
    defaultStore = createSaleTargetStore(featureDb.pool, undefined, undefined, featureDb.table('sale'),
      featureDb.provider === 'neon' ? undefined : featureDb.initializeDatabase);
  }
  return defaultStore;
}
const store = {
  list: (month) => getDefaultStore().list(month, { force: require('../database/featureDb').shouldProbeDatabase() }),
  cached: (month) => getDefaultStore().cached(month),
  save: (...args) => getDefaultStore().save(...args),
};
const ensureSchema = () => getDefaultStore().ensureSchema();
module.exports = { store, ensureSchema, SCHEMA, createSaleTargetStore };
