import { baseApiUrl } from './api.js';

const requests = new WeakMap();
const fallbackTypes = ['Birthday Leave', 'Deductible Against Pay', 'Sick Leave', 'Vacation'];

export async function loadLeaveTypeOptions(select, employeeId, current = '') {
  if (!select) return;

  requests.get(select)?.abort();
  const controller = new AbortController();
  requests.set(select, controller);
  const placeholder = new Option(employeeId ? 'Loading leave types...' : 'Select an employee first', '');
  placeholder.disabled = true;
  select.replaceChildren(placeholder);
  select.disabled = true;
  if (!employeeId) return;

  let names;
  try {
    const { data } = await axios.get(`${baseApiUrl}/leave-types.php`, {
      params: { operation: 'listActive', employee_id: employeeId },
      withCredentials: true,
      signal: controller.signal
    });
    names = Array.isArray(data) ? data.map(type => String(type.name || '').trim()).filter(Boolean) : fallbackTypes;
  } catch {
    names = fallbackTypes;
  }
  if (controller.signal.aborted) return;

  placeholder.textContent = names.length ? 'Select leave type' : 'No leave types available';
  names.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
  select.append(...names.map(name => new Option(name, name.toLowerCase())));
  select.value = names.some(name => name.toLowerCase() === current.toLowerCase()) ? current.toLowerCase() : '';
  select.disabled = names.length === 0;
}

const manilaDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' });

export function leaveDateMin(now = new Date()) {
  const parts = manilaDate.formatToParts(now);
  const get = type => parts.find(part => part.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export async function submitLeaveRequest(payload) {
  if (payload.start_date < leaveDateMin()) throw new Error('Leave must start today or later.');
  if (payload.end_date < payload.start_date) throw new Error('The end date must be on or after the start date.');
  const body = new FormData();
  body.append('operation', 'requestLeave');
  body.append('json', JSON.stringify(payload));
  const response = await axios.post(`${baseApiUrl}/leaves.php`, body, { withCredentials: true });
  if (!response.data?.success) throw new Error(response.data?.message || 'Failed to submit leave.');
  return response.data;
}

export function leaveRequestError(error) {
  return error.response?.data?.message || error.message || 'Failed to submit leave.';
}
