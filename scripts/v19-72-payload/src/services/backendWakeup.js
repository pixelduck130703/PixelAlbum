// On-demand, shared cold-start wait. Never ping in the background to keep Render alive.
export function createBackendWakeup(probe, {
  now = Date.now, idleMs = 12 * 60_000, maxWaitMs = 110_000,
  retryMs = 2_500, probeTimeoutMs = 15_000, noticeDelayMs = 800,
} = {}) {
  let lastAlive = null, pending = null, warming = false;
  const listeners = new Set();
  const setWarming = (value) => {
    if (warming === value) return;
    warming = value;
    listeners.forEach(listener => listener());
  };
  const aborted = () => Object.assign(new Error('Request canceled'), { code: 'ERR_CANCELED' });
  const abortable = (promise, signal) => {
    if (!signal) return promise;
    if (signal.aborted) return Promise.reject(aborted());
    return new Promise((resolve, reject) => {
      const cancel = () => reject(aborted());
      signal.addEventListener('abort', cancel, { once: true });
      promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', cancel));
    });
  };
  const delay = (ms, signal) => new Promise((resolve, reject) => {
    if (signal.aborted) return reject(aborted());
    const cancel = () => { clearTimeout(timer); reject(aborted()); };
    const timer = setTimeout(() => { signal.removeEventListener('abort', cancel); resolve(); }, ms);
    signal.addEventListener('abort', cancel, { once: true });
  });
  const markAlive = () => { lastAlive = now(); };
  function start() {
    const flight = { controller: new AbortController(), users: 0 };
    pending = flight;
    const signal = flight.controller.signal;
    const notice = setTimeout(() => { if (pending === flight) setWarming(true); }, noticeDelayMs);
    const deadline = now() + maxWaitMs;
    flight.promise = (async () => {
      while (!signal.aborted && now() < deadline) {
        try {
          await probe({ signal, timeout: Math.min(probeTimeoutMs, Math.max(1, deadline - now())) });
          if (signal.aborted) throw aborted();
          markAlive();
          return;
        } catch (error) {
          if (signal.aborted) throw aborted();
        }
        const remaining = deadline - now();
        if (remaining > 0) await delay(Math.min(retryMs, remaining), signal);
      }
      if (signal.aborted) throw aborted();
      throw Object.assign(new Error('Máy chủ chưa sẵn sàng. Vui lòng thử lại.'), { code: 'BACKEND_WAKE_TIMEOUT' });
    })().finally(() => {
      clearTimeout(notice);
      if (pending === flight) { pending = null; setWarming(false); }
    });
    return flight;
  }
  return {
    markAlive,
    markCold() { lastAlive = null; },
    getSnapshot: () => warming,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    async wait(signal) {
      if (signal?.aborted) throw aborted();
      if (lastAlive !== null && now() - lastAlive < idleMs) return;
      const flight = pending && !pending.controller.signal.aborted ? pending : start();
      flight.users++;
      try { await abortable(flight.promise, signal); }
      finally {
        flight.users--;
        // Effects may cancel/replace a request in the same render (including StrictMode).
        if (!flight.users && pending === flight) {
          setTimeout(() => {
            if (!flight.users && pending === flight) flight.controller.abort();
          }, 250);
        }
      }
    },
  };
}

const isOwnRequest = config => Boolean(config?.url) && !/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(config.url);
const isHtml = response => typeof response?.data === 'string' &&
  (/text\/html/i.test(response.headers?.['content-type'] || '') || /^\s*<(?:!doctype html|html)\b/i.test(response.data));
const isGateway = response => isHtml(response) ||
  ([502, 503, 504].includes(response?.status) && (response.data == null || typeof response.data === 'string'));

// JSON API errors (including Supabase 503) are NOT a cold backend.
// Never replay a write: a server may have applied it before losing the response.
export function installBackendRecovery(client, gate, enabled = () => typeof window !== 'undefined') {
  const active = config => enabled() && isOwnRequest(config);
  client.interceptors.request.use(async config => {
    if (active(config)) await gate.wait(config.signal);
    return config;
  });
  async function recover(error, config) {
    if (config?.signal?.aborted || error.code === 'ERR_CANCELED') throw error;
    gate.markCold();
    if (!['get', 'head'].includes((config.method || 'get').toLowerCase()) || config.__pixelalbumWakeRetried) throw error;
    return client.request({ ...config, __pixelalbumWakeRetried: true });
  }
  client.interceptors.response.use(response => {
    if (!active(response.config)) return response;
    if (isGateway(response)) {
      return recover(Object.assign(new Error('Máy chủ đang khởi động.'), { response, code: 'BACKEND_GATEWAY' }), response.config);
    }
    gate.markAlive();
    return response;
  }, error => {
    const config = error.config;
    if (!active(config) || config.signal?.aborted || error.code === 'ERR_CANCELED') throw error;
    if (isGateway(error.response) || (!error.response && ['ERR_NETWORK','ECONNABORTED','ETIMEDOUT'].includes(error.code))) {
      return recover(error, config);
    }
    if (error.response) gate.markAlive();
    throw error;
  });
}
