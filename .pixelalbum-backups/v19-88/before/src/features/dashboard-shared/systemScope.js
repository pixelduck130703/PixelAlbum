// The 11 actual warehouse names confirmed by the owner on 20/12/2026.
export const SYSTEMS = Object.freeze({
  NTN: Object.freeze(['FELIX','HNG','JYLY','NTC','SKY','SPT']),
  VINNY: Object.freeze(['APEX','BIG BOOM','VALLEY','VINNY','VINCI']),
});
export const SYSTEM_ALL = 'all';
const nameKey = name => String(name || '').trim().replace(/\s+/g, ' ').toUpperCase();
export function warehouseInSystem(system, name) {
  return system === SYSTEM_ALL || (Object.hasOwn(SYSTEMS,system) && SYSTEMS[system].includes(nameKey(name)));
}
export function systemWarehouseOptions(warehouses, system) {
  return warehouses.filter(w => warehouseInSystem(system, w.name));
}
// undefined = all shop; null = cannot determine a complete, unambiguous mapping.
// Never send an empty warehouse filter for a selected system.
export function resolveSystemWarehouseIds(warehouses, system) {
  if (system === SYSTEM_ALL) return undefined;
  if (!Object.hasOwn(SYSTEMS,system)) return null;
  const result = [];
  for (const name of SYSTEMS[system]) {
    const matches = warehouses.filter(w => nameKey(w.name) === name && typeof w.id === 'string' && w.id);
    if (matches.length !== 1) return null;
    result.push(matches[0].id);
  }
  return new Set(result).size === result.length ? result.sort() : null;
}
export function systemWarehouseChoice(choice, options) {
  return choice && options.some(w => w.id === choice) ? choice : '';
}
export function orderInScope(order, warehouseIds) {
  return warehouseIds === undefined || (Array.isArray(warehouseIds) && warehouseIds.includes(String(order.warehouseId || '')));
}
export function scopedTemporaryEmployeeId(employeeId, isSale, system) {
  const base = isSale ? 'sale-assign-' + employeeId : employeeId;
  return system === SYSTEM_ALL ? base : 'system-' + system + '-' + base;
}
