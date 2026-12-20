// Keep minute-by-minute refresh while a dashboard is visible, but do not
// wake the backend for unattended tabs. On return, catch up once if due.
export function startVisibleRefresh(refresh, {
  documentRef = globalThis.document,
  intervalMs = 60_000,
  now = Date.now,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
} = {}) {
  if (!documentRef) return () => {};
  let last = now();
  let timer = null;
  let stopped = false;
  const cancel = () => {
    if (timer !== null) clearTimer(timer);
    timer = null;
  };
  const schedule = () => {
    cancel();
    if (stopped || documentRef.hidden) return;
    timer = setTimer(() => {
      timer = null;
      if (stopped || documentRef.hidden) return;
      last = now();
      refresh();
      schedule();
    }, Math.max(0, intervalMs - (now() - last)));
  };
  documentRef.addEventListener('visibilitychange', schedule);
  schedule();
  return () => {
    stopped = true;
    cancel();
    documentRef.removeEventListener('visibilitychange', schedule);
  };
}
