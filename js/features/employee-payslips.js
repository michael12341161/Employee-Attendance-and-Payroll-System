import { downloadPayslipImage, formatPayrollTimestamp, getPayslipAttendance, payrollTimestamp, payslipFilename, renderPayslip } from './payslip-document.js';
import { baseApiUrl } from '../shared/api.js';
import { showToast } from '../shared/toast.js';

let __payslipsView = 'active';
let payslipOrder = 'newest';
const listRequests = new WeakMap();

function comparePayslips(left, right, direction) {
  const sortTime = row => {
    const processed = payrollTimestamp(row.created_at);
    return Number.isFinite(processed) ? processed : Date.parse(row.payroll_period_end ?? '');
  };
  const leftTime = sortTime(left);
  const rightTime = sortTime(right);
  if (Number.isFinite(leftTime) !== Number.isFinite(rightTime)) return Number.isFinite(leftTime) ? -1 : 1;
  return ((leftTime - rightTime) || ((Number(left.payroll_id) || 0) - (Number(right.payroll_id) || 0))) * direction;
}

export async function renderPayslips(user) {
  const el = document.getElementById('payslips');
  if (!el) return;
  const order = document.getElementById('ps-order');
  const active = document.getElementById('ps-active-btn');
  const history = document.getElementById('ps-history-btn');
  const archived = getPayslipsView() === 'history';
  const endpoint = `${baseApiUrl}/payroll.php`;
  const controller = new AbortController();
  listRequests.get(el)?.abort();
  listRequests.set(el, controller);
  const { signal } = controller;
  let rows = [];

  function paint() {
    const direction = payslipOrder === 'oldest' ? 1 : -1;
    rows.sort((left, right) => comparePayslips(left, right, direction));
    if (!rows.length) {
      el.textContent = archived ? 'No payslip history.' : 'No active payslips. Switch to History to view archived payslips.';
      return;
    }
    el.innerHTML = `<ul class="divide-y max-h-72 overflow-y-auto">${rows.map((record, index) => {
      const paid = record.status === 'paid';
      const badge = paid ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700';
      const processed = formatPayrollTimestamp(record.created_at);
      const paidAt = paid ? formatPayrollTimestamp(record.paid_at) : '';
      const archivedAt = archived ? formatPayrollTimestamp(record.generated_at) : '';
      const action = (name, label, color = 'text-primary-700') =>
        `<button type="button" class="${color} hover:underline" data-action="${name}" data-index="${index}">${label}</button>`;
      return `<li class="flex flex-wrap items-center justify-between gap-3 py-3">
        <div class="space-y-1 text-sm text-gray-600">
          <span class="inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${badge}">${paid ? 'Paid' : 'Processed'}</span>
          <p>${processed ? `Processed: ${processed} PHT` : 'Processing time unavailable'}</p>
          ${paidAt ? `<p>Paid: ${paidAt} PHT</p>` : ''}
          ${archivedAt ? `<p>Archived: ${archivedAt} PHT</p>` : ''}
        </div>
        <div class="flex flex-wrap items-center gap-3">
          ${action('view', 'View')}
          ${paid ? action('download', 'Download') : '<span class="text-gray-400">Download</span>'}
          ${archived ? action('restore', 'Restore', 'text-red-700')
            : paid && record.payroll_id != null ? action('done', 'Done', 'text-red-700') : '<span class="text-gray-400">Done</span>'}
        </div>
      </li>`;
    }).join('')}</ul>`;
  }

  function selectView(view) {
    setPayslipsView(view);
    updatePayslipViewButtons();
    void renderPayslips(user);
  }

  active.onclick = () => selectView('active');
  history.onclick = () => selectView('history');
  updatePayslipViewButtons();
  order.value = payslipOrder;
  order.onchange = () => {
    payslipOrder = order.value;
    if (rows.length) paint();
  };
  el.onclick = async event => {
    const button = event.target.closest('[data-action]');
    const record = rows[Number(button?.dataset.index)];
    if (!record) return;
    button.disabled = true;
    try {
      switch (button.dataset.action) {
        case 'view': await viewEmployeePayslip(record, user); break;
        case 'download': await downloadEmployeePayslip(record, user); break;
        case 'done':
          await archiveEmployeePayslip(user, record);
          if (!signal.aborted) await renderPayslips(user);
          break;
        case 'restore':
          await restoreEmployeePayslip(user, record.payroll_id);
          if (!signal.aborted) await renderPayslips(user);
          break;
      }
    } finally {
      button.disabled = false;
    }
  };

  el.textContent = 'Loading payslips?';
  try {
    const load = operation => axios.get(endpoint, { params: { operation, employee_id: user.employee_id }, signal }).then(({ data }) => {
      if (!Array.isArray(data)) throw new Error('Invalid payslip response.');
      return data;
    });
    if (archived) {
      rows = await load('listPayslipHistory');
    } else {
      const [current, historyRows] = await Promise.all([load('getPayrolls'), load('listPayslipHistory')]);
      const archivedIds = new Set(historyRows.map(record => String(record.payroll_id)));
      rows = current.filter(record => !archivedIds.has(String(record.payroll_id)));
    }
    if (!signal.aborted && el.isConnected) paint();
  } catch {
    if (!signal.aborted) el.textContent = 'Unable to load payslips.';
  }
}

async function archiveEmployeePayslip(user, payroll){
  if (!payroll || String(payroll.status) !== 'paid') { showToast('Payslip must be paid before archiving', 'warning'); return; }
  try {
    const fd = new FormData();
    fd.append('operation', 'archivePayslip');
    fd.append('json', JSON.stringify({ payroll_id: payroll.payroll_id, employee_id: user.employee_id, generated_by: user.user_id || null }));
    const res = await axios.post(`${baseApiUrl}/payroll.php`, fd);
    if (res.data && res.data.success) {
      showToast('Payslip archived to history', 'success');
    } else {
      const errorMsg = res.data && res.data.message ? res.data.message : 'Failed to archive payslip';
      console.error('Archive payslip failed:', res.data);
      showToast(`Failed to archive payslip: ${errorMsg}`, 'error');
    }
  } catch (e) {
    console.error('archivePayslip error', e);
    const errorMsg = e.response && e.response.data && e.response.data.message ? e.response.data.message : e.message;
    showToast(`Failed to archive payslip: ${errorMsg}`, 'error');
  }
}

async function restoreEmployeePayslip(user, payrollId){
  try {
    const fd = new FormData();
    fd.append('operation', 'deletePayslipHistory');
    fd.append('json', JSON.stringify({ payroll_id: payrollId, employee_id: user.employee_id }));
    const res = await axios.post(`${baseApiUrl}/payroll.php`, fd);
    if (res.data && res.data.success) {
      showToast('Payslip restored to active', 'success');
    } else {
      const errorMsg = res.data && res.data.message ? res.data.message : 'Failed to restore payslip';
      console.error('Restore payslip failed:', res.data);
      showToast(`Failed to restore payslip: ${errorMsg}`, 'error');
    }
  } catch (e) {
    console.error('restorePayslip error', e);
    const errorMsg = e.response && e.response.data && e.response.data.message ? e.response.data.message : e.message;
    showToast(`Failed to restore payslip: ${errorMsg}`, 'error');
  }
}

async function downloadEmployeePayslip(record, employee) {
  try {
    const attendance = await getPayslipAttendance(record);
    downloadPayslipImage(renderPayslip(record, { employee, attendance }), payslipFilename(record, employee));
  } catch (error) {
    console.error('Failed to download payslip:', error);
    showToast('Could not download the payslip.', 'error');
  }
}

function ensurePayslipModal(){
  let modal = document.getElementById('payslip-modal');
  if (modal) return;
  const html = `
    <div id="payslip-modal" class="portal-modal fixed inset-0 hidden z-50">
      <div class="absolute inset-0 bg-black/50" data-close="true"></div>
      <div class="relative mx-auto my-16 w-full max-w-3xl px-4">
        <div class="bg-white rounded-lg shadow max-h-[85vh] overflow-y-auto">
          <div class="flex items-center justify-between border-b px-4 py-3">
            <h5 class="font-semibold">Payslip</h5>
            <button class="text-gray-500 text-xl" data-close="true">×</button>
          </div>
          <div class="p-4">
            <img id="pslip-img" alt="Payslip" class="w-full h-auto block" />
          </div>
          <div class="flex justify-end gap-2 border-t px-4 py-3">
            <button class="px-3 py-2 text-sm rounded border" data-close="true">Close</button>
          </div>
        </div>
      </div>
    </div>`;
  document.body.insertAdjacentHTML('beforeend', html);
  modal = document.getElementById('payslip-modal');
  modal.querySelectorAll('[data-close="true"]').forEach(el => el.addEventListener('click', () => modal.classList.add('hidden')));
}

function openPayslipModal(dataUrl){
  ensurePayslipModal();
  const modal = document.getElementById('payslip-modal');
  const img = document.getElementById('pslip-img');
  if (img) img.src = dataUrl;
  if (modal) modal.classList.remove('hidden');
}

async function viewEmployeePayslip(record, employee) {
  try {
    const attendance = await getPayslipAttendance(record);
    openPayslipModal(renderPayslip(record, { employee, attendance }).toDataURL('image/png'));
  } catch (error) {
    console.error('Failed to view payslip:', error);
    showToast('Could not open the payslip.', 'error');
  }
}

// Build a comprehensive lowercase search text for a payslip, including date tokens in multiple formats
function payslipSearchText(p){
  try {
    const base = [
      p.payroll_period_start, p.payroll_period_end, p.status, p.created_at, p.paid_at,
      p.net_pay, p.basic_salary, p.overtime_pay, p.first_name, p.last_name
    ].map(v => String(v || ''));
    const tokens = []
      .concat(dateTokens(p.payroll_period_start))
      .concat(dateTokens(p.payroll_period_end))
      .concat(dateTokens(p.created_at))
      .concat(dateTokens(p.paid_at));
    return base.concat(tokens).join(' ').toLowerCase();
  } catch { return ''; }
}

function dateTokens(val){
  const out = [];
  try {
    if (!val) return out;
    const d = new Date(val);
    if (isNaN(d.getTime())) return out;
    const pad2 = (n) => String(n).padStart(2, '0');
    const yyyy = d.getFullYear();
    const mm = pad2(d.getMonth() + 1);
    const dd = pad2(d.getDate());
    const monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];
    const month = monthNames[d.getMonth()];
    const mon = month.slice(0,3);

    // Common formats
    out.push(`${yyyy}-${mm}-${dd}`); // ISO date
    out.push(`${yyyy}-${mm}`);
    out.push(`${mm}/${dd}/${yyyy}`); // US
    out.push(`${dd}/${mm}/${yyyy}`); // EU
    out.push(`${mm}/${yyyy}`);
    out.push(`${month} ${yyyy}`);
    out.push(`${mon} ${yyyy}`);
    out.push(String(yyyy));

    // Localized date
    try { out.push(d.toLocaleDateString()); } catch {}
  } catch {}
  return out;
}

// Payslip Done/History helpers and view state
function getPayslipsView(){ try { return __payslipsView === 'history' ? 'history' : 'active'; } catch { return 'active'; } }
function setPayslipsView(v){ __payslipsView = v === 'history' ? 'history' : 'active'; }
function updatePayslipViewButtons(){
  const act = document.getElementById('ps-active-btn');
  const hist = document.getElementById('ps-history-btn');
  if (!act || !hist) return;
  const active = getPayslipsView() === 'active';
  act.className = 'px-2 py-1 text-xs rounded border ' + (active ? 'bg-primary-600 text-white' : 'bg-white text-gray-700');
  hist.className = 'px-2 py-1 text-xs rounded border ' + (!active ? 'bg-primary-600 text-white' : 'bg-white text-gray-700');
}

function payslipDoneKey(employeeId){ return `intro_emp_payslips_done_${employeeId}`; }
function loadDonePayslips(employeeId){
  try {
    const raw = localStorage.getItem(payslipDoneKey(employeeId));
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch { return []; }
}
function saveDonePayslips(employeeId, list){
  try { localStorage.setItem(payslipDoneKey(employeeId), JSON.stringify(list || [])); } catch {}
}
function isPayslipDone(employeeId, payrollId){
  return loadDonePayslips(employeeId).some(x => String(x.payroll_id) === String(payrollId));
}
function markPayslipDone(employeeId, payroll){
  if (!payroll || !payroll.payroll_id) return;
  const list = loadDonePayslips(employeeId);
  if (!list.some(x => String(x.payroll_id) === String(payroll.payroll_id))) {
    list.unshift({ payroll_id: payroll.payroll_id, payroll: payroll, done_at: new Date().toISOString() });
    saveDonePayslips(employeeId, list);
  }
}
function restorePayslip(employeeId, payrollId){
  const list = loadDonePayslips(employeeId).filter(x => String(x.payroll_id) !== String(payrollId));
  saveDonePayslips(employeeId, list);
}
