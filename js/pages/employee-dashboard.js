import { confirmLogout } from '../shared/auth-dialog.js';
import { leaveAllocations, wireLeaveDateLimits } from '../features/employee-leave-dates.js';
import { renderDailyTimeRecord } from '../features/daily-time-record.js';
import { leaveDateMin, loadLeaveTypeOptions, submitLeaveRequest, leaveRequestError } from '../shared/leave-types.js';
import { formatTime } from '../shared/dates.js';

import { baseApiUrl } from '../shared/api.js';

import { renderPayslips } from '../features/employee-payslips.js';
import { ensureSweetAlertAssets, showToast } from '../features/employee-toasts.js';

/**
 * GLOBAL API BASE URL CONFIGURATION
 * Sets up the base URL for all API calls in employee portal
 */


// Removed Flowbite dependencies - using SweetAlert2 for notifications

/**
 * ENSURE ANIME.JS IS LOADED FOR ANIMATIONS
 * Dynamically loads animation library for card animations
 * Returns null if loading fails
 */
async function ensureAnime(){
  return new Promise((resolve) => {
    if (window.anime) return resolve(window.anime);
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/animejs/3.2.1/anime.min.js';
    s.async = true;
    s.onload = () => resolve(window.anime);
    s.onerror = () => resolve(null);
    document.head.appendChild(s);
  });
}

/**
 * ANIMATE EMPLOYEE DASHBOARD CARDS
 * Applies entrance animations and hover effects to dashboard cards
 * Uses staggered timing for smooth visual flow
 */
async function animateEmpCards(rootEl){
  try {
    const anime = await ensureAnime();
    if (!anime) return;
    const root = rootEl || document;
    const cards = Array.from(root.querySelectorAll('.bg-white.rounded-xl, .bg-white.rounded-lg')).filter(el => el.classList.contains('shadow') || el.classList.contains('shadow-sm') || el.classList.contains('shadow-md'));
    if (!cards.length) return;
    cards.forEach(c => { c.style.transformOrigin = '50% 50%'; });
    anime({
      targets: cards,
      translateY: [2, 0],
      scale: [0.995, 1],
      easing: 'easeOutQuad',
      duration: 200,
      delay: anime.stagger(20)
    });
  } catch {}
}

/**
 * FORMAT NOTIFICATION DATE FOR DISPLAY
 * Converts various date formats to readable format
 * Handles timezone and parsing edge cases
 */
function formatNotifDate(val){
  try {
    if (!val) return '';
    const s = String(val);
    let d = new Date(s);
    if (isNaN(d.getTime())) {
      d = new Date(s.includes('T') ? s : `${s}T00:00:00`);
    }
    if (isNaN(d.getTime())) return String(val);
    const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    const mon = months[d.getMonth()];
    const day = d.getDate();
    const year = d.getFullYear();
    let h = d.getHours();
    const m = d.getMinutes();
    const ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12; if (h === 0) h = 12;
    const mm = String(m).padStart(2, '0');
    return `${mon} ${day}, ${year} ${h}:${mm}${ampm}`;
  } catch { return String(val || ''); }
}

/**
 * ATTACH SWEETALERT2 TO HEADER NOTIFICATION BUTTON
 * Opens the notification drawer in place of the header dropdown
 * Prevents duplicate event listeners with flag check
 */
// Override header avatar sync to fetch from DB and fallback to local cache
window.syncHeaderAvatar = async function(user){
  try {
    const img = document.getElementById('emp-prof-avatar-header');
    const ph = document.getElementById('emp-prof-avatar-header-ph');
    if (!img || !ph) return;

    let src = '';
    // Prefer DB image
    if (user && user.employee_id){
      try {
        const res = await axios.get(`${baseApiUrl}/employees.php`, { params: { operation: 'getEmployee', employee_id: user.employee_id } });
        const emp = res.data || {};
        if (emp && emp.profile_image) src = emp.profile_image;
      } catch {}
    }
    // Fallback to local cache for immediate UX
    if (!src && user && user.employee_id){
      try { src = localStorage.getItem(`intro_emp_profile_img_${user.employee_id}`) || ''; } catch {}
    }

    if (src){
      img.src = src;
      img.classList.remove('hidden');
      ph.classList.add('hidden');
    } else {
      img.src = '';
      img.classList.add('hidden');
      ph.classList.remove('hidden');
    }
  } catch {}
};

// Update employee welcome section with user profile image and information
async function updateEmployeeWelcomeSection(user){
  try {
    // Update welcome name
    const welcomeNameEl = document.getElementById('emp-welcome-name');
    const welcomeDateEl = document.getElementById('emp-welcome-date');
    const welcomeImg = document.getElementById('emp-welcome-avatar-img');
    const welcomePh = document.getElementById('emp-welcome-avatar-ph');
    
    const displayName = (() => {
      const first = (user.first_name || '').trim();
      const last = (user.last_name || '').trim();
      if (first || last) return `${first}${first && last ? ' ' : ''}${last}`.trim();
      const u = (user.username || '').trim();
      if (u.includes('@')) return u.split('@')[0];
      return u || 'Employee';
    })();
    
    if (welcomeNameEl) welcomeNameEl.textContent = displayName;
    
    // Update date with real-time clock
    const updateTime = () => {
      if (welcomeDateEl) welcomeDateEl.textContent = new Date().toLocaleString('en-US');
    };
    updateTime();
    if (window.__empWelcomeInterval) clearInterval(window.__empWelcomeInterval);
    window.__empWelcomeInterval = setInterval(updateTime, 1000);
    
    // Update profile image
    if (welcomeImg && welcomePh && user.employee_id) {
      let src = '';
      // Try to get from database first
      try {
        const res = await axios.get(`${baseApiUrl}/employees.php`, { params: { operation: 'getEmployee', employee_id: user.employee_id } });
        const emp = res.data || {};
        if (emp && emp.profile_image) src = emp.profile_image;
      } catch {}
      
      // Fallback to localStorage
      if (!src) {
        src = loadProfileImg(user.employee_id);
      }
      
      if (src) {
        welcomeImg.src = src;
        welcomeImg.classList.remove('hidden');
        welcomePh.classList.add('hidden');
      } else {
        welcomeImg.src = '';
        welcomeImg.classList.add('hidden');
        welcomePh.classList.remove('hidden');
      }
    }
  } catch {}
}

document.addEventListener('DOMContentLoaded', async () => {
  try { await ensureSweetAlertAssets(); } catch {}
  // Ensure employee logged in
  const me = await currentUser();
  if (!me || (me.role !== 'employee' && me.role !== 'manager')) {
    location.href = './login.html';
    return;
  }

  // Refresh user data to ensure we have the latest information
  const refreshedUser = await refreshUserData(me);

  handleEmpRoute(refreshedUser);
  window.addEventListener('hashchange', () => handleEmpRoute(refreshedUser));
  wireEmpProfileMenu();
  wireNewLeaveButtonDelegation(refreshedUser.employee_id);
});

async function currentUser(){
  try {
    // Check session storage first for updated user information
    const storedUser = sessionStorage.getItem('currentUser');
    if (storedUser) {
      try {
        const parsedUser = JSON.parse(storedUser);
        if (parsedUser && parsedUser.user_id) {
          return parsedUser;
        }
      } catch (e) {
        console.log('Could not parse stored user data');
      }
    }

    // Fallback to API call
    const res = await axios.get(`${baseApiUrl}/auth.php`, { params: { operation: 'me' }, withCredentials: true });
    const user = res.data && res.data.user ? res.data.user : null;

    // Store the user in session storage for future use
    if (user) {
      try {
        sessionStorage.setItem('currentUser', JSON.stringify(user));
      } catch (e) {
        console.log('Could not store user in session storage');
      }
    }

    return user;
  } catch { return null; }
}

async function refreshUserData(user) {
  try {
    // Get fresh user data from the server
    const res = await axios.get(`${baseApiUrl}/auth.php`, { params: { operation: 'me' }, withCredentials: true });
    const freshUser = res.data && res.data.user ? res.data.user : null;

    if (freshUser) {
      // Merge with any stored updates
      const storedUser = sessionStorage.getItem('currentUser');
      if (storedUser) {
        try {
          const parsedStored = JSON.parse(storedUser);
          Object.assign(freshUser, parsedStored);
        } catch (e) {
          console.log('Could not merge stored user data');
        }
      }

      // Update session storage
      try {
        sessionStorage.setItem('currentUser', JSON.stringify(freshUser));
      } catch (e) {
        console.log('Could not update session storage');
      }

      return freshUser;
    }

    return user;
  } catch (error) {
    console.error('Failed to refresh user data:', error);
    return user;
  }
}

// Manager-like dropdown profile wiring for employee header
function wireEmpProfileMenu(){
  if (window.__empProfileMenuWired) return;
  window.__empProfileMenuWired = true;
  const trigger = document.getElementById('emp-profile-toggle');
  const menu = document.getElementById('profile-dropdown');
  const headerLogout = document.getElementById('header-logout');
  if (trigger && menu){
    trigger.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); menu.classList.toggle('hidden'); });
    document.addEventListener('click', (e) => {
      if (!menu.classList.contains('hidden')){
        const within = trigger.contains(e.target) || menu.contains(e.target);
        if (!within) menu.classList.add('hidden');
      }
    });
  }
  if (headerLogout){
    headerLogout.addEventListener('click', async (e) => {
      e.preventDefault();
      const result = await confirmLogout();
      
      if (result.isConfirmed) {
        try { await axios.get(`${baseApiUrl}/auth.php`, { params: { operation: 'logout' }, withCredentials: true }); } catch {}
        try { sessionStorage.removeItem('currentUser'); } catch {}
        location.href = './login.html';
      }
    });
  }
}

// Delegated wiring for the 'File new leave' button to survive re-renders
function wireNewLeaveButtonDelegation(employeeId){
  if (window.__newLeaveBtnDelegated) return;
  window.__newLeaveBtnDelegated = true;
  document.addEventListener('click', (e) => {
    const btn = e.target && e.target.closest ? e.target.closest('#btn-new-leave') : null;
    if (btn) {
      const modal = document.getElementById('leave-modal');
      if (modal) {
        const refreshLimits = wireLeaveDateLimits(modal, () => window.__leaveBalances);
        refreshLimits();
        void loadLeaveTypeOptions(modal.querySelector('#lv-type'), employeeId).then(async () => {
          try {
            const { data } = await axios.get(`${baseApiUrl}/leaves.php`, { params: { operation: 'getLeaveBalances' } });
            if (data) window.__leaveBalances = data;
          } catch {}
          refreshLimits();
        });
        modal.classList.remove('hidden');
      }
    }
  });
}

async function render(user){
  const app = document.getElementById('emp-app');
  app.innerHTML = `
    <section class="mb-6">
      <div class="sticky top-0 z-10 relative overflow-hidden rounded-xl bg-gradient-to-r from-primary-700 to-primary-600 text-white shadow">
        <div class="absolute -right-16 -top-16 w-64 h-64 rounded-full bg-white/10"></div>
        <div class="p-6 flex items-center justify-between relative">
          <div class="flex items-center gap-4">
            <div class="w-12 h-12 rounded-full bg-white/20 flex items-center justify-center relative overflow-hidden">
              <img id="emp-welcome-avatar-img" alt="Profile" class="w-full h-full object-cover hidden"/>
              <svg id="emp-welcome-avatar-ph" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" class="w-6 h-6 text-white">
                <path d="M12 12c2.21 0 4-1.79 4-4S14.21 4 12 4 8 5.79 8 8s1.79 4 4 4zm0 2c-3.33 0-8 1.67-8 5v1h16v-1c0-3.33-4.67-5-8-5z"/>
              </svg>
            </div>
            <div>
              <h1 class="text-2xl font-semibold">Welcome, <span id="emp-welcome-name">Employee</span></h1>
              <div class="mt-1 text-white/90 text-sm flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" class="w-4 h-4"><path d="M12 8a1 1 0 011 1v3h3a1 1 0 110 2h-4a1 1 0 01-1-1V9a1 1 0 011-1z"/><path fill-rule="evenodd" d="M12 22C6.477 22 2 17.523 2 12S6.477 2 12 2s10 4.477 10 10-4.477 10-10 10zm0-18a8 8 0 100 16 8 8 0 000-16z" clip-rule="evenodd"/></svg>
                <span id="emp-welcome-date"></span>
              </div>
              <div class="mt-1 text-white/90 text-sm">Department: ${user.department || 'Not set'}</div>
            </div>
          </div>
        </div>
      </div>
    </section>
        <section class="grid grid-cols-1 gap-4">
      <div class="bg-white rounded-xl shadow-sm hover:shadow-md transition-shadow border border-gray-100 p-4">
        <h3 class="font-semibold text-gray-900 tracking-tight mb-2">Today's Attendance</h3>
        <div id="today-att"></div>
      </div>
    </section>
    <section class="grid grid-cols-1 gap-4 mt-4">
      <div class="bg-white rounded-xl shadow-sm hover:shadow-md transition-shadow border border-gray-100 p-4" id="emp-holidays-card">
        <div class="flex items-center justify-between mb-2">
          <h3 class="font-semibold text-gray-900 tracking-tight">Calendar</h3>
          <div class="flex items-center gap-2">
            <button id="emp-cal-prev" class="px-2 py-1 text-xs border rounded">Prev</button>
            <div id="emp-cal-title" class="text-sm font-medium min-w-[8rem] text-center"></div>
            <button id="emp-cal-next" class="px-2 py-1 text-xs border rounded">Next</button>
          </div>
        </div>
        <div id="emp-calendar" class="grid grid-cols-7 gap-px bg-gray-200 rounded overflow-hidden text-xs"></div>
        <div class="text-[10px] text-gray-500 mt-2">Legend: <span class="inline-block w-3 h-3 bg-rose-500 align-middle mr-1"></span> Holiday • <span class="inline-block w-3 h-3 bg-primary-500 align-middle mr-1"></span> Today • <span class="inline-block w-3 h-3 bg-rose-200 align-middle mr-1"></span> Sun • <span class="inline-block w-3 h-3 bg-blue-200 align-middle mr-1"></span> Sat</div>
      </div>
    </section>`;

  try { await animateEmpCards(app); } catch {}
  
  // Update welcome section with user info and profile image
  await updateEmployeeWelcomeSection(user);
  
  await renderTodayAttendance(user);

  // Employee Holiday Calendar (read-only, same behavior as HR)
  function monthNameEmp(m){ return new Date(2000, m-1, 1).toLocaleString('en-US', { month: 'long' }); }
  async function renderHolidayCalendarEmp(){
    const container = document.getElementById('emp-calendar');
    const title = document.getElementById('emp-cal-title');
    if (!container || !title) return;
    if (!window.__empCalState){ const now = new Date(); window.__empCalState = { year: now.getFullYear(), month: now.getMonth()+1 }; }
    const { year, month } = window.__empCalState;
    title.textContent = `${monthNameEmp(month)} ${year}`;
    const days = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
    container.innerHTML = '';
    days.forEach(d => {
      const h = document.createElement('div');
      const isSun = d === 'Sun';
      const isSat = d === 'Sat';
      h.className = `p-2 text-center font-medium ${isSun ? 'bg-rose-100 text-rose-700' : isSat ? 'bg-blue-100 text-blue-700' : 'bg-gray-50 text-gray-600'}`;
      h.textContent = d;
      container.appendChild(h);
    });
    const first = new Date(year, month-1, 1);
    const startIdx = first.getDay();
    const daysInMonth = new Date(year, month, 0).getDate();
    const todayStr = new Date().toLocaleDateString('en-CA');
    let holidays = [];
    try {
      const res = await axios.get(`${baseApiUrl}/holidays.php`, { params: { operation: 'list', month, year } });
      holidays = Array.isArray(res.data) ? res.data : [];
    } catch {}
    const holiMap = new Map((holidays||[]).map(h => [String(h.holiday_date), h]));
    for (let i=0;i<startIdx;i++){
      const dayIdx = i % 7; // 0=Sun ... 6=Sat
      const isSun = dayIdx === 0;
      const isSat = dayIdx === 6;
      const cell = document.createElement('div');
      cell.className = `p-2 h-20 ${isSun ? 'bg-rose-50' : isSat ? 'bg-blue-50' : 'bg-white'}`;
      container.appendChild(cell);
    }
    for (let d=1; d<=daysInMonth; d++){
      const dateStr = `${year}-${String(month).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
      const isToday = dateStr === todayStr;
      const hol = holiMap.get(dateStr);
      const dayIdx = new Date(year, month-1, d).getDay(); // 0=Sun..6=Sat
      const isSun = dayIdx === 0;
      const isSat = dayIdx === 6;
      const cell = document.createElement('div');
      let cellCls = 'relative p-2 h-24 hover:bg-gray-50 bg-white';
      if (hol) cellCls += ' cursor-pointer';
      if (isSun) cellCls = cellCls.replace('bg-white','bg-rose-50');
      else if (isSat) cellCls = cellCls.replace('bg-white','bg-blue-50');
      if (hol) cellCls += ' border-l-4 border-rose-400';
      cell.className = cellCls;
      cell.setAttribute('data-date', dateStr);
      const todayBadge = isToday ? '<span class="absolute top-1 right-1 text-[10px] px-1 py-0.5 rounded bg-primary-600 text-white">Today</span>' : '';
      if (isToday) { cell.className += ' bg-primary-50 ring-2 ring-primary-300'; }
      const dayNumCls = isSun ? 'text-rose-600' : (isSat ? 'text-blue-600' : 'text-gray-500');
      const escape = (s) => String(s||'').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
      const topBarClass = hol ? 'bg-rose-500' : (isToday ? 'bg-primary-500' : (isSun ? 'bg-rose-300' : (isSat ? 'bg-blue-300' : 'bg-gray-200')));
      const topBarHtml = `<div class="absolute left-0 right-0 top-0 h-1 ${topBarClass}"></div>`;
      cell.innerHTML = `
        ${topBarHtml}
        <div class="text-[11px] ${dayNumCls}">${d}</div>
        ${hol ? `<div class=\"mt-1 text-[11px] px-1 py-0.5 rounded bg-rose-500 text-white inline-block\" title=\"${escape(hol.holiday_name)}${hol.description ? ' — ' + escape(hol.description) : ''}\">${escape(hol.holiday_name)}</div>` : ''}
        ${todayBadge}`;
      if (hol) { cell.addEventListener('click', () => openHolidayViewEmp(hol)); }
      container.appendChild(cell);
    }
    const prev = document.getElementById('emp-cal-prev');
    const next = document.getElementById('emp-cal-next');
    if (prev && !prev.__wired){ prev.__wired = true; prev.addEventListener('click', async () => { let {year, month} = window.__empCalState; month--; if (month===0){ month=12; year--; } window.__empCalState = { year, month }; await renderHolidayCalendarEmp(); }); }
    if (next && !next.__wired){ next.__wired = true; next.addEventListener('click', async () => { let {year, month} = window.__empCalState; month++; if (month===13){ month=1; year++; } window.__empCalState = { year, month }; await renderHolidayCalendarEmp(); }); }

    // Minimal calendar cell animation (align with admin calendar, no opacity changes)
    try {
      const anime = await ensureAnime();
      if (anime) {
        const dayCells = Array.from(container.querySelectorAll('[data-date]'));
        if (dayCells.length) {
          dayCells.forEach(c => { c.style.transformOrigin = '50% 50%'; });
          anime({
            targets: dayCells,
            translateY: [4, 0],
            scale: [0.99, 1],
            easing: 'easeOutQuad',
            duration: 280,
            delay: anime.stagger(8)
          });
          dayCells.forEach(cell => {
            cell.addEventListener('mouseenter', () => {
              anime.remove(cell);
              anime({ targets: cell, scale: 1.02, duration: 120, easing: 'easeOutQuad' });
            });
            cell.addEventListener('mouseleave', () => {
              anime.remove(cell);
              anime({ targets: cell, scale: 1.0, duration: 140, easing: 'easeOutQuad' });
            });
          });
        }
        const titleEl = document.getElementById('emp-cal-title');
        if (titleEl) {
          anime.remove(titleEl);
          anime({ targets: titleEl, translateX: [-6, 0], scale: [0.98, 1], duration: 220, easing: 'easeOutQuad' });
        }
      }
    } catch {}
  }
  function openHolidayViewEmp(row){
    try {
      let modal = document.getElementById('empHolidayViewModal');
      if (!modal){ modal = document.createElement('div'); modal.id='empHolidayViewModal'; modal.className='portal-modal fixed inset-0 z-50 hidden'; document.body.appendChild(modal); }
      const esc = (s) => String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
      const date = String(row.holiday_date||'').slice(0,10);
      modal.innerHTML = `
        <div class="absolute inset-0 bg-black/50" data-close="true"></div>
        <div class="relative mx-auto mt-24 w-full max-w-md">
          <div class="bg-white rounded-lg shadow">
            <div class="flex items-center justify-between border-b px-4 py-3"><h5 class="font-semibold">Holiday Details</h5><button class="text-gray-500 text-xl" data-close="true">×</button></div>
            <div class="p-4 text-sm space-y-2">
              <div><span class="text-gray-500">Date:</span> <span>${esc(date)}</span></div>
              <div><span class="text-gray-500">Holiday:</span> <span>${esc(row.holiday_name)}</span></div>
              <div><span class="text-gray-500">Description:</span><div class="mt-1 whitespace-pre-wrap">${esc(row.description)}</div></div>
            </div>
            <div class="flex justify-end gap-2 border-t px-4 py-3">
              <button class="px-3 py-2 text-sm rounded border" data-close="true">Close</button>
            </div>
          </div>
        </div>`;
      modal.querySelectorAll('[data-close="true"]').forEach(el => el.addEventListener('click', () => modal.classList.add('hidden')));
      modal.classList.remove('hidden');
    } catch {}
  }

  await renderHolidayCalendarEmp();




  // Wire leave search
  const lvSearchInput = document.getElementById('lv-search');
  if (lvSearchInput) lvSearchInput.addEventListener('input', async () => { await renderLeaves(user); });

  // Wire leave modal (if present on this view)
  const modal = document.getElementById('leave-modal');
  if (modal) {
    const close = () => modal.classList.add('hidden');
    modal.querySelectorAll('[data-close="true"]').forEach(el => el.addEventListener('click', close));
  }
  // Overtime/Undertime request modals
  const otModal = document.getElementById('overtime-modal');
  const utModal = document.getElementById('undertime-modal');
  const openOt = () => { if (otModal) otModal.classList.remove('hidden'); };
  const closeOt = () => { if (otModal) otModal.classList.add('hidden'); };
  const openUt = () => { if (utModal) utModal.classList.remove('hidden'); };
  const closeUt = () => { if (utModal) utModal.classList.add('hidden'); };
  const otBtn = document.getElementById('btn-request-ot');
  if (otBtn) otBtn.addEventListener('click', openOt);
  if (otModal) otModal.querySelectorAll('[data-close="true"]').forEach(el => el.addEventListener('click', closeOt));
  const utBtn = document.getElementById('btn-request-ut');
  if (utBtn) utBtn.addEventListener('click', openUt);
  if (utModal) utModal.querySelectorAll('[data-close="true"]').forEach(el => el.addEventListener('click', closeUt));
  const otSave = document.getElementById('ot-save');
  if (otSave) otSave.addEventListener('click', async () => {
    const date = (document.getElementById('ot-date')?.value || '').trim();
    const reason = (document.getElementById('ot-reason')?.value || '').trim();
    // Default overtime window 8:30 PM → 10:00 PM
    const start_time = '20:30';
    const end_time = '22:00';
    const hours = 1.5; // 90 minutes
    if (!date) { showToast('Select a valid date for overtime', 'warning'); return; }
    try {
      const fd = new FormData();
      fd.append('operation', 'requestOvertime');
      fd.append('json', JSON.stringify({ employee_id: user.employee_id, work_date: date, start_time, end_time, hours, reason }));
      const res = await axios.post(`${baseApiUrl}/overtime.php`, fd);
      const ok = res && res.data && (res.data.success === 1 || res.data === 1);
      if (ok) { closeOt(); showToast('Overtime request submitted', 'success'); await renderLeaves(user); }
      else { showToast('Failed to submit overtime request', 'error'); }
    } catch {
      showToast('Failed to submit overtime request', 'error');
    }
  });
  const utSave = document.getElementById('ut-save');
  if (utSave) utSave.addEventListener('click', async () => {
    const date = (document.getElementById('ut-date')?.value || '').trim();
    const hours = Number((document.getElementById('ut-hours')?.value || '').trim());
    const reason = (document.getElementById('ut-reason')?.value || '').trim();
    if (!date || !Number.isFinite(hours) || hours <= 0) { showToast('Enter a valid date and hours for undertime', 'warning'); return; }
    try {
      const fd = new FormData();
      fd.append('operation', 'requestUndertime');
      fd.append('json', JSON.stringify({ employee_id: user.employee_id, work_date: date, hours, reason }));
      const res = await axios.post(`${baseApiUrl}/undertime.php`, fd);
      const ok = res && res.data && (res.data.success === 1 || res.data === 1);
      if (ok) { closeUt(); showToast('Undertime request submitted', 'success'); await renderLeaves(user); }
      else { showToast('Failed to submit undertime request', 'error'); }
    } catch {
      showToast('Failed to submit undertime request', 'error');
    }
  });
  const lvSaveBtn = document.getElementById('lv-save');
  if (lvSaveBtn && modal) lvSaveBtn.addEventListener('click', async () => {
    const start = (document.getElementById('lv-start').value||'').trim();
    const end = (document.getElementById('lv-end').value||'').trim();
    const reason = (document.getElementById('lv-reason').value||'').trim();
    const typeRaw = (document.getElementById('lv-type')?.value || '');
    if (!start || !end) { showToast('Please select start and end dates', 'warning'); return; }
    if (!typeRaw) { showToast('Please select a leave type', 'warning'); return; }
    if (!wireLeaveDateLimits(modal, () => window.__leaveBalances)(true)) return;
    try {
      try { await ensureSweetAlertAssets(); } catch {}
      const result = await Swal.fire({
        title: 'Submit leave request?',
        text: `${start} to ${end} (${typeRaw || 'Leave'})`,
        icon: 'question',
        showCancelButton: true,
        confirmButtonText: 'Submit',
        cancelButtonText: 'Cancel'
      });
      if (!result.isConfirmed) return;
      await submitLeaveRequest({ employee_id: user.employee_id, start_date: start, end_date: end, reason, leave_type: typeRaw });
      if (modal) modal.classList.add('hidden');
      await renderLeaves(user);
      showToast('Leave request submitted', 'success');
    } catch (error) { showToast(leaveRequestError(error), 'error'); }
  });

  // Wire update personal details modal
  const detailsModal = document.getElementById('details-modal');
  const openDetails = () => { if (detailsModal) detailsModal.classList.remove('hidden'); };
  const closeDetails = () => { if (detailsModal) detailsModal.classList.add('hidden'); };
  if (detailsModal) detailsModal.querySelectorAll('[data-close="true"]').forEach(el => el.addEventListener('click', closeDetails));
  const updateBtn = document.getElementById('btn-update-details');
  if (updateBtn) {
    updateBtn.addEventListener('click', async () => {
      try {
        const res = await axios.get(`${baseApiUrl}/employees.php`, { params: { operation: 'getEmployee', employee_id: user.employee_id } });
        const e = res.data || {};
        detailsModal.dataset.original = JSON.stringify(e || {});
        const f = (id) => document.getElementById(id);
        if (f('pd-first')) f('pd-first').value = e.first_name || '';
        if (f('pd-last')) f('pd-last').value = e.last_name || '';
        if (f('pd-email')) f('pd-email').value = e.email || '';
        if (f('pd-phone')) f('pd-phone').value = e.phone || '';
        if (f('pd-password')) f('pd-password').value = '';
        openDetails();
      } catch {
        showToast('Unable to load your details', 'error');
      }
    });
  }
  const saveDetailsBtn = document.getElementById('details-save');
  if (saveDetailsBtn) {
    saveDetailsBtn.addEventListener('click', async () => {
      try {
        const orig = (() => { try { return JSON.parse(detailsModal.dataset.original || '{}'); } catch { return {}; } })();
        const first = (document.getElementById('pd-first').value || '').trim();
        const last = (document.getElementById('pd-last').value || '').trim();
        const email = (document.getElementById('pd-email').value || '').trim();
        const phone = (document.getElementById('pd-phone').value || '').trim();
        const newPwd = (document.getElementById('pd-password').value || '').trim();
        if (!first || !last || !email) { showToast('First name, last name and email are required', 'warning'); return; }
        const payload = {
          employee_id: user.employee_id,
          first_name: first,
          last_name: last,
          email: email,
          phone: phone,
          department: orig.department || '',
          position: orig.position || 'employee',
          basic_salary: orig.basic_salary != null ? orig.basic_salary : 0,
          date_hired: orig.date_hired || '',
          status: orig.status || 'active'
        };
        if (newPwd) payload.hr_password = newPwd;
        const fd = new FormData();
        fd.append('operation', 'updateEmployee');
        fd.append('json', JSON.stringify(payload));
        const response = await axios.post(`${baseApiUrl}/employees.php`, fd);

        // Close modal and show success message
        closeDetails();
        showToast('Your details have been updated', 'success');

        // Update the user object with new information from the response
        if (response.data && response.data.success) {
          // Sync user object with updated information from API
          if (response.data.updated_user) {
            user.user_id = response.data.updated_user.user_id;
            user.username = response.data.updated_user.username;
            user.role = response.data.updated_user.role;
            user.employee_id = response.data.updated_user.employee_id;
          }

          // Sync employee information
          if (response.data.updated_employee) {
            user.first_name = response.data.updated_employee.first_name;
            user.last_name = response.data.updated_employee.last_name;
            user.email = response.data.updated_employee.email;
            user.phone = response.data.updated_employee.phone;
            user.department = response.data.updated_employee.department;
            user.position = response.data.updated_employee.position;
          }

          // Update session storage to persist the changes
          try {
            sessionStorage.setItem('currentUser', JSON.stringify(user));
          } catch (e) {
            console.log('Could not update session storage');
          }
        }

        // Automatically refresh the dashboard to show updated information
        await render(user);

        // Add background notification about profile update
        addEmployeeNotification(user, 'Profile updated successfully - Your personal details have been updated');

        // Show toast notification
        showToast('Profile updated successfully!', 'success');

      } catch (error) {
        console.error('Update failed:', error);
        showToast('Failed to update details', 'error');
      }
    });
  }



  // Header notifications setup

  // Wire profile dropdown, header profile text, header logout, and sync header avatar
  window.syncHeaderAvatar(user);

  // Fill header profile name/role like manager dashboard
  try {
    const nameEl = document.getElementById('profile-name');
    const roleEl = document.getElementById('profile-role');
    const displayName = (() => {
      const first = (user.first_name || '').trim();
      const last = (user.last_name || '').trim();
      if (first || last) return `${first}${first && last ? ' ' : ''}${last}`.trim();
      const u = (user.username || '').trim();
      if (u.includes('@')) return u.split('@')[0];
      return u || 'Employee';
    })();
    if (nameEl) nameEl.textContent = displayName;
    if (roleEl) roleEl.textContent = user.role || 'employee';
  } catch {}

  // Fill employee welcome name/date like manager dashboard hero
  try {
    const empWelcomeNameEl = document.getElementById('emp-welcome-name');
    if (empWelcomeNameEl) {
      const displayName = (() => {
        const first = (user.first_name || '').trim();
        const last = (user.last_name || '').trim();
        if (first || last) return `${first}${first && last ? ' ' : ''}${last}`.trim();
        const u = (user.username || '').trim();
        if (u.includes('@')) return u.split('@')[0];
        return u || 'Employee';
      })();
      empWelcomeNameEl.textContent = displayName;
    }
    const dateEl = document.getElementById('emp-welcome-date');
    if (dateEl) {
      if (window.__empWelcomeInterval) { try { clearInterval(window.__empWelcomeInterval); } catch {} }
      const tick = () => { dateEl.textContent = new Date().toLocaleString('en-US'); };
      tick();
      window.__empWelcomeInterval = setInterval(tick, 1000);
    }
  } catch {}

  wireEmpProfileMenu();
  const profSettings = document.getElementById('emp-profile');
  const profDropdown = document.getElementById('profile-dropdown');
  if (profSettings) {
    profSettings.addEventListener('click', async (e) => {
      e.preventDefault();
      if (profDropdown) profDropdown.classList.add('hidden');
      await openEmployeeProfile(user);
    });
  }
}

function handleEmpRoute(user){
  const hash = (location.hash || '').replace('#','').trim().toLowerCase();
  if (hash === 'payslips') { renderPayslipsOnly(user); }
  else if (hash === 'requests') { renderLeaveRequestsOnly(user); }
  else if (hash === 'attendance') { renderAttendanceOnly(user); }
  else { render(user); }
}

async function renderPayslipsOnly(user){
  const app = document.getElementById('emp-app');
  app.innerHTML = `
    <section class="grid grid-cols-1 gap-4">
      <div class="bg-white rounded-xl shadow-sm hover:shadow-md transition-shadow border border-gray-100 p-4">
        <div class="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h3 class="font-semibold text-gray-900 tracking-tight">Payslips</h3>
          <div class="flex flex-wrap items-center gap-2">
            <button id="ps-active-btn" type="button" class="px-2 py-1 text-xs rounded border bg-primary-600 text-white">Active</button>
            <button id="ps-history-btn" type="button" class="px-2 py-1 text-xs rounded border">History</button>
            <label class="flex items-center gap-2 text-sm text-gray-700">
              Sort by
              <select id="ps-order" class="rounded border px-2 py-1 text-sm">
                <option value="newest">Newest payroll first</option>
                <option value="oldest">Oldest payroll first</option>
              </select>
            </label>
          </div>
        </div>
        <div id="payslips" class="text-sm"></div>
      </div>
    </section>`;
  try { await animateEmpCards(app); } catch {}
  await renderPayslips(user);


  // Ensure header UI components remain interactive
  window.syncHeaderAvatar(user);

  // Fill header profile text
  try {
    const nameEl = document.getElementById('profile-name');
    const roleEl = document.getElementById('profile-role');
    const displayName = (() => {
      const first = (user.first_name || '').trim();
      const last = (user.last_name || '').trim();
      if (first || last) return `${first}${first && last ? ' ' : ''}${last}`.trim();
      const u = (user.username || '').trim();
      if (u.includes('@')) return u.split('@')[0];
      return u || 'Employee';
    })();
    if (nameEl) nameEl.textContent = displayName;
    if (roleEl) roleEl.textContent = user.role || 'employee';
  } catch {}

  // Wire profile dropdown and actions
  wireEmpProfileMenu();
  const profSettings = document.getElementById('emp-profile');
  const profDropdown = document.getElementById('profile-dropdown');
  if (profSettings) {
    profSettings.addEventListener('click', async (e) => {
      e.preventDefault();
      if (profDropdown) profDropdown.classList.add('hidden');
      await openEmployeeProfile(user);
    });
  }
}

async function renderAttendanceOnly(user){
  const app = document.getElementById('emp-app');
  app.innerHTML = `
    <section class="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <div class="bg-white rounded-xl shadow-sm hover:shadow-md transition-shadow border border-gray-100 p-4">
        <h3 class="font-semibold text-gray-900 tracking-tight mb-2">Today's Attendance</h3>
        <ul id="today-att-details" class="text-sm space-y-1"></ul>
      </div>
      <div class="bg-white rounded-xl shadow-sm hover:shadow-md transition-shadow border border-gray-100 p-4">
        <h3 class="font-semibold text-gray-900 tracking-tight mb-2">This Week</h3>
        <ul id="week-att-summary" class="text-sm space-y-1"></ul>
      </div>
    </section>
    <section class="mt-4">
      <div class="bg-white rounded-xl shadow-sm hover:shadow-md transition-shadow border border-gray-100 p-4">
        <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h3 class="font-semibold text-gray-900 tracking-tight">Attendance Logs</h3>
          <form id="emp-att-filter" class="flex flex-wrap items-end gap-2 text-sm">
            <button type="button" id="emp-att-previous-month" class="rounded border px-3 py-1.5 hover:bg-gray-50">Previous month</button>
            <label class="grid gap-1">From<input type="date" id="emp-att-start" class="border rounded px-2 py-1" required /></label>
            <label class="grid gap-1">To<input type="date" id="emp-att-end" class="border rounded px-2 py-1" required /></label>
            <button type="submit" class="px-3 py-1.5 rounded border hover:bg-gray-50">Apply</button>
          </form>
        </div>
        <p id="emp-att-status" role="status" class="text-sm text-gray-600"></p>
        <div id="emp-log-table"></div>
      </div>
    </section>`;

  try { await animateEmpCards(app); } catch {}
  // Helpers

  const fmtDate = (s) => { try { const d = new Date(String(s).includes('T') ? s : `${s}T00:00:00`); return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); } catch { return String(s||''); } };

  const fmtTime = (t) => { try { const [hh, mm] = String(t||'').split(':').map(n=>parseInt(n,10)); if (!Number.isFinite(hh)) return ''; const ampm = hh>=12?'PM':'AM'; const h = ((hh%12)||12); return `${h}:${String(mm||0).padStart(2,'0')} ${ampm}`; } catch { return String(t||''); } };
  const toMinutes = (t) => { try { const [hh, mm] = String(t||'').split(':').map(n=>parseInt(n,10)); return (hh*60 + (mm||0)); } catch { return NaN; } };
  const inRange = (d, a, b) => { const x = new Date(d).setHours(0,0,0,0); return x >= new Date(a).setHours(0,0,0,0) && x <= new Date(b).setHours(0,0,0,0); };
const weekRange = (base = new Date()) => { const d = new Date(base); const day = d.getDay(); const diffToMon = (day+6)%7; const start = new Date(d); start.setDate(d.getDate()-diffToMon); const end = new Date(start); end.setDate(start.getDate()+6); return { start: start.toISOString().slice(0,10), end: end.toISOString().slice(0,10) }; };

  // Load data
  const today = new Date().toISOString().slice(0,10);
  const { start: wkStart, end: wkEnd } = weekRange(new Date());

  const [attTodayRes, attWeekRes, otRes, utRes, lvRes] = await Promise.all([
    axios.get(`${baseApiUrl}/attendance.php`, { params: { operation: 'getAttendance', start_date: today, end_date: today } }),
    axios.get(`${baseApiUrl}/attendance.php`, { params: { operation: 'getAttendance', start_date: wkStart, end_date: wkEnd } }),
    axios.get(`${baseApiUrl}/overtime.php`, { params: { operation: 'listByEmployee', employee_id: user.employee_id } }),
    axios.get(`${baseApiUrl}/undertime.php`, { params: { operation: 'listByEmployee', employee_id: user.employee_id } }),
    axios.get(`${baseApiUrl}/leaves.php`, { params: { operation: 'listByEmployee', employee_id: user.employee_id } })
  ].map(request => request.catch(() => null)));

  const todayRec = (Array.isArray(attTodayRes?.data) ? attTodayRes.data : []).find(r => String(r.employee_id) === String(user.employee_id)) || null;
  const weekAtt = (Array.isArray(attWeekRes?.data) ? attWeekRes.data : []).filter(r => String(r.employee_id) === String(user.employee_id));
  const otList = Array.isArray(otRes?.data) ? otRes.data : [];
  const utList = Array.isArray(utRes?.data) ? utRes.data : [];
  const lvList = Array.isArray(lvRes?.data) ? lvRes.data : [];

  // Today details
  const SHIFT_START = '08:00';
  const tDate = fmtDate(today);
  const tIn = todayRec?.time_in || '';
  const tOut = todayRec?.time_out || '';
  const tStatusRaw = String(todayRec?.status || '').toLowerCase();
  const isPresent = ['present','late','undertime','leave'].includes(tStatusRaw);
  let lateMins = 0;
  if (tIn && Number.isFinite(toMinutes(tIn)) && Number.isFinite(toMinutes(SHIFT_START))) {
    lateMins = Math.max(0, toMinutes(tIn) - toMinutes(SHIFT_START));
  }
  const statusText = (() => {
    if (tStatusRaw === 'late' || (isPresent && lateMins>0)) return `Present (Late by ${lateMins} mins)`;
    if (tStatusRaw === 'undertime') return 'Present (Undertime)';
    if (tStatusRaw === 'leave') return 'On Leave';
    if (tStatusRaw === 'absent') return 'Absent';
    return isPresent ? 'Present' : (tStatusRaw ? tStatusRaw : 'No record');
  })();
  const otToday = (otList || []).find(o => String(o.work_date) === today);
  const utToday = (utList || []).find(u => String(u.work_date) === today);
  const otTodayText = (() => {
    if (!otToday) return 'None';
    const h = (otToday.hours != null) ? Number(otToday.hours) : NaN;
    if (Number.isFinite(h) && h>0) return `${h} hrs`;
    if (otToday.start_time && otToday.end_time) return `${otToday.start_time} – ${otToday.end_time}`;
    return 'None';
  })();
  const utTodayText = (() => {
    if (!utToday) return 'None';
    const h = (utToday.hours != null) ? Number(utToday.hours) : NaN;
    if (Number.isFinite(h) && h>0) return `${h} hrs`;
    if (utToday.end_time) return `Time Out: ${fmtTime(utToday.end_time)}`;
    return 'None';
  })();

  const todayList = document.getElementById('today-att-details');
  if (todayList) {
    todayList.innerHTML = `
      <li>Date: <strong>${tDate}</strong></li>
      <li>Time In: <strong>${tIn ? fmtTime(tIn) : '—'}</strong></li>
      <li>Time Out: <strong>${tOut ? fmtTime(tOut) : '—'}</strong></li>
      <li>Status: <strong>${statusText}</strong></li>
      <li>Overtime: <strong>${otTodayText}</strong></li>
      <li>Undertime: <strong>${utTodayText}</strong></li>`;
  }

  // This week summary
  const workedDays = weekAtt.filter(r => ['present','late','undertime'].includes(String(r.status||'').toLowerCase())).length;
  const absents = weekAtt.filter(r => String(r.status||'').toLowerCase() === 'absent').length;
  const otHoursWeek = (otList || []).filter(o => inRange(o.work_date, wkStart, wkEnd)).reduce((sum,o)=>sum + (Number(o.hours)||0), 0);
  const fmtHoursHM = (hours) => {
    const total = Math.round(Number(hours || 0) * 60);
    const h = Math.floor(total / 60);
    const m = total % 60;
    const parts = [];
    if (h > 0) parts.push(`${h}h`);
    if (m > 0) parts.push(`${m}mins`);
    return parts.length ? parts.join(' ') : '0';
  };

  // Approved leave days overlapping the week
  const overlapDays = (s, e) => {
    try {
      const start = new Date(String(s).includes('T')?s:`${s}T00:00:00`);
      const end = new Date(String(e||s).includes('T')? (e||s) : `${e||s}T00:00:00`);
      const ws = new Date(`${wkStart}T00:00:00`), we = new Date(`${wkEnd}T00:00:00`);
      const from = new Date(Math.max(start, ws));
      const to = new Date(Math.min(end, we));
      if (to < from) return 0;
      const msPerDay = 24*60*60*1000;
      const days = Math.round((Date.UTC(to.getFullYear(), to.getMonth(), to.getDate()) - Date.UTC(from.getFullYear(), from.getMonth(), from.getDate()))/msPerDay) + 1;
      return Math.max(0, days);
    } catch { return 0; }
  };
  const approvedLeaves = (lvList || []).filter(l => String(l.status||'').toLowerCase() === 'approved');
  const totalLeaveDaysWeek = approvedLeaves.reduce((sum,l)=> sum + overlapDays(l.start_date, l.end_date), 0);
  const firstApprovedType = approvedLeaves.find(l => overlapDays(l.start_date, l.end_date) > 0)?.leave_type || '';

  const wk = document.getElementById('week-att-summary');
  if (wk) {
    const leaveLabel = totalLeaveDaysWeek > 0 ? `${totalLeaveDaysWeek} ${totalLeaveDaysWeek===1?'day':'days'} (Approved${firstApprovedType?` – ${firstApprovedType}`:''})` : '0 day';
    wk.innerHTML = `
      <li>Worked Days: <strong>${workedDays}</strong></li>
      <li>Absent: <strong>${absents}</strong></li>
      <li>Overtime: <strong>${fmtHoursHM(otHoursWeek)}</strong></li>
      <li>Leave: <strong>${leaveLabel}</strong></li>`;
  }

  const filter = document.getElementById('emp-att-filter');
  const startInput = document.getElementById('emp-att-start');
  const endInput = document.getElementById('emp-att-end');
  const logStatus = document.getElementById('emp-att-status');
  const log = document.getElementById('emp-log-table');
  const localDate = new Date();
  const localToday = new Date(localDate.getTime() - localDate.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  startInput.value = localToday.slice(0, 7) + '-01';
  endInput.value = localToday;

  const settingsRequest = axios.get(`${baseApiUrl}/system.php`, {
    params: { operation: 'getSystemSettings' }
  }).then(response => response.data).catch(() => null);
  const applyButton = filter.querySelector('button[type="submit"]');
  const previousMonthButton = document.getElementById('emp-att-previous-month');

  async function loadLog() {
    const startDate = startInput.value;
    const endDate = endInput.value;
    if (!startDate || !endDate || startDate > endDate) {
      logStatus.textContent = 'Choose an end date on or after the start date.';
      return;
    }

    applyButton.disabled = true;
    previousMonthButton.disabled = true;
    logStatus.textContent = 'Loading attendance records…';
    try {
      const [response, settings] = await Promise.all([
        axios.get(`${baseApiUrl}/attendance.php`, {
          params: { operation: 'getAttendance', employee_id: user.employee_id, start_date: startDate, end_date: endDate }
        }),
        settingsRequest
      ]);
      if (!Array.isArray(response.data)) throw new Error('Invalid attendance response');
      const attendance = response.data.filter(row => String(row.employee_id) === String(user.employee_id));
      const inPeriod = row => row.work_date >= startDate && row.work_date <= endDate;
      log.innerHTML = renderDailyTimeRecord({
        employee: user, startDate, endDate, attendance, settings,
        undertime: Array.isArray(utRes?.data) ? utList.filter(inPeriod) : null,
        overtime: Array.isArray(otRes?.data) ? otList.filter(inPeriod) : null,
        leaves: lvList
      });
      logStatus.textContent = '';
    } catch {
      log.innerHTML = '';
      logStatus.textContent = 'Could not load attendance records. Select Apply to try again.';
    } finally {
      applyButton.disabled = false;
      previousMonthButton.disabled = false;
    }
  }

  filter.addEventListener('submit', event => {
    event.preventDefault();
    if (!applyButton.disabled) loadLog();
  });
  previousMonthButton.addEventListener('click', () => {
    const month = new Date(`${(startInput.value || localToday).slice(0, 7)}-01T00:00:00Z`);
    const lastDay = new Date(month);
    lastDay.setUTCDate(0);
    month.setUTCMonth(month.getUTCMonth() - 1);
    startInput.value = month.toISOString().slice(0, 10);
    endInput.value = lastDay.toISOString().slice(0, 10);
    loadLog();
  });
  await loadLog();

  // Header UI
  window.syncHeaderAvatar(user);
  try {
    const nameEl = document.getElementById('profile-name');
    const roleEl = document.getElementById('profile-role');
    const displayName = (() => {
      const first = (user.first_name || '').trim();
      const last = (user.last_name || '').trim();
      if (first || last) return `${first}${first && last ? ' ' : ''}${last}`.trim();
      const u = (user.username || '').trim();
      if (u.includes('@')) return u.split('@')[0];
      return u || 'Employee';
    })();
    if (nameEl) nameEl.textContent = displayName;
    if (roleEl) roleEl.textContent = user.role || 'employee';
  } catch {}
  wireEmpProfileMenu();
  const profSettings = document.getElementById('emp-profile');
  const profDropdown = document.getElementById('profile-dropdown');
  if (profSettings) {
    profSettings.addEventListener('click', async (e) => {
      e.preventDefault();
      if (profDropdown) profDropdown.classList.add('hidden');
      await openEmployeeProfile(user);
    });
  }
}

async function renderLeaveRequestsOnly(user){
  const app = document.getElementById('emp-app');
  app.innerHTML = `
    <section class="grid grid-cols-1 gap-4">
      <div id="leave-balances" class="mb-2"></div>
      <div class="bg-white rounded-xl shadow-sm hover:shadow-md transition-shadow border border-gray-100 p-4">
        <h3 class="font-semibold text-gray-900 tracking-tight mb-2">Leave Requests</h3>
        <div class="mb-3">
          <input id="lv-search" type="text" class="w-full max-w-xs border rounded px-3 py-2 text-sm" placeholder="Search leave requests..." />
        </div>
        <div id="leave-list" class="text-sm max-h-64 overflow-y-auto pr-1"></div>
      </div>
    </section>
    <div id="leave-modal" class="portal-modal fixed inset-0 hidden z-50">
      <div class="absolute inset-0 bg-black/50" data-close="true"></div>
      <div class="relative mx-auto mt-24 w-full max-w-md">
        <div class="bg-white rounded-lg shadow">
          <div class="flex items-center justify-between border-b px-4 py-3"><h5 class="font-semibold">New Leave Request</h5><button class="text-gray-500 text-xl" data-close="true">×</button></div>
          <div class="p-4 grid gap-3">
            <div>
              <label class="block text-sm text-gray-600 mb-1">Leave Type</label>
              <select id="lv-type" class="w-full border rounded px-3 py-2">
                <option value="" selected disabled>Select leave type</option>
              </select>
            </div>
            <p id="lv-date-limit" class="text-sm text-gray-600" role="status"></p>
            <div>
              <label class="block text-sm text-gray-600 mb-1">Start date</label>
              <input id="lv-start" aria-describedby="lv-date-limit" type="date" disabled min="${leaveDateMin()}" class="w-full border rounded px-3 py-2" />
            </div>
            <div>
              <label class="block text-sm text-gray-600 mb-1">End date</label>
              <input id="lv-end" aria-describedby="lv-date-limit" type="date" disabled min="${leaveDateMin()}" class="w-full border rounded px-3 py-2" />
            </div>
            <div>
              <label class="block text-sm text-gray-600 mb-1">Reason</label>
              <textarea id="lv-reason" rows="3" class="w-full border rounded px-3 py-2"></textarea>
            </div>
          </div>
          <div class="flex justify-end gap-2 border-t px-4 py-3">
            <button class="px-3 py-2 text-sm rounded border" data-close="true">Cancel</button>
            <button id="lv-save" class="px-3 py-2 text-sm rounded bg-primary-600 text-white hover:bg-primary-700">Submit</button>
          </div>
        </div>
      </div>
    </div>`;

  try { await animateEmpCards(app); } catch {}
  await renderLeaves(user);

  // Wire leave search
  const lvSearchInput = document.getElementById('lv-search');
  if (lvSearchInput) {
    lvSearchInput.addEventListener('input', async () => {
      await renderLeaves(user);
    });
  }



  // Header UI
  window.syncHeaderAvatar(user);
  try {
    const nameEl = document.getElementById('profile-name');
    const roleEl = document.getElementById('profile-role');
    const displayName = (() => {
      const first = (user.first_name || '').trim();
      const last = (user.last_name || '').trim();
      if (first || last) return `${first}${first && last ? ' ' : ''}${last}`.trim();
      const u = (user.username || '').trim();
      if (u.includes('@')) return u.split('@')[0];
      return u || 'Employee';
    })();
    if (nameEl) nameEl.textContent = displayName;
    if (roleEl) roleEl.textContent = user.role || 'employee';
  } catch {}

  wireEmpProfileMenu();
  const profSettings = document.getElementById('emp-profile');
  const profDropdown = document.getElementById('profile-dropdown');
  if (profSettings) {
    profSettings.addEventListener('click', async (e) => {
      e.preventDefault();
      if (profDropdown) profDropdown.classList.add('hidden');
      await openEmployeeProfile(user);
    });
  }

  // Leave modal wiring
  const modal = document.getElementById('leave-modal');
  const close = () => modal.classList.add('hidden');
  const saveBtn = document.getElementById('lv-save');

  if (modal) {
    modal.querySelectorAll('[data-close="true"]').forEach(el => el.addEventListener('click', close));
  }

  if (saveBtn) {
    saveBtn.addEventListener('click', async () => {
      const start = (document.getElementById('lv-start').value||'').trim();
      const end = (document.getElementById('lv-end').value||'').trim();
      const reason = (document.getElementById('lv-reason').value||'').trim();
      const typeRaw = (document.getElementById('lv-type')?.value || '');
      if (!start || !end) { showToast('Please select start and end dates', 'warning'); return; }
      if (!typeRaw) { showToast('Please select a leave type', 'warning'); return; }
      if (!wireLeaveDateLimits(modal, () => window.__leaveBalances)(true)) return;
      try {
        try { await ensureSweetAlertAssets(); } catch {}
        const result = await Swal.fire({
          title: 'Submit leave request?',
          text: `${start} to ${end} (${typeRaw || 'Leave'})`,
          icon: 'question',
          showCancelButton: true,
          confirmButtonText: 'Submit',
          cancelButtonText: 'Cancel'
        });
        if (!result.isConfirmed) return;
        await submitLeaveRequest({ employee_id: user.employee_id, start_date: start, end_date: end, reason, leave_type: typeRaw });
        close();
        await renderLeaves(user);
        showToast('Leave request submitted', 'success');
      } catch (error) { showToast(leaveRequestError(error), 'error'); }
    });
  }
}

async function renderTodayAttendance(user){
  const el = document.getElementById('today-att');
  try {
    const today = new Date().toISOString().slice(0,10);
    const res = await axios.get(`${baseApiUrl}/attendance.php`, { params: { operation: 'getAttendance', start_date: today, end_date: today } });
    const rows = (res.data || []).filter(r => String(r.employee_id) === String(user.employee_id));
    if (!rows.length){ el.textContent = 'No record today'; return; }
    const r = rows[0];
    el.textContent = `Status: ${r.status} ${r.time_in ? `— Clocked in at ${r.time_in}` : ''}`;
  } catch { el.textContent = 'Unable to load'; }
}

async function renderAttendanceSummary(user){
  const el = document.getElementById('att-summary');
  try {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0,10);
    const end = new Date(now.getFullYear(), now.getMonth()+1, 0).toISOString().slice(0,10);
    const res = await axios.get(`${baseApiUrl}/attendance.php`, { params: { operation: 'getAttendance', start_date: start, end_date: end } });
    const rows = (res.data || []).filter(r => String(r.employee_id) === String(user.employee_id));
    const stats = { present: 0, absent: 0, leave: 0 };
    rows.forEach(r => {
      const st = String(r.status || '').toLowerCase();
      if (st === 'present' || st === 'late') {
        stats.present += 1; // Count 'late' as present
      } else if (st === 'absent') {
        stats.absent += 1;
      } else if (st === 'leave' || st === 'on leave') {
        stats.leave += 1;
      }
    });
    el.innerHTML = `
      <li>Days Present: <strong>${stats.present||0}</strong></li>
      <li>Days Absent: <strong>${stats.absent||0}</strong></li>
      <li>On Leave: <strong>${stats.leave||0}</strong></li>`;
  } catch { el.innerHTML = '<li>Error loading summary</li>'; }
}

async function renderLeaves(user){
  const el = document.getElementById('leave-list');
  try {
    const [history, balance] = await Promise.all([
      axios.get(`${baseApiUrl}/leaves.php`, { params: { operation: 'listByEmployee', employee_id: user.employee_id } }),
      axios.get(`${baseApiUrl}/leaves.php`, { params: { operation: 'getLeaveBalances' } })
    ]);
    let rows = history.data || [];
    const { remainingVacation, remainingSick, remainingBirthday } = balance.data;
    window.__leaveBalances = { remainingVacation, remainingSick, remainingBirthday };
    const { remainingVacation: BASE_VACATION, remainingSick: BASE_SICK, remainingBirthday: BASE_BIRTHDAY } = leaveAllocations;
    // Remove cancelled or self-cancelled (stored as rejected without manager) from the Leave Requests card
    rows = (rows || []).filter(l => {
      const st = String(l.status || '').toLowerCase();
      const rejectedBy = ((l && (l.rejected_by_username || l.rejected_by)) ? String(l.rejected_by_username || l.rejected_by) : '').trim();
      if (st === 'cancelled') return false;
      if (st === 'rejected' && rejectedBy === '') return false; // self-cancelled stored as rejected
      return true;
    });
    const q = (document.getElementById('lv-search')?.value || '').toLowerCase().trim();
    if (q) {
      rows = rows.filter(l => {
        const fields = [l.start_date||'', l.end_date||'', l.status||'', l.reason||'', l.leave_type||''].join(' ').toLowerCase();
        return fields.includes(q);
      });
    }
    const balEl = document.createElement('div');
    balEl.className = 'mb-3';
    balEl.innerHTML = `
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div class="rounded-xl border border-gray-200 bg-white p-5 shadow hover:shadow-md transition-shadow">
          <div class="text-[11px] uppercase tracking-wider text-gray-500">Vacation</div>
          <div class="mt-1 text-2xl font-bold text-gray-900">${remainingVacation}</div>
          <div class="text-xs text-gray-500">Base: ${BASE_VACATION} days</div>
        </div>
        <div class="rounded-xl border border-gray-200 bg-white p-5 shadow hover:shadow-md transition-shadow">
          <div class="text-[11px] uppercase tracking-wider text-gray-500">Sick</div>
          <div class="mt-1 text-2xl font-bold text-gray-900">${remainingSick}</div>
          <div class="text-xs text-gray-500">Base: ${BASE_SICK} days</div>
        </div>
        <div class="rounded-xl border border-gray-200 bg-white p-5 shadow hover:shadow-md transition-shadow">
        <div class="text-[11px] uppercase tracking-wider text-gray-500">Birthday</div>
        <div class="mt-1 text-2xl font-bold text-gray-900">${remainingBirthday}</div>
        <div class="text-xs text-gray-500">Base: ${BASE_BIRTHDAY} day</div>
        </div>
          <div class="sm:col-span-3 flex justify-end">
          <button id="btn-new-leave" class="inline-flex items-center px-3 py-2 text-sm font-medium rounded bg-primary-600 text-white hover:bg-primary-700">File new leave</button>
          </div>
      </div>
    `;
    // Fetch and include Overtime and Undertime requests in the same list
    let otRows = [];
    let utRows = [];
    try {
      const [otRes, utRes] = await Promise.all([
        axios.get(`${baseApiUrl}/overtime.php`, { params: { operation: 'listByEmployee', employee_id: user.employee_id } }),
        axios.get(`${baseApiUrl}/undertime.php`, { params: { operation: 'listByEmployee', employee_id: user.employee_id } })
      ]);
      otRows = otRes.data || [];
      utRows = utRes.data || [];
    } catch {}

    // Apply the same search filter (q) to OT/UT
    if (q) {
      const match = (s) => String(s || '').toLowerCase().includes(q);
      otRows = otRows.filter(o => match(o.work_date) || match(o.status) || match(o.reason) || match(o.hours) || match(o.start_time) || match(o.end_time));
      utRows = utRows.filter(u => match(u.work_date) || match(u.status) || match(u.reason) || match(u.hours));
    }

    // Combine Leaves + OT + UT into a single timeline list
    const items = [];
    (rows || []).forEach(l => items.push({
      kind: 'Leave',
      leave_type: l.leave_type,
      created_at: l.created_at || '',
      status: l.status,
      start_date: l.start_date,
      end_date: l.end_date,
      approved_by_username: l.approved_by_username,
      rejected_by_username: l.rejected_by_username,
      leave_id: l.leave_id
    }));
    (otRows || []).forEach(o => items.push({
      kind: 'Overtime',
      created_at: o.created_at || '',
      status: o.status,
      work_date: o.work_date,
      hours: (o.hours != null ? Number(o.hours).toFixed(2) : (o.start_time && o.end_time ? `${o.start_time} - ${o.end_time}` : '')),
      approved_by_username: o.approved_by_username,
      rejected_by_username: o.rejected_by_username
    }));
    (utRows || []).forEach(u => items.push({
      kind: 'Undertime',
      created_at: u.created_at || '',
      status: u.status,
      work_date: u.work_date,
      hours: (u.hours != null ? Number(u.hours).toFixed(2) : ''),
      approved_by_username: u.approved_by_username,
      rejected_by_username: u.rejected_by_username
    }));

    items.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));

    const list = document.createElement('div');
    list.innerHTML = items.length ? items.map(it => {
      if (it.kind === 'Leave') {
        return `
        <div class="flex items-center justify-between py-2 border-b last:border-b-0">
          <div>
            <div><span class="text-xs text-gray-500 mr-2">${escapeHtml(toTitleCaseName(String(it.leave_type || '').trim() || 'Leave request'))}</span>${it.start_date} → ${it.end_date}</div>
            ${it.status === 'approved' && it.approved_by_username ? `<div class=\"text-xs text-green-700\">Approved by ${escapeHtml(it.approved_by_username)}</div>` : ''}
            ${it.status === 'rejected' ? (it.rejected_by_username ? `<div class=\"text-xs text-red-700\">Rejected by ${escapeHtml(it.rejected_by_username)}</div>` : '') : (it.status === 'cancelled' ? `<div class=\"text-xs text-gray-600\">Cancelled by you</div>` : '')}
          </div>
          <div class="text-sm flex items-center gap-2">
            <span class="capitalize">${it.status === 'cancelled' ? 'cancelled' : it.status}</span>
            ${it.status === 'pending' ? `<button data-action=\"cancel\" data-id=\"${it.leave_id}\" class=\"px-2 py-1 text-xs rounded border border-red-600 text-red-700 hover:bg-red-50\">Cancel</button>` : ''}
          </div>
        </div>`;
      }
      // Overtime/Undertime rendering
      const kindTag = it.kind === 'Overtime' ? '[Overtime]' : '[Undertime]';
      const detail = it.hours ? `${it.work_date} — ${it.hours}h` : it.work_date;
      const approverInfo = it.status === 'approved' && it.approved_by_username ? `<div class=\"text-xs text-green-700\">Approved by ${it.approved_by_username}</div>` : (it.status === 'rejected' && it.rejected_by_username ? `<div class=\"text-xs text-red-700\">Rejected by ${it.rejected_by_username}</div>` : '');
      return `
      <div class="flex items-center justify-between py-2 border-b last:border-b-0">
        <div>
          <div><span class="text-xs text-gray-500 mr-2">${kindTag}</span>${detail}</div>
          ${approverInfo}
        </div>
        <div class="text-sm flex items-center gap-2">
          <span class="capitalize">${it.status}</span>
        </div>
      </div>`;
    }).join('') : '<div class="text-sm text-gray-500">No requests</div>';

    const balWrap = document.getElementById('leave-balances');
    if (balWrap) { balWrap.innerHTML = balEl.innerHTML; } else { el.appendChild(balEl); }
    el.innerHTML = '';
    el.appendChild(list);
    // Wire cancel buttons for pending leave requests
    list.querySelectorAll('[data-action="cancel"]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-id');
        if (!id) return;
        const res = await openLeaveCancelModal();
        if (!res || !res.confirmed) return;
        const reason = (res.reason || '').trim();
        try {
          const fd = new FormData();
          fd.append('operation', 'cancel');
          fd.append('json', JSON.stringify({ leave_id: id, reason }));
          const res = await axios.post(`${baseApiUrl}/leaves.php`, fd);
          const ok = res && res.data && ((res.data.success === 1) || (res.data === 1));
          if (ok) { showToast('Leave request cancelled', 'success'); }
          else { showToast('Failed to cancel leave request', 'error'); }
        } catch (error) {
          showToast(error.response?.data?.message || 'Failed to cancel leave request', 'error');
        }
        await Promise.all([
          renderLeaves(user),
          renderNotifications(user)
        ]);
      });
    });
  } catch { el.textContent = 'Unable to load'; }
}

async function renderNotifications(user){
  const el = document.getElementById('emp-notifs');
  if (!el) return;

  try {
    // Fetch notifications from database
    const response = await axios.get(`${baseApiUrl}/notifications.php`, {
      params: { operation: 'getNotifications' },
      withCredentials: true
    });

    let notifications = [];
    if (response.data && response.data.success) {
      notifications = response.data.notifications || [];
    }

    // If no notifications, show helpful tips
    if (notifications.length === 0) {
      el.innerHTML = `
        <li class="text-sm text-gray-500 italic">No notifications yet</li>
        <li class="text-sm text-gray-500 italic">• Reminder: Please clock in before 9:00 AM</li>
        <li class="text-sm text-gray-500 italic">• Tip: You can file a leave request from the dashboard</li>
      `;
      return;
    }

    el.innerHTML = notifications.map(n => `
      <li class="flex items-start justify-between gap-3 py-1 ${n.read_at ? 'opacity-75' : ''}">
        <div class="flex-1">
          <span class="${n.read_at ? 'text-gray-500' : 'text-gray-800 font-medium'}">${escapeHtml(n.message)}</span>
          <div class="text-xs text-gray-400">${formatNotifDate(n.created_at)}</div>
          ${n.type ? `<div class="text-xs text-blue-600">${n.type}</div>` : ''}
        </div>
        <div class="flex items-center gap-2 text-xs">
          ${!n.read_at ?
            `<button class="px-2 py-1 rounded border border-primary-600 text-primary-700" data-action="mark-read" data-id="${n.id}">Mark Read</button>` :
            `<button class="px-2 py-1 rounded border text-gray-600" data-action="mark-unread" data-id="${n.id}">Mark Unread</button>`
          }
        </div>
      </li>`).join('');

    // Wire item actions
    el.querySelectorAll('[data-action="mark-read"]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-id');
        await markNotificationAsRead(id);
        await renderNotifications(user);
      });
    });

    el.querySelectorAll('[data-action="mark-unread"]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-id');
        await markNotificationAsUnread(id);
        await renderNotifications(user);
      });
    });



  } catch (error) {
    console.error('Failed to load notifications:', error);
    el.innerHTML = '<li class="text-sm text-red-500">Failed to load notifications</li>';
  }
}

function addEmployeeNotification(user, text){
  const employeeId = user && user.employee_id ? user.employee_id : null;
  if (!employeeId) return;
  const list = loadEmployeeNotifications(employeeId);
  list.unshift({ id: String(Date.now()), text, created_at: new Date().toISOString(), read: false });
  saveEmployeeNotifications(employeeId, list);
}

function toggleEmployeeNotificationRead(employeeId, id){
  const list = loadEmployeeNotifications(employeeId);
  const idx = list.findIndex(n => String(n.id) === String(id));
  if (idx >= 0) { list[idx].read = !list[idx].read; }
  saveEmployeeNotifications(employeeId, list);
}

function deleteEmployeeNotification(employeeId, id){
  const list = loadEmployeeNotifications(employeeId).filter(n => String(n.id) !== String(id));
  saveEmployeeNotifications(employeeId, list);
}

function loadEmployeeNotifications(employeeId){
  const key = notifStorageKey(employeeId);
  try { return JSON.parse(localStorage.getItem(key) || '[]'); } catch { return []; }
}

function saveEmployeeNotifications(employeeId, list){
  const key = notifStorageKey(employeeId);
  try { localStorage.setItem(key, JSON.stringify(list)); } catch {}
}

function notifStorageKey(employeeId){
  return `intro_emp_notifs_${employeeId}`;
}


// Notification management functions
async function markNotificationAsRead(notificationId) {
  try {
    const fd = new FormData();
    fd.append('operation', 'markAsRead');
    fd.append('json', JSON.stringify({ notification_id: notificationId }));

    await axios.post(`${baseApiUrl}/notifications.php`, fd, { withCredentials: true });
    return true;
  } catch (error) {
    console.error('Failed to mark notification as read:', error);
    showToast('Failed to mark notification as read', 'error');
    return false;
  }
}

async function markNotificationAsUnread(notificationId) {
  try {
    // For now, we'll just delete and recreate the notification without read_at
    // In a real implementation, you'd want to add an unread operation to the API
    showToast('Marking as unread is not yet implemented', 'warning');
    return false;
  } catch (error) {
    console.error('Failed to mark notification as unread:', error);
    return false;
  }
}

// Employee Profile Modal
function ensureEmpProfileModal(){
  if (document.getElementById('empProfileModal')) return;
  const html = `
    <div id="empProfileModal" class="portal-modal fixed inset-0 z-50 hidden">
      <div class="absolute inset-0 bg-black/50" data-close="true"></div>
      <div class="relative mx-auto my-12 w-full max-w-3xl px-4">
        <div class="bg-white rounded-lg shadow max-h-[85vh] overflow-y-auto">
          <div class="flex items-center justify-between border-b px-4 py-3">
            <h5 class="font-semibold">My Profile</h5>
            <button class="text-gray-500 text-xl" data-close="true">×</button>
          </div>
          <div class="p-5">
            <div class="flex flex-col sm:flex-row gap-5">
              <div class="flex flex-col items-center sm:w-56">
                <div class="w-32 h-32 rounded-full bg-gray-100 border overflow-hidden flex items-center justify-center">
                  <img id="emp-prof-avatar" alt="Profile" class="w-full h-full object-cover hidden"/>
                  <svg id="emp-prof-avatar-ph" class="w-16 h-16 text-gray-400" viewBox="0 0 24 24" fill="currentColor"><path d="M12 12a5 5 0 100-10 5 5 0 000 10z"/><path d="M4 20a8 8 0 1116 0v1H4v-1z"/></svg>
                </div>
                <label class="mt-3 inline-flex items-center gap-2 px-3 py-1.5 text-sm rounded border bg-white cursor-pointer">
                  <svg class="w-4 h-4 text-gray-600" viewBox="0 0 20 20" fill="currentColor"><path d="M4 3a2 2 0 00-2 2v10a2 2 0 002 2h12a2 2 0 002-2V9.414a2 2 0 00-.586-1.414l-3.414-3.414A2 2 0 0012.586 4H12V3a1 1 0 10-2 0v1H7a1 1 0 00-1 1v1h8V5h1.586L19 8.414V15H1V5a2 2 0 012-2h1z"/></svg>
                  <span>Upload Image</span>
                  <input id="emp-prof-file" type="file" accept="image/*" class="hidden" />
                </label>
                <div class="flex items-center gap-3 mt-2">
                  <button id="emp-prof-save" class="px-3 py-1.5 text-sm rounded bg-primary-600 text-white hover:bg-primary-700">Save</button>
                  <button id="emp-prof-remove" class="px-3 py-1.5 text-sm rounded border">Remove</button>
                  <a href="#" id="emp-prof-reset-link" class="text-sm text-blue-600 hover:text-blue-800 underline ml-2">Reset password</a>
                </div>
              </div>
              <div class="flex-1 text-sm space-y-6">
                <div>
                  <div class="text-xs uppercase tracking-wide text-gray-500 mb-1">Personal Information</div>
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-2">
                    <div>
                      <div class="text-xs uppercase tracking-wide text-gray-500 mb-1">Name</div>
                      <div id="emp-prof-name" class="font-semibold text-gray-900"></div>
                    </div>
                    <div>
                      <div class="text-xs uppercase tracking-wide text-gray-500 mb-1">Gender</div>
                      <div id="emp-prof-gender" class="font-semibold text-gray-900"></div>
                    </div>
                    <div>
                      <div class="text-xs uppercase tracking-wide text-gray-500 mb-1">Date of Birth</div>
                      <div id="emp-prof-dob" class="font-semibold text-gray-900"></div>
                    </div>
                  </div>
                </div>
                <div>
                  <div class="text-xs uppercase tracking-wide text-gray-500 mb-1">Contact Information</div>
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-2">
                    <div>
                      <div class="text-xs uppercase tracking-wide text-gray-500 mb-1">Email</div>
                      <div id="emp-prof-email" class="font-semibold text-gray-900 break-words"></div>
                    </div>
                    <div>
                      <div class="text-xs uppercase tracking-wide text-gray-500 mb-1">Phone</div>
                      <div id="emp-prof-phone" class="font-semibold text-gray-900"></div>
                    </div>
                    <div class="sm:col-span-2">
                      <div class="text-xs uppercase tracking-wide text-gray-500 mb-1">Address</div>
                      <div id="emp-prof-address" class="font-semibold text-gray-900"></div>
                    </div>
                  </div>
                </div>
                <div>
                  <div class="text-xs uppercase tracking-wide text-gray-500 mb-1">Employment Information</div>
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-2">
                    <div>
                      <div class="text-xs uppercase tracking-wide text-gray-500 mb-1">Employee ID</div>
                      <div id="emp-prof-eid" class="font-semibold text-gray-900"></div>
                    </div>
                    <div>
                      <div class="text-xs uppercase tracking-wide text-gray-500 mb-1">Status</div>
                      <div id="emp-prof-status" class="font-semibold text-gray-900"></div>
                    </div>
                    <div>
                      <div class="text-xs uppercase tracking-wide text-gray-500 mb-1">Department</div>
                      <div id="emp-prof-dept" class="font-semibold text-gray-900"></div>
                    </div>
                    <div>
                      <div class="text-xs uppercase tracking-wide text-gray-500 mb-1">Position</div>
                      <div id="emp-prof-pos" class="font-semibold text-gray-900"></div>
                    </div>
                    <div>
                      <div class="text-xs uppercase tracking-wide text-gray-500 mb-1">Date Hired</div>
                      <div id="emp-prof-hired" class="font-semibold text-gray-900"></div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
                                  </div>
          <div class="flex justify-end gap-2 border-t px-4 py-3">
            <button class="px-3 py-2 text-sm rounded border" data-close="true">Close</button>
          </div>
        </div>
      </div>
    </div>`;
  document.body.insertAdjacentHTML('beforeend', html);
  const modal = document.getElementById('empProfileModal');
  modal.querySelectorAll('[data-close="true"]').forEach(el => el.addEventListener('click', () => modal.classList.add('hidden')));
}

// Floating card modal for resetting password
function ensureEmpResetPwdModal(){
  if (document.getElementById('empResetPwdModal')) return;
  const html = `
    <div id="empResetPwdModal" class="portal-modal fixed inset-0 z-50 hidden">
      <div class="absolute inset-0 bg-black/50" data-close="true"></div>
      <div class="relative mx-auto my-24 w-full max-w-md px-4">
        <div class="bg-white rounded-lg shadow">
          <div class="flex items-center justify-between border-b px-4 py-3">
            <h5 class="font-semibold">Reset Password</h5>
            <button class="text-gray-500 text-xl" data-close="true">×</button>
          </div>
          <div class="p-4 grid gap-3">
            <div>
              <label class="block text-sm text-gray-600 mb-1">New Password</label>
              <input id="emp-resetpwd-new" type="password" class="w-full border rounded px-3 py-2" placeholder="Enter new password" />
              <div id="emp-resetpwd-strength" class="mt-1 text-xs text-gray-500 hidden"></div>
            </div>
            <div>
              <label class="block text-sm text-gray-600 mb-1">Confirm Password</label>
              <input id="emp-resetpwd-confirm" type="password" class="w-full border rounded px-3 py-2" placeholder="Re-enter new password" />
              <div id="emp-resetpwd-match" class="mt-1 text-xs"></div>
            </div>
          </div>
          <div class="flex justify-end gap-2 border-t px-4 py-3">
            <button id="emp-resetpwd-cancel" class="px-3 py-2 text-sm rounded border" data-close="true">Cancel</button>
            <button id="emp-resetpwd-save" class="px-3 py-2 text-sm rounded bg-primary-600 text-white hover:bg-primary-700">Update Password</button>
          </div>
        </div>
      </div>
    </div>`;
  document.body.insertAdjacentHTML('beforeend', html);
  const modal = document.getElementById('empResetPwdModal');
  modal.querySelectorAll('[data-close="true"]').forEach(el => el.addEventListener('click', () => modal.classList.add('hidden')));
}

// Floating card modal to confirm leave cancellation with optional reason
function ensureLeaveCancelModal(){
  if (document.getElementById('leaveCancelModal')) return;
  const html = `
    <div id="leaveCancelModal" class="portal-modal fixed inset-0 z-50 hidden">
      <div class="absolute inset-0 bg-black/50" data-close="true"></div>
      <div class="relative mx-auto my-24 w-full max-w-md px-4">
        <div class="bg-white rounded-lg shadow">
          <div class="flex items-center justify-between border-b px-4 py-3">
            <h5 class="font-semibold">Cancel Leave Request</h5>
            <button class="text-gray-500 text-xl" data-close="true">×</button>
          </div>
          <div class="p-4 grid gap-3">
            <div class="text-sm text-gray-700">Are you sure you want to cancel this leave request?</div>
            <div>
              <label class="block text-sm text-gray-600 mb-1">Reason (optional)</label>
              <textarea id="leave-cancel-reason" rows="3" class="w-full border rounded px-3 py-2" placeholder="Enter a reason (optional)"></textarea>
            </div>
          </div>
          <div class="flex justify-end gap-2 border-t px-4 py-3">
            <button class="px-3 py-2 text-sm rounded border" data-close="true" id="leave-cancel-no">No</button>
            <button class="px-3 py-2 text-sm rounded bg-primary-600 text-white hover:bg-primary-700" id="leave-cancel-yes">Yes, Cancel</button>
          </div>
        </div>
      </div>
    </div>`;
  document.body.insertAdjacentHTML('beforeend', html);
  const modal = document.getElementById('leaveCancelModal');
  modal.querySelectorAll('[data-close="true"]').forEach(el => el.addEventListener('click', () => modal.classList.add('hidden')));
}

function openLeaveCancelModal(){
  ensureLeaveCancelModal();
  const modal = document.getElementById('leaveCancelModal');
  const reasonEl = document.getElementById('leave-cancel-reason');
  const yesBtn = document.getElementById('leave-cancel-yes');
  const noBtn = document.getElementById('leave-cancel-no');
  if (reasonEl) reasonEl.value = '';
  modal.classList.remove('hidden');
  return new Promise((resolve) => {
    const onNo = () => { cleanup(); resolve({ confirmed: false, reason: '' }); };
    const onYes = () => { const reason = reasonEl ? reasonEl.value : ''; cleanup(); resolve({ confirmed: true, reason }); };
    function cleanup(){
      modal.classList.add('hidden');
      if (noBtn) noBtn.removeEventListener('click', onNo);
      if (yesBtn) yesBtn.removeEventListener('click', onYes);
    }
    if (noBtn) noBtn.addEventListener('click', onNo);
    if (yesBtn) yesBtn.addEventListener('click', onYes);
    // Also treat clicking overlay/close button as cancel
    modal.querySelectorAll('[data-close="true"]').forEach(el => el.addEventListener('click', onNo, { once: true }));
  });
}

function profileImgKey(empId){ return `intro_emp_profile_img_${empId}`; }
function loadProfileImg(empId){ try { return localStorage.getItem(profileImgKey(empId)) || ''; } catch { return ''; } }
function saveProfileImg(empId, dataUrl){ try { if (dataUrl) localStorage.setItem(profileImgKey(empId), dataUrl); else localStorage.removeItem(profileImgKey(empId)); } catch {} }
function toTitleCaseName(s){ return String(s||'').split(' ').map(w => w? w[0].toUpperCase()+w.slice(1).toLowerCase() : '').join(' '); }

async function fileToDataUrl(file){
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function openEmployeeProfile(user){
  ensureEmpProfileModal();
  const modal = document.getElementById('empProfileModal');
  // Ensure a "Download QR" button is present next to the footer Close button and wire its click handler
  try {
    const closeBtns = modal ? modal.querySelectorAll('button[data-close="true"]') : [];
    let footerClose = null;
    if (closeBtns && closeBtns.length) {
      closeBtns.forEach(b => { if (String(b.textContent||'').trim() === 'Close') footerClose = b; });
    }
    if (footerClose && !document.getElementById('emp-prof-download-qr')) {
      const qrBtn = document.createElement('button');
      qrBtn.id = 'emp-prof-download-qr';
      qrBtn.className = 'px-3 py-2 text-sm rounded bg-primary-600 text-white hover:bg-primary-700';
      qrBtn.textContent = 'Download QR';
      try { footerClose.parentNode.insertBefore(qrBtn, footerClose); } catch {}
    }
  } catch {}
  // Click handler to generate and download the employee QR code
  try {
    const dlBtn = document.getElementById('emp-prof-download-qr');
    if (dlBtn) {
      dlBtn.onclick = async () => {
        try {
          // Resolve user/employee info
          let me = null;
          try { const s = sessionStorage.getItem('currentUser'); if (s) me = JSON.parse(s); } catch {}
          if (!me || !me.employee_id) me = (typeof user !== 'undefined' && user) ? user : me;
          const id = me && me.employee_id ? me.employee_id : null;
          if (!id) { showToast('Employee information unavailable', 'error'); return; }
          // Fetch latest employee info for accurate name
          let empRec = null; try { const r = await axios.get(`${baseApiUrl}/employees.php`, { params: { operation: 'getEmployee', employee_id: id } }); empRec = r && r.data ? r.data : null; } catch {}
          const first = (empRec && empRec.first_name) ? empRec.first_name : (me.first_name || '');
          const last = (empRec && empRec.last_name) ? empRec.last_name : (me.last_name || '');
          const fullName = (function toTitleCaseName(s){ return String(s||'').split(' ').map(w => w? w[0].toUpperCase()+w.slice(1).toLowerCase() : '').join(' '); })(`${first} ${last}`.trim());
          const pad3 = (n) => String(Number(n)||0).toString().padStart(3, '0');
          const year = new Date().getFullYear();
          const code = `EMP${year}-${pad3(id)}`;
          const payload = JSON.stringify({ type: 'employee', employee_id: id, name: fullName, code });
          // Load QR library if needed
          if (!window.QRCode) {
            await new Promise((resolve) => {
              const s = document.createElement('script');
              s.src = 'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js';
              s.onload = resolve; s.onerror = resolve;
              document.head.appendChild(s);
            });
          }
          // Build QR offscreen
          const temp = document.createElement('div');
          temp.style.position = 'fixed'; temp.style.left = '-9999px'; temp.style.top = '0';
          document.body.appendChild(temp);
          try { new (window.QRCode || function(){}) (temp, { text: payload, width: 256, height: 256, correctLevel: window.QRCode && window.QRCode.CorrectLevel ? window.QRCode.CorrectLevel.M : 1 }); } catch {}
          await new Promise(r => setTimeout(r, 80));
          const img = temp.querySelector('img');
          const canvas = temp.querySelector('canvas');
          // Convert QR to a framed image like admin QR
          function createFramedFromSource(qrImg, qrCanvas, opts) {
            let srcCanvas = null;
            let size = 256;
            if (qrCanvas) {
              srcCanvas = qrCanvas;
              size = qrCanvas.width || 256;
            } else if (qrImg && qrImg.src) {
              const tempC = document.createElement('canvas');
              const tctx = tempC.getContext('2d');
              tempC.width = qrImg.naturalWidth || 256;
              tempC.height = qrImg.naturalHeight || 256;
              try { tctx.drawImage(qrImg, 0, 0, tempC.width, tempC.height); } catch {}
              srcCanvas = tempC;
              size = tempC.width;
            } else {
              return '';
            }
            const borderWidth = Number.isFinite(opts.borderWidth) ? opts.borderWidth : 8;
            const margin = Number.isFinite(opts.margin) ? opts.margin : 16;
            const borderColor = opts.borderColor || '#ffffff';
            const bgColor = opts.bgColor || '#ffffff';
            const radius = Number.isFinite(opts.radius) ? opts.radius : 12;
            const outSize = size + 2 * (borderWidth + margin);
            const out = document.createElement('canvas');
            out.width = outSize; out.height = outSize;
            const ctx = out.getContext('2d');
            if (ctx) {
              ctx.imageSmoothingEnabled = false;
              const drawRoundedRect = (c, x, y, w, h, r) => {
                const rr = Math.max(0, Math.min(r, Math.min(w, h) / 2));
                c.beginPath();
                c.moveTo(x + rr, y);
                c.arcTo(x + w, y, x + w, y + h, rr);
                c.arcTo(x + w, y + h, x, y + h, rr);
                c.arcTo(x, y + h, x, y, rr);
                c.arcTo(x, y, x + w, y, rr);
                c.closePath();
              };
              // Background
              ctx.fillStyle = bgColor;
              drawRoundedRect(ctx, 0, 0, out.width, out.height, radius);
              ctx.fill();
              // Border
              const bx = margin;
              const by = margin;
              const bw = out.width - 2 * margin;
              const bh = out.height - 2 * margin;
              ctx.strokeStyle = borderColor;
              ctx.lineWidth = borderWidth;
              drawRoundedRect(ctx, bx + borderWidth / 2, by + borderWidth / 2, bw - borderWidth, bh - borderWidth, Math.max(0, radius - margin / 2));
              ctx.stroke();
              // Draw QR
              const offset = margin + borderWidth;
              ctx.drawImage(srcCanvas, offset, offset, size, size);
            }
            return out.toDataURL('image/png');
          }
          const framed = createFramedFromSource(img, canvas, { borderWidth: 8, margin: 16, borderColor: '#ffffff', bgColor: '#ffffff', radius: 12 });
          try { document.body.removeChild(temp); } catch {}
          if (!framed) { showToast('Failed to generate QR code.', 'error'); return; }
          const a = document.createElement('a');
          a.href = framed;
          a.download = `employee-${code}.png`;
          document.body.appendChild(a);
          a.click();
          a.remove();
        } catch {}
      };
    }
  } catch {}
  const eidEl = document.getElementById('emp-prof-eid');
  const statusEl = document.getElementById('emp-prof-status');
  const nameEl = document.getElementById('emp-prof-name');
  const genderEl = document.getElementById('emp-prof-gender');
  const addrEl = document.getElementById('emp-prof-address');
  const emailEl = document.getElementById('emp-prof-email');
  const phoneEl = document.getElementById('emp-prof-phone');
  const deptEl = document.getElementById('emp-prof-dept');
  const posEl = document.getElementById('emp-prof-pos');
  const dobEl = document.getElementById('emp-prof-dob');
  const hiredEl = document.getElementById('emp-prof-hired');
  const img = document.getElementById('emp-prof-avatar');
  const imgPh = document.getElementById('emp-prof-avatar-ph');
  const fileInput = document.getElementById('emp-prof-file');
  const saveBtn = document.getElementById('emp-prof-save');
  const remBtn = document.getElementById('emp-prof-remove');

  // Load employee details
  let emp = null;
  try {
    const res = await axios.get(`${baseApiUrl}/employees.php`, { params: { operation: 'getEmployee', employee_id: user.employee_id } });
    emp = res.data || {};
  } catch {}

  const fmtDate = (s) => { try { const d = new Date(s); return isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { year:'numeric', month:'short', day:'numeric' }); } catch { return ''; } };
  const formatEmployeeCode = (id) => { const year = new Date().getFullYear(); const n = Number(id)||0; return `EMP${year}-${String(n).padStart(3,'0')}`; };
  const genderStr = toTitleCaseName(emp?.gender || '');
  const fullName = toTitleCaseName(`${emp?.first_name || user.first_name || ''} ${emp?.last_name || user.last_name || ''}`.trim());

  if (eidEl) eidEl.textContent = emp?.employee_id ? formatEmployeeCode(emp.employee_id) : String(user.employee_id || '');
  if (statusEl) statusEl.textContent = toTitleCaseName(emp?.status || 'Active');
  if (nameEl) nameEl.textContent = fullName;
  if (genderEl) genderEl.textContent = genderStr || '-';
  if (addrEl) addrEl.textContent = emp?.address || '-';
  if (emailEl) emailEl.textContent = user.username || emp?.email || '-';
  if (phoneEl) phoneEl.textContent = emp?.phone || '-';
  if (deptEl) deptEl.textContent = toTitleCaseName(emp?.department || user.department || '-');
  if (posEl) posEl.textContent = toTitleCaseName(emp?.position || '-');
  if (dobEl) dobEl.textContent = fmtDate(emp?.date_of_birth || '');
  if (hiredEl) hiredEl.textContent = fmtDate(emp?.date_hired || '');


  const dbImg = emp && emp.profile_image ? emp.profile_image : '';
  const stored = loadProfileImg(user.employee_id); // fallback for older sessions
  const effectiveImg = dbImg || stored;
  if (effectiveImg) { img.src = effectiveImg; img.classList.remove('hidden'); imgPh.classList.add('hidden'); }
  else { img.src = ''; img.classList.add('hidden'); imgPh.classList.remove('hidden'); }

  let pendingDataUrl = '';
  if (fileInput) {
    fileInput.value = '';
    fileInput.onchange = async (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      try {
        const dataUrl = await fileToDataUrl(f);
        pendingDataUrl = dataUrl;
        img.src = dataUrl; img.classList.remove('hidden'); imgPh.classList.add('hidden');
      } catch {}
    };
  }

  if (saveBtn) {
    saveBtn.onclick = async () => {
      try {
        if (pendingDataUrl) {
          // Save to DB
          const fd = new FormData();
          fd.append('operation', 'updateProfileImage');
          fd.append('json', JSON.stringify({ employee_id: user.employee_id, profile_image: pendingDataUrl }));
          const res = await axios.post(`${baseApiUrl}/employees.php`, fd);
          const ok = res && res.data && (res.data.success === 1 || res.data === 1);
          if (ok){
            // Optional: keep small cache for instant UX
            saveProfileImg(user.employee_id, pendingDataUrl);
            window.syncHeaderAvatar(user);
            // Update welcome section avatar if on dashboard
            await updateEmployeeWelcomeSection(user);
            showToast('Profile image saved', 'success');
          } else {
            showToast('Failed to save image', 'error');
          }
        } else {
          showToast('Select an image to upload', 'warning');
        }
      } catch { showToast('Failed to save image', 'error'); }
    };
  }
  if (remBtn) {
    remBtn.onclick = async () => {
      try {
        const fd = new FormData();
        fd.append('operation', 'updateProfileImage');
        fd.append('json', JSON.stringify({ employee_id: user.employee_id, profile_image: '' }));
        const res = await axios.post(`${baseApiUrl}/employees.php`, fd);
        const ok = res && res.data && (res.data.success === 1 || res.data === 1);
        if (ok){
          saveProfileImg(user.employee_id, '');
          pendingDataUrl = '';
          img.src = ''; img.classList.add('hidden'); imgPh.classList.remove('hidden');
          window.syncHeaderAvatar(user);
          // Update welcome section avatar if on dashboard
          await updateEmployeeWelcomeSection(user);
          showToast('Profile image removed', 'success');
        } else {
          showToast('Failed to remove image', 'error');
        }
      } catch {
        showToast('Failed to remove image', 'error');
      }
    };
  }

  // Wire the Reset Password floating card link and modal
  ensureEmpResetPwdModal();
  const resetLink = document.getElementById('emp-prof-reset-link');
  const resetModal = document.getElementById('empResetPwdModal');
  const newPwdInput = document.getElementById('emp-resetpwd-new');
  const confirmPwdInput = document.getElementById('emp-resetpwd-confirm');
  const strengthEl = document.getElementById('emp-resetpwd-strength');
  const matchEl = document.getElementById('emp-resetpwd-match');
  const savePwdBtn = document.getElementById('emp-resetpwd-save');

  const openReset = () => {
    if (newPwdInput) newPwdInput.value = '';
    if (confirmPwdInput) confirmPwdInput.value = '';
    if (strengthEl) { strengthEl.textContent = ''; strengthEl.classList.add('hidden'); }
    if (matchEl) { matchEl.textContent = ''; matchEl.className = 'mt-1 text-xs'; }
    if (resetModal) resetModal.classList.remove('hidden');
  };
  if (resetLink) {
    resetLink.onclick = (e) => { e.preventDefault(); openReset(); };
  }

  const evaluateStrength = (pwd) => {
    let score = 0;
    if (pwd.length >= 8) score++;
    if (/[a-z]/.test(pwd)) score++;
    if (/[A-Z]/.test(pwd)) score++;
    if (/[0-9]/.test(pwd)) score++;
    if (/[^A-Za-z0-9]/.test(pwd)) score++;
    return Math.min(score, 4);
  };
  const strengthText = (s) => ['Very Weak','Weak','Fair','Strong'][Math.max(0,s-1)] || '';

  if (newPwdInput && strengthEl) {
    newPwdInput.addEventListener('input', () => {
      const v = newPwdInput.value || '';
      if (v.length === 0) { strengthEl.classList.add('hidden'); strengthEl.textContent = ''; return; }
      const s = evaluateStrength(v);
      strengthEl.classList.remove('hidden');
      strengthEl.textContent = `Strength: ${strengthText(s)}`;
      strengthEl.className = `mt-1 text-xs ${s >= 3 ? 'text-green-600' : s >= 2 ? 'text-yellow-600' : 'text-red-600'}`;
    });
  }
  const syncMatch = () => {
    if (!matchEl || !newPwdInput || !confirmPwdInput) return;
    const a = newPwdInput.value;
    const b = confirmPwdInput.value;
    if (!b) { matchEl.textContent = ''; matchEl.className = 'mt-1 text-xs'; return; }
    if (a === b) { matchEl.textContent = 'Passwords match'; matchEl.className = 'mt-1 text-xs text-green-600'; }
    else { matchEl.textContent = 'Passwords do not match'; matchEl.className = 'mt-1 text-xs text-red-600'; }
  };
  if (confirmPwdInput) confirmPwdInput.addEventListener('input', syncMatch);
  if (newPwdInput) newPwdInput.addEventListener('input', syncMatch);

  if (savePwdBtn) {
    savePwdBtn.onclick = async (e) => {
      e.preventDefault();
      const pwd = (newPwdInput?.value || '').trim();
      const cpwd = (confirmPwdInput?.value || '').trim();
      if (pwd.length < 6) { showToast('Password must be at least 6 characters', 'warning'); return; }
      if (pwd !== cpwd) { showToast('Passwords do not match', 'error'); return; }
      savePwdBtn.disabled = true;
      const origText = savePwdBtn.textContent;
      savePwdBtn.textContent = 'Updating...';
      try {
        const fd = new FormData();
        fd.append('operation', 'updateProfile');
        fd.append('json', JSON.stringify({ password: pwd }));
        const res = await axios.post(`${baseApiUrl}/auth.php`, fd, { withCredentials: true });
        if (res.data && res.data.success) {
          showToast('Password updated successfully', 'success');
          if (resetModal) resetModal.classList.add('hidden');
        } else {
          const msg = res.data?.message || 'Failed to update password';
          showToast(msg, 'error');
        }
      } catch (err) {
        console.error('Update password error:', err);
        showToast('An error occurred while updating password', 'error');
      } finally {
        savePwdBtn.disabled = false;
        savePwdBtn.textContent = origText || 'Update Password';
      }
    };
  }


  if (modal) modal.classList.remove('hidden');
}

function syncHeaderAvatar(user){
  try {
    const img = document.getElementById('emp-prof-avatar-header');
    const ph = document.getElementById('emp-prof-avatar-header-ph');
    if (!img || !ph) return;
    const stored = loadProfileImg(user.employee_id);
    if (stored) {
      img.src = stored;
      img.classList.remove('hidden');
      ph.classList.add('hidden');
    } else {
      img.src = '';
      img.classList.add('hidden');
      ph.classList.remove('hidden');
    }
  } catch {}
}

function escapeHtml(text){
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

