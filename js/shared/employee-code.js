export function formatEmployeeCode(employeeId) {
  const year = new Date().getFullYear();
  const number = Number(employeeId) || 0;
  return `EMP${year}-${String(number).padStart(3, '0')}`;
}
