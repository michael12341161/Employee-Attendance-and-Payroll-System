function namePart(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/<br\s*\/?\s*>/gi, ' ').replace(/\bundefined\b/gi, '').replace(/\s+/g, ' ').trim();
}

export function employeeDisplayName(employee) {
  const first = namePart(employee?.first_name);
  const last = namePart(employee?.last_name);
  const fullName = namePart(employee?.full_name) || namePart(employee?.employee_name);
  const id = employee?.employee_id;
  return (first && last ? `${first} ${last}` : fullName || first || last) ||
    (id ? `Employee #${id}` : 'Name unavailable');
}

export function employeeNameHtml(employee, format) {
  const name = employeeDisplayName(employee);
  return (format ? format(name) : name)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
