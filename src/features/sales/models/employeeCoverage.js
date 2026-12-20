// V19.62: one eligibility policy for personal/ranking filters. No hard-coded names.
export function hasSalesActivity(row) {
  return Boolean(row && (Number(row.orders) > 0 || (Number.isFinite(row.revenueThb) && row.revenueThb !== 0)));
}
function hasEmployeeIdentity(person) {
  const id = person?.id ?? person?.employeeId;
  return typeof id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(id) &&
    typeof person?.name === 'string' && Boolean(person.name.trim());
}
export function isKnownEmployee(person) {
  return hasEmployeeIdentity(person) && (person.id ?? person.employeeId) !== '__unassigned__' &&
    !person.name.startsWith('Nhân viên ngoài danh sách (');
}
export function mergeEmployeeRoster(roster = [], reportRows = [], allowReportPeople = true, includeSaleGroups = false) {
  // Sale already displayed real report groups such as "Chưa phân công".
  // Keep that behavior only for Sale; Marketing filters actual named employees.
  const valid = includeSaleGroups ? hasEmployeeIdentity : isKnownEmployee;
  const people = new Map();
  for (const person of roster) if (valid(person)) people.set(person.id, person);
  if (allowReportPeople) for (const row of reportRows) {
    if (!valid(row)) continue;
    const current = people.get(row.employeeId);
    if (!current) people.set(row.employeeId, { id: row.employeeId, name: row.name, avatarUrl: row.avatarUrl || null });
    else if (!current.avatarUrl && row.avatarUrl) people.set(current.id, { ...current, avatarUrl: row.avatarUrl });
  }
  return [...people.values()].sort((a, b) => a.name.localeCompare(b.name, 'vi') || a.id.localeCompare(b.id));
}
// Map monthly targets to employee IDs. "assigned" means at least one real positive
// goal; a total is displayed only when each month has a complete positive goal.
export function summarizeEmployeeTargets(targetMaps = [], months = []) {
  const ids = new Set();
  for (const [index, targets] of targetMaps.entries()) {
    const suffix = ':' + months[index];
    for (const [key, value] of Object.entries(targets || {})) if (
      key.endsWith(suffix) && Number.isSafeInteger(value) && value > 0
    ) ids.add(key.slice(0, -suffix.length));
  }
  const totals = Object.create(null);
  for (const id of ids) {
    const values = months.map((month, index) => targetMaps[index]?.[id + ':' + month]);
    if (values.length && values.every(value => Number.isSafeInteger(value) && value > 0)) {
      const total = values.reduce((sum, value) => sum + value, 0);
      if (Number.isSafeInteger(total)) totals[id] = total;
    }
  }
  return { targetEmployeeIds: [...ids], targetVndByEmployee: totals };
}

export function eligibleEmployees(people, reportRows, assignedIds = [], selectedIds = []) {
  const eligible = new Set([...assignedIds, ...selectedIds]);
  for (const row of reportRows) if (hasSalesActivity(row)) eligible.add(row.employeeId);
  return people.filter(person => eligible.has(person.id));
}

// No new revenue is invented: a named roster member with no matching record
// in a successfully loaded complete report has zero successful orders/sales
// *in that period*. An unavailable report must never generate placeholder rows.
export function rankingRowsForEmployees(report, people, selectedIds = null) {
  if (!report) return [];
  const rowsById = new Map(report.rows.map(row => [row.employeeId, row]));
  const selected = selectedIds === null ? null : new Set(selectedIds);
  return people.filter(person => selected === null || selected.has(person.id)).map(person => {
    const original = rowsById.get(person.id);
    const targetVnd = (Object.hasOwn(report.targetVndByEmployee || {}, person.id) ? report.targetVndByEmployee[person.id] : original?.targetVnd) ?? null;
    return original
      ? { ...original, name: person.name, avatarUrl: person.avatarUrl || original.avatarUrl, targetVnd }
      : { employeeId: person.id, name: person.name, avatarUrl: person.avatarUrl || null,
        revenueThb: 0, orders: 0, targetVnd, completion: null };
  }).sort((a, b) => b.revenueThb - a.revenueThb || a.name.localeCompare(b.name, 'vi') || a.employeeId.localeCompare(b.employeeId));
}
