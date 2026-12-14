import { baseApiUrl } from '../shared/api.js';
import { employeeDisplayName } from '../shared/employee-name.js';

const money = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' });
const dateFormat = new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeZone: 'UTC' });
const timestampFormat = new Intl.DateTimeFormat('en-PH', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila'
});

export function payrollTimestamp(value) {
  const text = String(value ?? '').trim().replace(' ', 'T');
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(text)) return NaN;
  return Date.parse(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(text) ? text : text + '+08:00');
}

export function formatPayrollTimestamp(value) {
  const timestamp = payrollTimestamp(value);
  return Number.isFinite(timestamp) ? timestampFormat.format(timestamp) : '';
}

const number = value => Number.isFinite(Number(value)) ? Number(value) : 0;
const round = value => Math.round(value * 100) / 100;

function dateLabel(value) {
  const date = new Date(String(value ?? '').slice(0, 10) + 'T00:00:00Z');
  return Number.isNaN(date.getTime()) ? '' : dateFormat.format(date);
}

export async function getPayslipAttendance(record, signal) {
  const body = new FormData();
  body.append('operation', 'calculatePayrollDeductions');
  body.append('json', JSON.stringify({
    employee_id: record.employee_id, start_date: record.payroll_period_start, end_date: record.payroll_period_end
  }));
  try {
    const { data } = await axios.post(`${baseApiUrl}/attendance-deductions.php`, body, { signal, withCredentials: true });
    return data?.summary ?? null;
  } catch {
    return null;
  }
}

export function payslipAmounts(record, attendance = record.attendance_deductions) {
  const totalDeductions = number(record.deductions ?? record.total_deductions);
  const netPay = number(record.net_pay);
  const grossPay = round(netPay + totalDeductions);
  const earnings = [['Basic pay', number(record.basic_salary)], ['Overtime pay', number(record.overtime_pay)]];
  const adjustment = round(grossPay - earnings[0][1] - earnings[1][1]);
  if (adjustment) earnings.push(['Other pay adjustments', adjustment]);

  const deductions = [
    ['SSS', record.sss_deduction],
    ['PhilHealth', record.philhealth_deduction],
    ['Pag-IBIG', record.pagibig_deduction],
    ['Withholding tax', record.tax_deduction],
    ['Late deductions', attendance?.total_late_deduction],
    ['Undertime deductions', attendance?.total_undertime_deduction],
    ['Absence deductions', attendance?.total_absent_deduction]
  ].map(([label, amount]) => [label, amount == null || amount === '' ? null : number(amount)]);
  const remainder = round(totalDeductions - deductions.reduce((sum, [, amount]) => sum + (amount ?? 0), 0));
  const otherLabel = deductions.some(([, amount]) => amount === null) ? 'Unitemized deductions' : 'Other deductions';
  deductions.push([remainder < 0 ? 'Reconciliation adjustment' : otherLabel, remainder]);
  // Payroll reports this component separately, but its total does not charge it again.
  deductions.push(['Provident fund (reference)', record.provident_fund_deduction == null
    ? null : number(record.provident_fund_deduction)]);
  return { earnings, deductions, grossPay, totalDeductions, netPay };
}

export function renderPayslip(record, { employee = record, batch, attendance = record.attendance_deductions } = {}) {
  const { earnings, deductions, grossPay, totalDeductions, netPay } = payslipAmounts(record, attendance);
  const canvas = document.createElement('canvas');
  canvas.width = 1000;
  const extraHeight = Math.max(0, deductions.length - 6) * 46;
  canvas.height = 1060 + extraHeight;
  const ctx = canvas.getContext('2d');
  canvas.setAttribute('role', 'img');
  const left = 54;
  const right = 946;
  const blue = '#16447b';
  const ink = '#17253a';
  const muted = '#42536b';
  const line = '#d7dee8';

  function text(value, x, y, { size = 22, weight = 400, color = ink, align = 'left', max = 420 } = {}) {
    ctx.fillStyle = color;
    ctx.font = `${weight} ${size}px Arial, sans-serif`;
    ctx.textAlign = align;
    ctx.fillText(String(value ?? ''), x, y, max);
  }

  function box(x, y, width, height, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, width, height);
  }

  function rule(x, end, y) {
    box(x, y, end - x, 1, line);
  }

  function entries(rows, x, end, y) {
    for (const [label, amount] of rows) {
      text(label, x, y, { max: end - x - 130 });
      text(amount === null ? 'Unavailable' : money.format(amount), end, y, { align: 'right', max: 128 });
      rule(x, end, y + 14);
      y += 46;
    }
  }

  box(0, 0, canvas.width, canvas.height, '#fff');
  box(0, 0, canvas.width, 156, blue);
  text('UNITOP', left, 62, { size: 33, weight: 700, color: '#fff' });
  text('PAYSLIP', left, 119, { size: 41, weight: 700, color: '#fff' });
  const status = String(record.status || batch?.status || '').toLowerCase();
  const statusLabel = status ? status.charAt(0).toUpperCase() + status.slice(1) : '';
  if (statusLabel) text(statusLabel, right, 118, { size: 23, color: '#fff', align: 'right' });

  const end = dateLabel(record.payroll_period_end || batch?.payroll_period_end);
  const start = dateLabel(record.payroll_period_start || batch?.payroll_period_start);
  const period = [...new Set([start, end].filter(Boolean))].join(' – ');
  const id = record.employee_id ?? employee.employee_id;
  const year = String(record.payroll_period_end || batch?.payroll_period_end || '').slice(0, 4);
  const idLabel = id == null ? '' : `EMP${/^\d{4}$/.test(year) ? year : new Date().getFullYear()}-${String(id).padStart(3, '0')}`;
  const paid = status === 'paid';
  const paidDate = paid ? dateLabel(record.paid_at || batch?.paid_at) : '';
  const processedTime = formatPayrollTimestamp(record.created_at || batch?.created_at);
  const reference = batch?.batch_id != null ? `Batch #${batch.batch_id}`
    : record.payroll_id != null ? `Payroll #${record.payroll_id}` : '';

  canvas.setAttribute('aria-label', [
    `Unitop payslip for ${employeeDisplayName(employee)}`, idLabel, period, statusLabel, processedTime && `Processed ${processedTime} PHT`,
    ...earnings.map(([label, amount]) => `${label} ${money.format(amount)}`),
    ...deductions.map(([label, amount]) => `${label} ${amount === null ? 'unavailable' : money.format(amount)}`),
    `Gross pay ${money.format(grossPay)}`, `Total deductions ${money.format(totalDeductions)}`, `Net pay ${money.format(netPay)}`
  ].filter(Boolean).join('. '));

  text('EMPLOYEE', left, 201, { size: 17, weight: 700, color: muted });
  text(employeeDisplayName(employee), left, 237, { size: 27, weight: 700 });
  text([idLabel, record.department || employee.department].filter(Boolean).join('  |  '), left, 275, { color: muted });
  text('PAY PERIOD', 523, 201, { size: 17, weight: 700, color: muted });
  text(period || 'Unavailable', 523, 237, { size: 25, weight: 700 });
  text([reference, paidDate ? `Paid ${paidDate}` : ''].filter(Boolean).join('  |  '), 523, 270, { size: 19, color: muted });
  if (processedTime) text(`Processed ${processedTime} PHT`, 523, 299, { size: 18, color: muted });

  box(left, 314, 420, 46, '#eaf1f8');
  box(526, 314, 420, 46, '#eaf1f8');
  text('EARNINGS', left + 14, 345, { size: 18, weight: 700, color: blue });
  text('DEDUCTIONS', 540, 345, { size: 18, weight: 700, color: blue });
  entries(earnings, left + 14, 460, 394);
  entries(deductions, 540, right - 14, 394);
  if (record.total_overtime_hours != null) {
    text(`Overtime hours: ${number(record.total_overtime_hours)}`, left + 14, 550, { size: 18, color: muted });
  }

  if (attendance?.total_work_days != null) {
    text(`Work days: ${number(attendance.total_work_days)}`, left + 14, 586, { size: 18, color: muted });
  }

  rule(left, right, 689 + extraHeight);
  text('Gross pay', left, 733 + extraHeight, { weight: 700 });
  text(money.format(grossPay), right, 733 + extraHeight, { weight: 700, align: 'right' });
  text('Total deductions', left, 777 + extraHeight, { weight: 700 });
  text(money.format(totalDeductions), right, 777 + extraHeight, { weight: 700, align: 'right' });
  box(left, 806 + extraHeight, right - left, 74, blue);
  text('NET PAY', left + 20, 853 + extraHeight, { size: 26, weight: 700, color: '#fff' });
  text(money.format(netPay), right - 20, 853 + extraHeight, { size: 33, weight: 700, color: '#fff', align: 'right' });

  rule(left, 380, 978 + extraHeight);
  rule(620, right, 978 + extraHeight);
  text('Prepared by', left, 1009 + extraHeight, { size: 18, color: muted });
  text('Employee acknowledgment', right, 1009 + extraHeight, { size: 18, color: muted, align: 'right' });
  return canvas;
}

export function payslipFilename(record, employee = record, extension = 'png') {
  const name = String(employee.last_name || 'employee').replace(/[^a-z0-9]+/gi, '_').replace(/^_+|_+$/g, '').toLowerCase() || 'employee';
  const id = String(record.employee_id ?? employee.employee_id ?? '').replace(/[^0-9]/g, '');
  const period = String(record.payroll_period_end || 'period').replace(/[^0-9a-z-]/gi, '');
  return `payslip_${[name, id, period].filter(Boolean).join('_')}.${extension}`;
}

export function downloadPayslipImage(canvas, filename) {
  const link = document.createElement('a');
  link.href = canvas.toDataURL('image/png');
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
}
