import { showToast } from '../shared/toast.js';
import { baseApiUrl } from '../shared/api.js';
import { toTitleCase } from '../shared/admin-format.js';

// Chart rendering functions
async function renderAttendanceChart() {
  try {
    // Today's only (updates daily)
    const todayStr = new Date().toLocaleDateString('en-CA');

    const [empRes, attRes, leaveRes] = await Promise.all([
      axios.get(`${window.baseApiUrl}/employees.php`, { params: { operation: 'getEmployees' } }),
      axios.get(`${window.baseApiUrl}/attendance.php`, { params: { operation: 'getAttendance', start_date: todayStr, end_date: todayStr } }),
      axios.get(`${window.baseApiUrl}/leaves.php`, { params: { operation: 'listApproved', start_date: todayStr, end_date: todayStr } })
    ]);

    const empList = Array.isArray(empRes.data) ? empRes.data : [];
    const active = empList.filter(e => String(e.status || '').toLowerCase() === 'active');
    const activeIds = new Set(active.map(e => String(e.employee_id)));

    const attRows = Array.isArray(attRes.data) ? attRes.data : [];
    const leaveRows = Array.isArray(leaveRes.data) ? leaveRes.data : [];

    // Category sets for today
    const presentSet = new Set();
    const lateSet = new Set();
    const leaveSet = new Set();
    const undertimeSet = new Set();

    const isToday = (s) => String(s || '').slice(0,10) === todayStr;

    attRows.forEach(r => {
      const eid = String(r.employee_id || '');
      if (!activeIds.has(eid)) return;
      const st = String(r.status || '').toLowerCase();
      const ds = (r.attendance_date || r.date || r.created_at || r.time_in || '').toString().slice(0,10);
      if (ds !== todayStr) return;
      if (st === 'present') presentSet.add(eid);
      else if (st === 'late') lateSet.add(eid);
      else if (st === 'leave') leaveSet.add(eid);
      else if (st === 'undertime') undertimeSet.add(eid);
    });

    // Add approved leaves that include today
    leaveRows.forEach(lr => {
      const s = String(lr.start_date || lr.date || lr.work_date || '').slice(0,10);
      const e = String(lr.end_date || lr.start_date || lr.date || lr.work_date || '').slice(0,10);
      if (!s || !e) return;
      if (s <= todayStr && todayStr <= e) {
        const eid = String(lr.employee_id || '');
        if (activeIds.has(eid)) leaveSet.add(eid);
      }
    });

    const union = new Set([...presentSet, ...lateSet, ...leaveSet, ...undertimeSet]);
    const totalActive = activeIds.size;
    const absentCount = Math.max(0, totalActive - union.size);

    const labels = ['Present', 'Late', 'Absent', 'On Leave', 'Undertime'];
    const data = [presentSet.size, lateSet.size, absentCount, leaveSet.size, undertimeSet.size];

    const ctx = document.getElementById('attendanceChart');
    if (!ctx) return;

    if (window.__adminAttendanceChart) { try { window.__adminAttendanceChart.destroy(); } catch {} }
    window.__adminAttendanceChart = new Chart(ctx, {
      type: 'bar',
      data: {
        labels,
        datasets: [{
          label: 'Count',
          data,
          backgroundColor: ['#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#0ea5e9'],
          borderColor: ['#059669', '#d97706', '#dc2626', '#7c3aed', '#0284c7'],
          borderWidth: 1
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: { y: { beginAtZero: true, ticks: { stepSize: 1 } } },
        plugins: { legend: { display: false } }
      }
    });
  } catch (error) {
    console.error('Error rendering attendance chart:', error);
  }
}

async function renderStatusLineChart() {
  try {
    // Build series from localStorage history (anchored at Aug 25 of current year)
    let hist = [];
    try { const raw = localStorage.getItem('admin_att_trend_hist'); hist = raw ? JSON.parse(raw) : []; if (!Array.isArray(hist)) hist = []; } catch { hist = []; }
    const year = new Date().getFullYear();
    const anchor = new Date(`${year}-08-25T00:00:00`);
    const today = new Date();
    const start = anchor > today ? today : anchor;
    const labels = [];
    const presentArr = [], lateArr = [], absentArr = [], leaveArr = [], utArr = [];
    for (let d = new Date(start); d <= today; d.setDate(d.getDate() + 1)) {
      const ds = d.toLocaleDateString('en-CA');
      const h = hist.find(x => String(x.date) === ds) || { present: 0, late: 0, absent: 0, onLeave: 0, undertime: 0 };
      labels.push(d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }));
      presentArr.push(Number(h.present || 0));
      lateArr.push(Number(h.late || 0));
      absentArr.push(Number(h.absent || 0));
      leaveArr.push(Number(h.onLeave || 0));
      utArr.push(Number(h.undertime || 0));
    }

    const ctx = document.getElementById('statusLineChart');
    if (!ctx) return;

    new Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets: [
          { label: 'Present', data: presentArr, borderColor: '#10b981', backgroundColor: 'rgba(16,185,129,0.15)', tension: 0.3, fill: false, borderWidth: 2, pointRadius: 2 },
          { label: 'Late', data: lateArr, borderColor: '#f59e0b', backgroundColor: 'rgba(245,158,11,0.15)', tension: 0.3, fill: false, borderWidth: 2, pointRadius: 2 },
          { label: 'Absent', data: absentArr, borderColor: '#ef4444', backgroundColor: 'rgba(239,68,68,0.15)', tension: 0.3, fill: false, borderWidth: 2, pointRadius: 2 },
          { label: 'On Leave', data: leaveArr, borderColor: '#8b5cf6', backgroundColor: 'rgba(139,92,246,0.15)', tension: 0.3, fill: false, borderWidth: 2, pointRadius: 2 },
          { label: 'Undertime', data: utArr, borderColor: '#0ea5e9', backgroundColor: 'rgba(14,165,233,0.15)', tension: 0.3, fill: false, borderWidth: 2, pointRadius: 2 }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          y: { beginAtZero: true, ticks: { stepSize: 1 } }
        },
        plugins: { legend: { position: 'top' } }
      }
    });
  } catch (e) {
    console.error('Error rendering status line chart:', e);
  }
}

export async function renderAttendanceChartDaily() {
  try {
    const ctx = document.getElementById('attendanceChart');
    if (!ctx) return;
    const todayStr = new Date().toLocaleDateString('en-CA');
    const [empRes, attRes, leaveRes] = await Promise.all([
      axios.get(`${window.baseApiUrl}/employees.php`, { params: { operation: 'getEmployees' } }),
      axios.get(`${window.baseApiUrl}/attendance.php`, { params: { operation: 'getAttendance', start_date: todayStr, end_date: todayStr } }),
      axios.get(`${window.baseApiUrl}/leaves.php`, { params: { operation: 'listApproved', start_date: todayStr, end_date: todayStr } })
    ]);

    const employees = Array.isArray(empRes.data) ? empRes.data : [];
    const active = employees.filter(e => {
      const st = String(e.status || '').trim().toLowerCase();
      return !st || st === 'active';
    });
    const activeIds = new Set(active.map(e => String(e.employee_id)));
    const attRows = Array.isArray(attRes.data) ? attRes.data : [];
    const leaveRows = Array.isArray(leaveRes.data) ? leaveRes.data : [];

    const present = new Set();
    const late = new Set();
    const undertime = new Set();
    const onleave = new Set();

    attRows.forEach(r => {
      const eid = String(r.employee_id || '');
      if (!activeIds.has(eid)) return;
      const st = String(r.status || '').toLowerCase();
      const hasTime = (r.time_in && r.time_in !== '' && r.time_in !== '00:00:00') || (r.time_out && r.time_out !== '' && r.time_out !== '00:00:00');
      if (st === 'late') { late.add(eid); return; }
      if (st === 'undertime') { undertime.add(eid); return; }
      if (['present','on time','ontime','present today','present_today'].includes(st) || hasTime) { present.add(eid); return; }
    });

    leaveRows.forEach(lr => {
      const s = String(lr.start_date || lr.date || lr.work_date || '').slice(0,10);
      const e = String(lr.end_date || lr.start_date || lr.date || lr.work_date || '').slice(0,10);
      if (!s || !e) return;
      if (s <= todayStr && todayStr <= e) {
        const eid = String(lr.employee_id || '');
        if (!activeIds.has(eid)) return;
        if (!present.has(eid) && !late.has(eid) && !undertime.has(eid)) onleave.add(eid);
      }
    });

    const union = new Set([...present, ...late, ...undertime, ...onleave]);
    const absentCount = Math.max(0, activeIds.size - union.size);

    const counts = {
      present: present.size,
      late: late.size,
      absent: absentCount,
      onleave: onleave.size,
      undertime: undertime.size
    };

    const colors = {
      present: '#22c55e',
      late: '#f59e0b',
      absent: '#ef4444',
      onleave: '#3b82f6',
      undertime: '#a855f7'
    };
    window.__adminAttendanceChartColors = [colors.present, colors.late, colors.absent, colors.onleave, colors.undertime];

    // Insert or update legend above the chart
    try {
      const wrap = ctx.parentElement; // the h-64 container
      if (wrap) {
        let legend = document.getElementById('attendance-legend');
        if (!legend) {
          legend = document.createElement('div');
          legend.id = 'attendance-legend';
          legend.className = 'mb-2 flex flex-wrap items-center gap-3 text-xs';
          wrap.insertBefore(legend, ctx);
        }
        const item = (key, label, color, value) => `<span class="inline-flex items-center gap-1" data-att-item="${key}"><span style="background:${color}" class="inline-block w-3 h-3 rounded-sm" aria-hidden="true"></span><span class="text-gray-700">${label} (${value})</span></span>`;
        legend.innerHTML = [
          item('present','Present', colors.present, counts.present),
          item('late','Late', colors.late, counts.late),
          item('absent','Absent', colors.absent, counts.absent),
          item('onleave','On Leave', colors.onleave, counts.onleave),
          item('undertime','Undertime', colors.undertime, counts.undertime)
        ].join(' ');
        // wire legend hover highlight and click (no permanent color change)
        const keysOrder = ['present','late','absent','onleave','undertime'];
        const hexToRgba = (hex, alpha = 1) => {
          try {
            const h = hex.replace('#','');
            const bigint = parseInt(h, 16);
            const r = (bigint >> 16) & 255;
            const g = (bigint >> 8) & 255;
            const b = bigint & 255;
            return `rgba(${r}, ${g}, ${b}, ${alpha})`;
          } catch { return hex; }
        };
        // hover on whole item (color or text) to highlight its bar
        legend.querySelectorAll('[data-att-item]').forEach(itemEl => {
          const key = itemEl.getAttribute('data-att-item');
          const idx = keysOrder.indexOf(key);
          itemEl.addEventListener('mouseenter', () => {
            const chart = window.__adminAttendanceChart;
            if (!chart) return;
            const orig = window.__adminAttendanceChartColors || [colors.present, colors.late, colors.absent, colors.onleave, colors.undertime];
            const faded = orig.map((c, i) => i === idx ? c : hexToRgba(c, 0.25));
            try { chart.data.datasets[0].backgroundColor = faded; chart.update('none'); } catch {}
          });
          itemEl.addEventListener('mouseleave', () => {
            const chart = window.__adminAttendanceChart;
            if (!chart) return;
            const orig = window.__adminAttendanceChartColors || [colors.present, colors.late, colors.absent, colors.onleave, colors.undertime];
            try { chart.data.datasets[0].backgroundColor = orig; chart.update('none'); } catch {}
          });
        });
        // text labels not clickable per request; removed click handlers
      }
    } catch {}

    if (window.__adminAttendanceChart) { try { window.__adminAttendanceChart.destroy(); } catch {} }

    window.__adminAttendanceChart = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: ['Present', 'Late', 'Absent', 'On Leave', 'Undertime'],
        datasets: [{
          label: 'Count',
          data: [counts.present, counts.late, counts.absent, counts.onleave, counts.undertime],
          backgroundColor: [colors.present, colors.late, colors.absent, colors.onleave, colors.undertime],
          borderWidth: 0,
          borderRadius: 4
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { label: (ctx) => `${ctx.parsed.y || 0}` } }
        },
        scales: {
          y: { beginAtZero: true, ticks: { precision: 0 } },
          x: { grid: { display: false } }
        }
      }
    });
  } catch {}
}

async function showAttendanceCategoryList(category){
  try {
    const cat = String(category || '').toLowerCase();
    const todayStr = new Date().toLocaleDateString('en-CA');
    const [empRes, attRes, leaveRes] = await Promise.all([
      axios.get(`${window.baseApiUrl}/employees.php`, { params: { operation: 'getEmployees' } }),
      axios.get(`${window.baseApiUrl}/attendance.php`, { params: { operation: 'getAttendance', start_date: todayStr, end_date: todayStr } }),
      axios.get(`${window.baseApiUrl}/leaves.php`, { params: { operation: 'listApproved', start_date: todayStr, end_date: todayStr } })
    ]);
    const employees = Array.isArray(empRes.data) ? empRes.data : [];
    const active = employees.filter(e => {
      const st = String(e.status || '').trim().toLowerCase();
      return !st || st === 'active';
    });
    const activeMap = new Map(active.map(e => [String(e.employee_id), e]));
    const activeIds = new Set(active.map(e => String(e.employee_id)));
    const attRows = Array.isArray(attRes.data) ? attRes.data : [];
    const leaveRows = Array.isArray(leaveRes.data) ? leaveRes.data : [];

    // Build category sets
    const present = new Set();
    const late = new Set();
    const undertime = new Set();
    const onleave = new Set();
    const attByEmp = new Map();

    attRows.forEach(r => {
      const eid = String(r.employee_id || '');
      if (!activeIds.has(eid)) return;
      if (!attByEmp.has(eid)) attByEmp.set(eid, r);
      const st = String(r.status || '').toLowerCase();
      const hasTime = (r.time_in && r.time_in !== '' && r.time_in !== '00:00:00') || (r.time_out && r.time_out !== '' && r.time_out !== '00:00:00');
      if (st === 'late') { late.add(eid); return; }
      if (st === 'undertime') { undertime.add(eid); return; }
      if (['present','on time','ontime','present today','present_today'].includes(st) || hasTime) { present.add(eid); return; }
    });

    leaveRows.forEach(lr => {
      const s = String(lr.start_date || lr.date || lr.work_date || '').slice(0,10);
      const e = String(lr.end_date || lr.start_date || lr.date || lr.work_date || '').slice(0,10);
      if (!s || !e) return;
      if (s <= todayStr && todayStr <= e) {
        const eid = String(lr.employee_id || '');
        if (!activeIds.has(eid)) return;
        if (!present.has(eid) && !late.has(eid) && !undertime.has(eid)) onleave.add(eid);
      }
    });

    const union = new Set([...present, ...late, ...undertime, ...onleave]);
    const absentees = active.filter(e => !union.has(String(e.employee_id)));

    const toRow = (eid, statusOverride) => {
      const base = activeMap.get(String(eid)) || {};
      const att = attByEmp.get(String(eid)) || {};
      return {
        first_name: base.first_name || '',
        last_name: base.last_name || '',
        department: base.department || '',
        status: statusOverride || (att.status || ''),
        time_in: att.time_in || '',
        time_out: att.time_out || ''
      };
    };

    let list = [];
    let title = '';
    if (cat === 'present') { list = Array.from(present).map(eid => toRow(eid, 'present')); title = 'Present'; }
    else if (cat === 'late') { list = Array.from(late).map(eid => toRow(eid, 'late')); title = 'Late'; }
    else if (cat === 'undertime') { list = Array.from(undertime).map(eid => toRow(eid, 'undertime')); title = 'Undertime'; }
    else if (cat === 'onleave') { list = Array.from(onleave).map(eid => ({ ...toRow(eid, 'leave'), time_in: '', time_out: '' })); title = 'On Leave'; }
    else if (cat === 'absent') { list = absentees.map(e => ({ first_name: e.first_name||'', last_name: e.last_name||'', department: e.department||'', status: 'absent', time_in: '', time_out: '' })); title = 'Absent'; }
    else { return; }

    let modal = document.getElementById('attCatModal');
    if (!modal) { modal = document.createElement('div'); modal.id = 'attCatModal'; modal.className = 'portal-modal fixed inset-0 z-50 hidden'; document.body.appendChild(modal); }
    let query = '';
    const renderTable = () => {
      const filtered = (!query ? list : list.filter(e => {
        const name = `${(e.first_name||'').toLowerCase()} ${(e.last_name||'').toLowerCase()}`.trim();
        const dept = String(e.department || '').toLowerCase();
        const st = String(e.status || '').toLowerCase();
        return name.includes(query) || dept.includes(query) || st.includes(query);
      }));
      const wrap = document.getElementById('attcat-table-wrap');
      if (!wrap) return;
      if (!filtered.length) { wrap.innerHTML = '<div class="text-sm text-gray-500">No matches</div>'; return; }
      const rowsHtml = filtered.map(e => `
        <tr>
          <td class="px-3 py-2 text-sm text-gray-700">${toTitleCase(`${e.first_name || ''} ${e.last_name || ''}`.trim())}</td>
          <td class="px-3 py-2 text-sm text-gray-700">${toTitleCase(e.department || '')}</td>
          <td class="px-3 py-2 text-sm text-gray-700">${toTitleCase(e.status || '')}</td>
          <td class="px-3 py-2 text-sm text-gray-700">${e.time_in || ''}</td>
          <td class="px-3 py-2 text-sm text-gray-700">${e.time_out || ''}</td>
        </tr>`).join('');
      wrap.innerHTML = `
        <table class="min-w-full divide-y divide-gray-200">
          <thead class="bg-gray-50">
            <tr>
              <th class="px-3 py-2 text-left text-xs font-semibold text-gray-600">Employee</th>
              <th class="px-3 py-2 text-left text-xs font-semibold text-gray-600">Department</th>
              <th class="px-3 py-2 text-left text-xs font-semibold text-gray-600">Status</th>
              <th class="px-3 py-2 text-left text-xs font-semibold text-gray-600">Time In</th>
              <th class="px-3 py-2 text-left text-xs font-semibold text-gray-600">Time Out</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-gray-200 bg-white">${rowsHtml}</tbody>
        </table>`;
    };

    modal.innerHTML = `
      <div class="absolute inset-0 bg-black/50" data-close="true"></div>
      <div class="relative mx-auto mt-20 w-full max-w-3xl">
        <div class="bg-white rounded-lg shadow max-h-[80vh] flex flex-col">
          <div class="flex items-center justify-between border-b px-4 py-3">
            <h5 class="font-semibold">${title} Today (${list.length})</h5>
            <button class="text-gray-500 hover:text-gray-700 text-xl leading-none" data-close="true">×</button>
          </div>
          <div class="p-4">
            <div class="mb-3 flex items-center gap-2">
              <div class="relative">
                <svg class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-4.35-4.35M10 18a8 8 0 100-16 8 8 0 000 16z"/></svg>
                <input id="attcat-search" class="w-64 border rounded pl-9 pr-3 py-1.5 text-sm" placeholder="Search name, department, status" />
              </div>
              <button id="attcat-clear" class="text-xs text-gray-600 border rounded px-2 py-1">Clear</button>
              <a href="#attendance" class="ml-auto text-primary-700 text-sm hover:underline">Open Attendance</a>
            </div>
            <div id="attcat-table-wrap" class="overflow-auto max-h-[48vh]"></div>
          </div>
          <div class="flex justify-end items-center gap-2 border-t px-4 py-3">
            <button class="px-3 py-2 text-sm rounded border" data-close="true">Close</button>
          </div>
        </div>
      </div>`;
    modal.querySelectorAll('[data-close="true"]').forEach(el => el.addEventListener('click', () => modal.classList.add('hidden')));
    const si = document.getElementById('attcat-search');
    const sc = document.getElementById('attcat-clear');
    if (si) si.addEventListener('input', () => { query = (si.value || '').trim().toLowerCase(); renderTable(); });
    if (sc) sc.addEventListener('click', () => { if (si) si.value=''; query=''; renderTable(); });
    renderTable();
    modal.classList.remove('hidden');
  } catch {
    try { showToast('Failed to load list', 'error'); } catch {}
  }
}

export async function renderPayrollTrendChart() {
  try {
    const res = await axios.get(`${window.baseApiUrl}/reports.php`, {
      params: { operation: 'payrollTrend', months: 6 }
    });
    const data = res.data || { labels: [], expenses: [] };

    const ctx = document.getElementById('payrollTrendChart');
    if (!ctx) return;

    new Chart(ctx, {
      type: 'line',
      data: {
        labels: data.labels || ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'],
        datasets: [{
          label: 'Total Payroll Expenses',
          data: data.expenses || [45000, 48000, 52000, 49000, 55000, 58000],
          borderColor: '#3b82f6',
          backgroundColor: 'rgba(59, 130, 246, 0.1)',
          borderWidth: 3,
          fill: true,
          tension: 0.4
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          y: {
            beginAtZero: true,
            ticks: {
              callback: function(value) {
                return '$' + value.toLocaleString();
              }
            }
          }
        },
        plugins: {
          legend: {
            position: 'top'
          }
        }
      }
    });
  } catch (error) {
    console.error('Error rendering payroll trend chart:', error);
  }
}

async function renderOvertimeChart() {
  try {
    const res = await axios.get(`${window.baseApiUrl}/reports.php`, {
      params: { operation: 'overtimeDistribution' }
    });
    const data = res.data || { labels: [], hours: [] };

    const ctx = document.getElementById('overtimeChart');
    if (!ctx) return;

    new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: data.labels || ['IT', 'HR', 'Finance', 'Operations', 'Sales'],
        datasets: [{
          data: data.hours || [45, 32, 28, 38, 25],
          backgroundColor: [
            '#3b82f6',
            '#10b981',
            '#f59e0b',
            '#ef4444',
            '#8b5cf6'
          ],
          borderWidth: 2,
          borderColor: '#ffffff'
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'bottom'
          }
        }
      }
    });
  } catch (error) {
    console.error('Error rendering overtime chart:', error);
  }
}

async function renderLeaveTypeChart() {
  try {
    const res = await axios.get(`${window.baseApiUrl}/reports.php`, {
      params: { operation: 'leaveTypeDistribution' }
    });
    const data = res.data || { labels: [], counts: [] };

    const ctx = document.getElementById('leaveTypeChart');
    if (!ctx) return;

    new Chart(ctx, {
      type: 'pie',
      data: {
        labels: data.labels || ['Vacation', 'Sick Leave', 'Emergency', 'Personal', 'Other'],
        datasets: [{
          data: data.counts || [15, 8, 3, 5, 2],
          backgroundColor: [
            '#10b981',
            '#ef4444',
            '#f59e0b',
            '#3b82f6',
            '#8b5cf6'
          ],
          borderWidth: 2,
          borderColor: '#ffffff'
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'bottom'
          }
        }
      }
    });
  } catch (error) {
    console.error('Error rendering leave type chart:', error);
  }
}

async function renderDeductionsChart() {
  try {
    const res = await axios.get(`${window.baseApiUrl}/reports.php`, {
      params: { operation: 'deductionsBreakdown' }
    });
    const data = res.data || { labels: [], amounts: [] };

    const ctx = document.getElementById('deductionsChart');
    if (!ctx) return;

    new Chart(ctx, {
      type: 'bar',
      data: {
        labels: data.labels || ['SSS', 'PhilHealth', 'Pag-IBIG', 'Withholding Tax', 'Other'],
        datasets: [{
          label: 'Deduction Amount',
          data: data.amounts || [2500, 1200, 800, 3500, 500],
          backgroundColor: [
            '#3b82f6',
            '#10b981',
            '#f59e0b',
            '#ef4444',
            '#8b5cf6'
          ],
          borderColor: [
            '#2563eb',
            '#059669',
            '#d97706',
            '#dc2626',
            '#7c3aed'
          ],
          borderWidth: 1
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          y: {
            beginAtZero: true,
            ticks: {
              callback: function(value) {
                return '$' + value.toLocaleString();
              }
            }
          }
        },
        plugins: {
          legend: {
            display: false
          }
        }
      }
    });
  } catch (error) {
    console.error('Error rendering deductions chart:', error);
  }
}

async function renderEmployeeCountChart() {
  try {
    const res = await axios.get(`${window.baseApiUrl}/reports.php`, {
      params: { operation: 'employeeCountTrend', months: 12 }
    });
    const data = res.data || { labels: [], counts: [] };

    const ctx = document.getElementById('employeeCountChart');
    if (!ctx) return;

    new Chart(ctx, {
      type: 'line',
      data: {
        labels: data.labels || ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
        datasets: [{
          label: 'Total Employees',
          data: data.counts || [25, 26, 28, 30, 32, 35, 38, 40, 42, 45, 48, 50],
          borderColor: '#10b981',
          backgroundColor: 'rgba(16, 185, 129, 0.1)',
          borderWidth: 3,
          fill: true,
          tension: 0.4,
          pointBackgroundColor: '#10b981',
          pointBorderColor: '#ffffff',
          pointBorderWidth: 2
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          y: {
            beginAtZero: true,
            ticks: {
              stepSize: 5
            }
          }
        },
        plugins: {
          legend: {
            position: 'top'
          }
        }
      }
    });
  } catch (error) {
    console.error('Error rendering employee count chart:', error);
  }
}
