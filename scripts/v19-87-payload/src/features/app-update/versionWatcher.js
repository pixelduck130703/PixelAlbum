// This endpoint is a static Vercel asset, not the Render API.
export const VERSION_PATH = '/version.json';
export const CHECK_INTERVAL = 60_000;
export const SNOOZE_INTERVAL = 15 * 60_000;
export const ROUTE_CHECK_MIN_INTERVAL = 10_000;

export function parseVersion(value) {
  if (value?.schema !== 1 || typeof value.buildId !== 'string' ||
      !/^[a-zA-Z0-9_-]{8,128}$/.test(value.buildId)) return null;
  return { buildId: value.buildId };
}

// Nothing is fetched while hidden. Focus/visibility/pageshow share one in-flight
// request. Errors, old non-JSON deployments and offline conditions are silent.
export function watchAppVersion({
  currentBuildId,
  onVersion,
  fetchImpl = globalThis.fetch,
  documentRef = globalThis.document,
  windowRef = globalThis.window,
  now = Date.now,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
  intervalMs = CHECK_INTERVAL,
  timeoutMs = 10_000,
} = {}) {
  if (!currentBuildId || currentBuildId === 'development' || !documentRef || !windowRef) return () => {};
  let stopped = false;
  let next = null;
  let flight = null;
  let lastStart = -Infinity;

  function clearNext() {
    if (next !== null) clearTimer(next);
    next = null;
  }
  function cancelFlight() {
    if (!flight) return;
    const old = flight;
    flight = null;
    clearTimer(old.timeout);
    old.controller.abort();
  }
  function schedule() {
    clearNext();
    if (!stopped && !documentRef.hidden) next = setTimer(check, intervalMs);
  }
  async function check() {
    if (stopped || documentRef.hidden || flight) return;
    clearNext();
    const controller = new AbortController();
    const task = { controller, timeout: null };
    flight = task;
    lastStart = now();
    task.timeout = setTimer(() => {
      if (flight !== task) return;
      cancelFlight();
      schedule();
    }, timeoutMs);
    try {
      const response = await fetchImpl(VERSION_PATH + '?t=' + encodeURIComponent(lastStart), {
        method: 'GET', cache: 'no-store', signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) return;
      const manifest = parseVersion(await response.json());
      if (manifest && !stopped && !documentRef.hidden && flight === task) {
        onVersion(manifest.buildId === currentBuildId ? null : manifest, now());
      }
    } catch {
      // An unavailable manifest is not a release and must never show an API error.
    } finally {
      if (flight === task) {
        clearTimer(task.timeout);
        flight = null;
        schedule();
      }
    }
  }
  function visible() {
    if (documentRef.hidden) { clearNext(); cancelFlight(); return; }
    void check();
  }
  function focus() {
    if (!documentRef.hidden && now() - lastStart >= 2_000) void check();
  }
  documentRef.addEventListener('visibilitychange', visible);
  windowRef.addEventListener('focus', focus);
  windowRef.addEventListener('pageshow', focus);
  windowRef.addEventListener('online', focus);
  if (!documentRef.hidden) void check();
  const stop = () => {
    stopped = true;
    clearNext();
    cancelFlight();
    documentRef.removeEventListener('visibilitychange', visible);
    windowRef.removeEventListener('focus', focus);
    windowRef.removeEventListener('pageshow', focus);
    windowRef.removeEventListener('online', focus);
  };
  // Keep a single watcher as React Router navigates. Throttle route checks and
  // reuse the same in-flight request / visibility handling.
  stop.checkNow = () => {
    if (!stopped && !documentRef.hidden && now() - lastStart >= ROUTE_CHECK_MIN_INTERVAL) void check();
  };
  return stop;
}

// Keep the dismissal scoped to this build and tab. Another deployment can be
// announced immediately, even while the earlier build is snoozed.
export function isUpdateVisible(manifest, snooze, now) {
  return Boolean(manifest && (!snooze || snooze.buildId !== manifest.buildId || now >= snooze.until));
}

// Safety policy used only for user-initiated updates.
export function getUpdateAction(guard, confirming = false) {
  if (guard?.busy) return 'wait';
  if (guard?.hasDraft && !confirming) return 'confirm';
  return 'reload';
}
