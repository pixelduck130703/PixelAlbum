// Use the exact order-detail values, not the report's separately defined revenue.
const hourFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Bangkok', hour: '2-digit', hourCycle: 'h23',
});

export function orderHour(order) {
  const raw = order.createdAtMs;
  if (raw == null || raw === '' || !Number.isFinite(Number(raw)) || Math.abs(Number(raw)) > 8.64e15) return null;
  const hour = Number(hourFormat.formatToParts(Number(raw)).find(part => part.type === 'hour')?.value);
  return Number.isInteger(hour) && hour >= 0 && hour < 24 ? hour : null;
}

export function hourlyOrderStats(orders) {
  const hours = Array.from({length: 24}, (_, hour) => ({hour, count: 0, amount: 0, missing: 0}));
  let unknownTime = 0;
  for (const order of orders) {
    const hour = orderHour(order);
    if (hour === null) { unknownTime++; continue; }
    const bucket = hours[hour];
    bucket.count++;
    if (order.amountThb == null || order.amountThb === '' || !Number.isFinite(Number(order.amountThb))) bucket.missing++;
    else bucket.amount += Number(order.amountThb);
  }
  // Exact common scale, including signed net values. No minimum bar height.
  const maximum = Math.max(0, ...hours.map(h => h.amount));
  const minimum = Math.min(0, ...hours.map(h => h.amount));
  const range = maximum - minimum || 1;
  const zero = maximum || minimum ? maximum / range * 100 : 100;
  return {
    hours: hours.map(h => ({
      ...h,
      top: h.amount >= 0 ? zero - h.amount / range * 100 : zero,
      height: Math.abs(h.amount) / range * 100,
    })),
    zero, unknownTime, missing: hours.reduce((n,h) => n+h.missing,0),
  };
}
