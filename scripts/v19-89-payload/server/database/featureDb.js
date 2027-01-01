'use strict';

// Feature tables use the selected feature DB. Every other route keeps database/db.js.
const { Pool } = require('pg');
const { createDatabaseGate, isConnectionFailure } = require('./databaseGate');

const SCHEMA = 'pixelalbum_private';
const names = Object.freeze({
  stats: 'app_stats',
  marketing: 'sales_employee_targets',
  sale: 'sales_sale_targets',
});
function providerFor(env = process.env) {
  const configured = String(env.PIXELALBUM_FEATURE_DB || '').trim().toLowerCase();
  if (configured === 'neon' || configured === 'supabase') return configured;
  if (configured) return 'invalid'; // Fail closed on a typo, never write to Neon by surprise.
  return env.SUPABASE_DATABASE_URL ? 'supabase' : 'neon';
}
function tableFor(key, provider) {
  if (!Object.hasOwn(names, key)) throw new Error('Invalid feature table');
  return provider === 'neon' ? names[key] : SCHEMA + '.' + names[key];
}
const targetDefinition = `(
  shop_id TEXT NOT NULL,
  employee_id TEXT NOT NULL,
  target_month DATE NOT NULL CHECK (EXTRACT(DAY FROM target_month) = 1),
  target_vnd BIGINT NOT NULL CHECK (target_vnd >= 0 AND target_vnd <= 9007199254740991),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (shop_id, target_month, employee_id)
)`;
const tables = [...Object.values(names), 'valley_ad_settings'].map(name => SCHEMA + '.' + name);
// One simple PostgreSQL query (implicit transaction), serialized across backend
// instances. Never touch public/other Neon tables, or expose through Data API.
const FEATURE_SCHEMA_SQL = `
SELECT pg_advisory_xact_lock(2071971);
CREATE SCHEMA IF NOT EXISTS ${SCHEMA};
REVOKE ALL ON SCHEMA ${SCHEMA} FROM PUBLIC, anon, authenticated, service_role;
CREATE TABLE IF NOT EXISTS ${SCHEMA}.app_stats (
  stat_date DATE PRIMARY KEY DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Ho_Chi_Minh')::date,
  visits INT DEFAULT 0,
  exports INT DEFAULT 0
);
CREATE TABLE IF NOT EXISTS ${SCHEMA}.sales_employee_targets ${targetDefinition};
CREATE TABLE IF NOT EXISTS ${SCHEMA}.sales_sale_targets ${targetDefinition};
CREATE TABLE IF NOT EXISTS ${SCHEMA}.valley_ad_settings (
  shop_id TEXT NOT NULL,
  employee_id TEXT NOT NULL,
  campaign_aliases TEXT NOT NULL CHECK (char_length(campaign_aliases) BETWEEN 1 AND 160),
  test_key TEXT NOT NULL CHECK (char_length(test_key) BETWEEN 1 AND 32),
  fee_basis_points INTEGER NOT NULL DEFAULT 300 CHECK (fee_basis_points BETWEEN 0 AND 10000),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (shop_id, employee_id)
);
${tables.map(table => `ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE ${table} FROM PUBLIC, anon, authenticated, service_role;`).join('\n')}
`;

function connectionOptions(env) {
  const url = new URL(String(env.SUPABASE_DATABASE_URL || ''));
  // The Supabase session pooler is IPv4 compatible. Direct port 5432 works
  // where IPv6 is available. Reject transaction pooler and other providers.
  const host = url.hostname;
  if (!['postgres:', 'postgresql:'].includes(url.protocol) ||
      !(/\.pooler\.supabase\.com$/i.test(host) || /^db\.[a-z0-9-]+\.supabase\.co$/i.test(host)) ||
      (url.port && url.port !== '5432') || !url.username || !url.password ||
      url.pathname !== '/postgres') throw new Error('Invalid Supabase session connection');
  // pg connection-string TLS parameters otherwise override our verified TLS.
  url.search = ''; // No URI query parameter can override our host, port or TLS policy.
  url.hash = '';
  const ssl = { rejectUnauthorized: true };
  if (env.SUPABASE_DB_CA_BASE64) {
    const ca = Buffer.from(env.SUPABASE_DB_CA_BASE64, 'base64').toString('utf8');
    if (!ca.includes('-----BEGIN CERTIFICATE-----')) throw new Error('Invalid Supabase database CA');
    ssl.ca = ca;
  }
  return {
    connectionString: url.toString(), ssl, max: 3,
    idleTimeoutMillis: 10000, connectionTimeoutMillis: 8000,
  };
}
function createSupabaseFeatureDatabase(rawPool, { now = Date.now } = {}) {
  const gate = createDatabaseGate({ rawPool, now, initialize: () => rawPool.query(FEATURE_SCHEMA_SQL) });
  rawPool?.on('error', error => {
    if (isConnectionFailure(error)) gate.markOffline();
    console.error('Supabase: lỗi kết nối nền.', error.code || 'UNKNOWN');
  });
  return {
    pool: gate.pool, initializeDatabase: gate.ensureReady,
    databaseIsOffline: gate.isOffline, shouldProbeDatabase: gate.shouldProbe,
  };
}
const provider = providerFor();
let db;
function getDatabase() {
  if (db) return db;
  if (provider === 'neon') return (db = require('./db'));
  let rawPool = null;
  if (provider === 'supabase') {
    try { rawPool = new Pool(connectionOptions(process.env)); }
    catch { console.warn('Supabase: cấu hình chuỗi kết nối/certificate không hợp lệ. Không tự chuyển qua Neon.'); }
  } else console.warn('PIXELALBUM_FEATURE_DB không hợp lệ. Không tự chuyển qua Neon.');
  return (db = createSupabaseFeatureDatabase(rawPool));
}
module.exports = {
  provider, providerFor, connectionOptions, FEATURE_SCHEMA_SQL, createSupabaseFeatureDatabase,
  table: key => tableFor(key, provider),
  get pool() { return getDatabase().pool; },
  initializeDatabase: () => getDatabase().initializeDatabase(),
  databaseIsOffline: () => getDatabase().databaseIsOffline(),
  shouldProbeDatabase: () => getDatabase().shouldProbeDatabase(),
};
