import { formatEmployeeCode } from '../shared/employee-code.js';
import { employeeNameHtml } from '../shared/employee-name.js';

const dayFormat = new Intl.DateTimeFormat('en-PH', { day: 'numeric', weekday: 'short', timeZone: 'UTC' });
const monthFormat = new Intl.DateTimeFormat('en-PH', { month: 'long', year: 'numeric', timeZone: 'UTC' });

function escapeText(value) {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function clock(value) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/.exec(value || '');
  if (!match || value === '00:00:00' || value === '00:00') return null;
  const hour = Number(match[1]);
  return { hour, text: `${hour % 12 || 12}:${match[2]}` };
}

function displayClock(value) {
  const time = clock(value);
  return time ? `${time.text} ${time.hour < 12 ? 'AM' : 'PM'}` : '';
}

function durationCells(minutes) {
  return minutes == null ? '<td></td><td></td>' : `<td>${Math.floor(minutes / 60)}</td><td>${minutes % 60}</td>`;
}

export function renderDailyTimeRecord({ employee, startDate, endDate, attendance, undertime, overtime, settings, leaves = [] }) {
  const records = new Map(attendance.map(row => [row.attendance_date, row]));
  const approvedLeaves = leaves.filter(row => row.status === 'approved');
  const minutesByDate = new Map();
  for (const row of undertime ?? []) {
    const minutes = Math.round(Number(row.hours) * 60);
    if (row.status === 'approved' && Number.isFinite(minutes) && minutes >= 0) {
      minutesByDate.set(row.work_date, (minutesByDate.get(row.work_date) || 0) + minutes);
    }
  }

  const months = new Map();
  const date = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  for (; date <= end; date.setUTCDate(date.getUTCDate() + 1)) {
    const key = date.toISOString().slice(0, 10);
    const monthKey = key.slice(0, 7);
    if (!months.has(monthKey)) {
      months.set(monthKey, { name: monthFormat.format(date), rows: [], total: 0 });
    }
    const month = months.get(monthKey);
    const record = records.get(key);
    const leave = approvedLeaves.find(row => key >= row.start_date && key <= (row.end_date || row.start_date));
    const status = record?.status || (leave ? 'Leave' : '');
    const remarks = String(record?.remarks ?? '')
      .replace(/\s*\[(?:emergency_scan_used|resume_scan)\b[^\]]*\]\s*/gi, ' ')
      .trim() || leave?.leave_type;
    const arrival = clock(record?.time_in);
    const departure = clock(record?.time_out);
    const minutes = minutesByDate.get(key);
    month.total += minutes || 0;

    month.rows.push(`<tr>
      <th scope="row">${dayFormat.format(date)}</th>
      <td>${arrival && arrival.hour < 12 ? arrival.text : ''}</td>
      <td>${departure && departure.hour < 12 ? departure.text : ''}</td>
      <td>${arrival && arrival.hour >= 12 ? arrival.text : ''}</td>
      <td>${departure && departure.hour >= 12 ? departure.text : ''}</td>
      ${durationCells(minutes)}
      <td class="dtr-status">${escapeText(status)}${remarks ? `<br><small>${escapeText(remarks)}</small>` : ''}</td>
    </tr>`);
  }

  const start = displayClock(settings?.standard_work_start_time);
  const endTime = displayClock(settings?.standard_work_end_time);
  const company = String(settings?.company_name || '').trim();
  const companyName = company && company !== 'My Company' ? company : 'Unitop';
  const overtimeRows = (overtime ?? []).map(row => `<tr>
    <th scope="row">${escapeText(row.work_date)}</th><td>${displayClock(row.start_time)}</td><td>${displayClock(row.end_time)}</td>
    <td>${escapeText(row.hours)}</td><td class="dtr-status">${escapeText(row.status)}</td>
  </tr>`).join('');

  return `<div class="dtr-document">
    ${[...months.values()].map(month => `<section class="dtr-month">
      <header class="dtr-heading">
        <p>${escapeText(companyName)}</p>
        <h3>Daily Time Record</h3>
        <p>${month.name}</p>
      </header>
      <dl class="dtr-meta">
        <div><dt>Employee</dt><dd>${employeeNameHtml(employee)}</dd></div>
        <div><dt>Employee ID</dt><dd>${employee.employee_id ? formatEmployeeCode(employee.employee_id) : "?"}</dd></div>
        <div><dt>Department</dt><dd>${escapeText(employee.department || '—')}</dd></div>
        ${start && endTime ? `<div><dt>Standard hours</dt><dd>${start} – ${endTime}</dd></div>` : ''}
      </dl>
      <div class="dtr-table-scroll" role="region" tabindex="0" aria-label="Attendance for ${month.name}">
        <table class="dtr-table">
          <thead>
            <tr><th scope="col" rowspan="2">Day</th><th colspan="2" scope="colgroup">AM</th><th colspan="2" scope="colgroup">PM</th><th colspan="2" scope="colgroup">Approved undertime</th><th scope="col" rowspan="2">Status</th></tr>
            <tr><th scope="col">Arrival</th><th scope="col">Departure</th><th scope="col">Arrival</th><th scope="col">Departure</th><th scope="col">Hours</th><th scope="col">Minutes</th></tr>
          </thead>
          <tbody>${month.rows.join('')}</tbody>
          <tfoot><tr><th colspan="5" scope="row">Period total</th>${durationCells(undertime ? month.total : null)}<td></td></tr></tfoot>
        </table>
      </div>
      ${undertime ? '' : '<p class="dtr-note">Approved undertime could not be loaded.</p>'}
      <div class="dtr-signatures"><span>Employee signature</span><span>Verified by</span></div>
    </section>`).join('')}
    ${overtimeRows || !overtime ? `<section class="dtr-month">
      <h3>Overtime Requests</h3>
      ${overtimeRows ? `<div class="dtr-table-scroll" role="region" tabindex="0" aria-label="Overtime requests">
        <table class="dtr-table"><thead><tr><th scope="col">Date</th><th scope="col">Start</th><th scope="col">End</th><th scope="col">Hours</th><th scope="col">Status</th></tr></thead>
        <tbody>${overtimeRows}</tbody></table></div>` : '<p class="dtr-note">Overtime requests could not be loaded.</p>'}
    </section>` : ''}
  </div>`;
}
