export const TARGET_SYNC_PENDING = 'Đang đồng bộ mục tiêu.';
export function isTargetDbUnavailable(error) {
  return ['TARGET_DB_UNAVAILABLE', 'DATABASE_UNAVAILABLE'].includes(error?.response?.data?.code);
}

// Keep the last successful targets only for the identical month/role or range.
// Missing data is never represented by a fabricated empty target map.
export function targetResult(previous, key, result, error = '', offlineError = true) {
  if (error) {
    return { key, targets: previous.key === key ? previous.targets : null, canEdit: false, error, targetOffline: offlineError };
  }
  const offline = result.targetOffline === true;
  return { key, targets: result.targets, canEdit: result.canEdit && !offline, error: offline ? TARGET_SYNC_PENDING : '', targetOffline: offline };
}

export function rankingTargetMonths(team, start, end) {
  if (team === 'sale' && start.slice(0, 7) !== end.slice(0, 7)) return [];
  const months = [];
  const date = new Date(start.slice(0, 7) + '-01T00:00:00.000Z');
  if (!Number.isFinite(date.getTime())) return months;
  while (date.toISOString().slice(0, 7) <= end.slice(0, 7) && months.length <= 13) {
    months.push(date.toISOString().slice(0, 7));
    date.setUTCMonth(date.getUTCMonth() + 1);
  }
  return months;
}

import { summarizeEmployeeTargets } from './employeeCoverage.js';
export function attachRankingTargets(report, state, months, key) {
  if (!report) return null;
  const current = state.key === key ? state : null;
  const maps = current?.targets;
  const coverage = summarizeEmployeeTargets(maps || [], months);
  return {
    ...report, ...coverage,
    rows: report.rows.map(row => ({ ...row, targetVnd: coverage.targetVndByEmployee[row.employeeId] ?? null })),
    targetError: Boolean(current?.error),
    targetOffline: current?.targetOffline === true,
    targetErrorMessage: current?.error || '',
    targetCached: Boolean(current?.error && maps),
    targetPending: months.length > 0 && !current,
  };
}
