'use strict';

// PostgreSQL is optional for independent Pancake routes. No health polling;
// retry only when a request actually needs the database.
function isConnectionFailure(error) {
  const code = String(error?.code || '');
  return /^(08|28|53)/.test(code) ||
    ['57P01','57P02','57P03','3D000','ETIMEDOUT','ENOTFOUND','EAI_AGAIN','ECONNREFUSED','ECONNRESET','EHOSTUNREACH','ENETUNREACH','EPIPE','DATABASE_UNAVAILABLE'].includes(code) ||
    /connection (terminated|closed|timeout|refused|ended)|timeout expired|quota/i.test(String(error?.message || ''));
}
function unavailable() {
  const error = new Error('Cơ sở dữ liệu PostgreSQL tạm thời không khả dụng.');
  error.code = 'DATABASE_UNAVAILABLE';
  return error;
}
function createDatabaseGate({ rawPool, initialize, now = Date.now, cooldownMs = 60000 }) {
  let ready = false;
  let pending = null;
  let offline = !rawPool;
  let retryAt = 0;
  let generation = 0;
  function markOffline() {
    offline = true;
    retryAt = now() + cooldownMs;
    generation++;
  }
  function ensureReady() {
    if (!rawPool || now() < retryAt) return Promise.reject(unavailable());
    if (pending) return pending;
    if (ready && !offline) return Promise.resolve();
    // After an observed outage, let a single read-only probe confirm recovery.
    // No background polling and no repeated initialization of a ready schema.
    pending = Promise.resolve().then(() => ready ? rawPool.query('SELECT 1') : initialize()).then(() => {
      ready = true;
      offline = false;
      retryAt = 0;
    }, () => {
      // All schema initialization failures are temporary unavailability to callers.
      markOffline();
      throw unavailable();
    }).finally(() => { pending = null; });
    return pending;
  }
  async function execute(method, args) {
    await ensureReady();
    if (now() < retryAt) throw unavailable();
    const started = generation;
    try {
      const result = await rawPool[method](...args);
      if (started === generation) { offline = false; retryAt = 0; }
      return result;
    } catch (error) {
      if (!isConnectionFailure(error)) throw error;
      if (started === generation) markOffline();
      // Never replay a query, especially a write whose commit status is unknown.
      throw unavailable();
    }
  }
  return {
    pool: {
      query: (...args) => execute('query', args),
      connect: (...args) => execute('connect', args),
      end: (...args) => rawPool ? rawPool.end(...args) : Promise.resolve(),
    },
    ensureReady,
    isOffline: () => offline,
    shouldProbe: () => Boolean(rawPool && offline && now() >= retryAt),
    markOffline,
  };
}
module.exports = { createDatabaseGate, isConnectionFailure };
