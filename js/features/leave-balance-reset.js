import { baseApiUrl } from '../shared/api.js';
import { employeeNameHtml, employeeDisplayName } from '../shared/employee-name.js';
import { formatEmployeeCode } from '../shared/employee-code.js';
import { showToast } from '../shared/toast.js';

const endpoint = `${baseApiUrl}/leaves.php`;

export async function render() {
  const app = document.getElementById('app');
  app.innerHTML = `
    <section class="rounded-xl border border-gray-200 bg-white p-4 sm:p-6">
      <h2 id="leave-balance-reset-title" class="text-xl font-semibold text-gray-900">Leave Balance Reset</h2>
      <p class="mt-1 text-sm text-gray-600">Restore standard leave credits for an employee. Pending requests still reserve days, and request history is preserved.</p>
      <div class="mt-4 flex flex-wrap items-end justify-between gap-3">
        <label class="grid w-full max-w-md gap-1 text-sm font-medium text-gray-700">
          Search employees
          <input type="search" class="min-h-11 rounded-lg border border-gray-300 px-3" placeholder="Name, employee ID, or department" data-search>
        </label>
        <button type="button" data-reset-all disabled class="min-h-11 rounded-lg border border-red-700 px-4 text-sm font-semibold text-red-700 disabled:opacity-50">Reset all balances</button>
      </div>
      <p data-status role="status" class="mt-4 text-sm text-gray-600">Loading employee balances…</p>
      <div data-table hidden class="mt-4 overflow-x-auto rounded-lg border border-gray-200" role="region" aria-labelledby="leave-balance-reset-title" tabindex="0">
        <table class="w-full border-collapse text-sm">
          <thead class="bg-gray-50 text-gray-700">
            <tr>
              <th scope="col" class="px-4 py-3 text-left">Employee</th>
              <th scope="col" class="px-4 py-3 text-left">Department</th>
              <th scope="col" class="px-4 py-3 text-right">Vacation</th>
              <th scope="col" class="px-4 py-3 text-right">Sick</th>
              <th scope="col" class="px-4 py-3 text-right">Birthday</th>
              <th scope="col" class="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody data-employees class="divide-y divide-gray-200"></tbody>
        </table>
      </div>
      <nav data-pagination hidden aria-label="Employee pages" class="mt-4">
        <div class="flex flex-wrap items-center justify-between gap-2 text-sm">
          <p data-page-status aria-live="polite"></p>
          <div class="flex items-center gap-2">
            <button type="button" data-previous class="min-h-11 rounded-lg border px-3 disabled:opacity-50">Prev</button>
            <span data-page-number></span>
            <button type="button" data-next class="min-h-11 rounded-lg border px-3 disabled:opacity-50">Next</button>
          </div>
        </div>
      </nav>
    </section>
    <dialog data-confirm aria-labelledby="leave-balance-dialog-title" class="m-auto max-w-md rounded-xl bg-white p-6 text-gray-900 shadow-xl backdrop:bg-black/40">
      <form method="dialog">
        <h3 id="leave-balance-dialog-title" class="text-lg font-semibold"></h3>
        <p data-confirm-message class="mt-2 text-sm text-gray-600"></p>
        <fieldset data-balance-fields hidden disabled class="mt-4 space-y-3">
          <legend class="text-sm font-semibold">Remaining days</legend>
          <label class="grid gap-1 text-sm">Vacation<input name="remainingVacation" type="number" min="0" max="3650" step="1" required class="min-h-11 rounded-lg border px-3"></label>
          <label class="grid gap-1 text-sm">Sick<input name="remainingSick" type="number" min="0" max="3650" step="1" required class="min-h-11 rounded-lg border px-3"></label>
          <label class="grid gap-1 text-sm">Birthday<input name="remainingBirthday" type="number" min="0" max="3650" step="1" required class="min-h-11 rounded-lg border px-3"></label>
        </fieldset>
        <div class="mt-5 flex justify-end gap-2">
          <button value="cancel" formnovalidate class="min-h-11 rounded-lg border px-4" autofocus>Cancel</button>
          <button value="save" data-save class="min-h-11 rounded-lg bg-primary-600 px-4 font-semibold text-white">Save</button>
        </div>
      </form>
    </dialog>`;
  const table = app.querySelector('[data-table]');
  const list = app.querySelector('[data-employees]');
  const status = app.querySelector('[data-status]');
  const search = app.querySelector('[data-search]');
  const confirm = app.querySelector('[data-confirm]');
  const form = confirm.querySelector('form');
  const fields = form.querySelector('[data-balance-fields]');
  const resetAll = app.querySelector('[data-reset-all]');
  const pagination = app.querySelector('[data-pagination]');
  const previous = pagination.querySelector('[data-previous]');
  const next = pagination.querySelector('[data-next]');
  const pageStatus = pagination.querySelector('[data-page-status]');
  const pageNumber = pagination.querySelector('[data-page-number]');
  const pageSize = 10;
  let employees = [];
  let page = 1;
  let pendingAction;
  let saving = false;

  function paint() {
    const query = search.value.trim().toLowerCase();
    const matches = employees.filter(employee => [
      employeeDisplayName(employee), employee.employee_id, formatEmployeeCode(employee.employee_id), employee.department
    ].some(value => String(value ?? '').toLowerCase().includes(query)));
    status.textContent = matches.length ? '' : 'No matching employees.';
    status.classList.toggle('sr-only', matches.length > 0);
    table.hidden = matches.length === 0;
    const pageCount = Math.max(1, Math.ceil(matches.length / pageSize));
    page = Math.min(page, pageCount);
    const offset = (page - 1) * pageSize;
    const rows = matches.slice(offset, offset + pageSize);
    pagination.hidden = matches.length === 0;
    pageStatus.innerHTML = `Showing <span class="font-medium">${offset + 1}</span>&ndash;<span class="font-medium">${offset + rows.length}</span> of <span class="font-medium">${matches.length}</span>`;
    pageNumber.textContent = `Page ${page} of ${pageCount}`;
    previous.disabled = page === 1;
    next.disabled = page === pageCount;
    resetAll.disabled = saving || employees.length === 0;
    list.innerHTML = rows.map(employee => `
      <tr class="hover:bg-gray-50">
        <th scope="row" class="px-4 py-3 text-left align-middle">
          <span class="block font-semibold text-gray-900">${employeeNameHtml(employee)}</span>
          <span class="block whitespace-nowrap font-normal text-gray-600">${formatEmployeeCode(employee.employee_id)}</span>
        </th>
        <td data-department class="px-4 py-3 text-gray-700"></td>
        <td class="px-4 py-3 text-right tabular-nums">${Number(employee.remainingVacation)}</td>
        <td class="px-4 py-3 text-right tabular-nums">${Number(employee.remainingSick)}</td>
        <td class="px-4 py-3 text-right tabular-nums">${Number(employee.remainingBirthday)}</td>
        <td class="px-4 py-3 text-right">
          <div class="flex justify-end gap-2">
          <button type="button" data-edit="${Number(employee.employee_id)}" class="min-h-11 whitespace-nowrap rounded-lg border px-3 text-sm font-semibold">Edit balance</button>
          <button type="button" data-reset="${Number(employee.employee_id)}" class="min-h-11 whitespace-nowrap rounded-lg border border-primary-600 px-3 text-sm font-semibold text-primary-700">Reset balance</button>
          </div>
        </td>
      </tr>`).join('');
    list.querySelectorAll('[data-department]').forEach((cell, index) => {
      cell.textContent = rows[index].department || '?';
    });
  }

  search.addEventListener('input', () => {
    page = 1;
    paint();
  });
  previous.addEventListener('click', () => {
    page--;
    paint();
  });
  next.addEventListener('click', () => {
    page++;
    paint();
  });

  function openAction(operation, button, employee = null) {
    if (saving) return;
    const editing = operation === 'editLeaveBalance';
    const bulk = operation === 'resetAllLeaveBalances';
    const name = employee ? employeeDisplayName(employee) : '';
    pendingAction = { operation, button, employee };
    confirm.returnValue = '';
    fields.hidden = !editing;
    fields.disabled = !editing;
    if (editing) {
      for (const input of fields.querySelectorAll('input')) input.value = employee[input.name];
    }
    confirm.querySelector('h3').textContent = editing ? 'Edit leave balance' : bulk ? 'Reset all leave balances?' : 'Reset leave balance?';
    confirm.querySelector('[data-confirm-message]').textContent = editing ? name
      : bulk ? `Restore standard credits for all ${employees.length} employees, including employees outside the current search. Pending requests still reserve days.`
      : `Restore standard leave credits for ${name}?`;
    confirm.querySelector('[data-save]').textContent = editing ? 'Save balance' : bulk ? 'Reset all' : 'Reset balance';
    confirm.showModal();
  }

  resetAll.addEventListener('click', () => openAction('resetAllLeaveBalances', resetAll));
  list.addEventListener('click', event => {
    const button = event.target.closest('[data-edit], [data-reset]');
    if (!button) return;
    const employeeId = Number(button.dataset.edit ?? button.dataset.reset);
    const employee = employees.find(row => Number(row.employee_id) === employeeId);
    if (employee) openAction(button.hasAttribute('data-edit') ? 'editLeaveBalance' : 'resetLeaveBalance', button, employee);
  });

  confirm.addEventListener('close', async () => {
    const action = pendingAction;
    pendingAction = null;
    if (confirm.returnValue !== 'save' || !action || saving) return;
    const { operation, button, employee } = action;
    const editing = operation === 'editLeaveBalance';
    const payload = editing ? Object.fromEntries(new FormData(form)) : {};
    if (employee) payload.employee_id = employee.employee_id;
    saving = true;
    button.disabled = true;
    resetAll.disabled = true;
    try {
      const body = new FormData();
      body.append('operation', operation);
      body.append('json', JSON.stringify(payload));
      const { data } = await axios.post(endpoint, body, { withCredentials: true });
      if (!data?.success) throw new Error(data?.message);
      if (employee) Object.assign(employee, data.balances);
      else employees = data.balances;
      showToast(editing ? 'Leave balance updated.' : employee ? 'Leave balance reset.' : `Leave balances reset for ${data.succeeded} employees.`, 'success');
    } catch (error) {
      showToast(error.response?.data?.message || error.message || 'Could not save the leave balance changes.', 'error');
    } finally {
      saving = false;
      if (list.isConnected) {
        paint();
        const focus = employee
          ? list.querySelector(`[data-${editing ? 'edit' : 'reset'}="${Number(employee.employee_id)}"]`)
          : resetAll;
        (focus || search).focus();
      }
    }
  });

  try {
    const { data } = await axios.get(endpoint, { params: { operation: 'listLeaveBalances' }, withCredentials: true });
    if (!Array.isArray(data)) throw new Error();
    employees = data;
    paint();
  } catch {
    status.textContent = 'Could not load employee leave balances.';
  }
}
