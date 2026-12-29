// Presentation only. Report sales and current order-list prices/counts must
// remain separate. Missing data is unknown, never an invented zero.
export function dayOrderOverview(daySummary, data, orders, systemIds) {
  const reportCount = daySummary?.orders ?? (systemIds === undefined ? data?.expectedCount : null) ?? null;
  const detailCount = data ? orders.length : null;
  const amountMissing = Boolean(data && orders.some(order => order.amountThb == null));
  const detailAmount = data && !amountMissing ? orders.reduce((sum, order) => sum + (order.amountThb || 0), 0) : null;
  const reportAmount = daySummary?.recorded ? daySummary.revenueThb ?? null : null;
  const countMismatch = reportCount != null && detailCount != null && reportCount !== detailCount;
  const apiMismatch = Boolean(data && systemIds === undefined && data.expectedCount != null && daySummary?.orders != null && daySummary.orders !== data.expectedCount);
  return {
    reportCount, detailCount, reportAmount, detailAmount, amountMissing, countMismatch, apiMismatch,
    adjustment: daySummary?.temporaryForecast ? 'Dự kiến' : daySummary?.temporaryAdjusted ? 'Điều chỉnh tạm' : '',
  };
}

// Color is decorative; retain the actual Pancake statusName in UI, filters, CSV.
export function dayOrderStatusTone(status) {
  if ([5, 6, 7].includes(status)) return 'cancelled';
  if ([4, 11, 12, 15, 17, 20].includes(status)) return 'pending';
  if ([1, 2, 3, 8, 9, 13, 16].includes(status)) return 'confirmed';
  return 'neutral';
}
