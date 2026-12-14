import { confirmLogout } from '../shared/auth-dialog.js';
import { showToast } from '../shared/toast.js';
import { baseApiUrl } from '../shared/api.js';

export function wireProfileMenu(){
  const asideLogout = document.getElementById('btn-logout');
  if (asideLogout){
    asideLogout.addEventListener('click', async () => {
      try { await axios.get(`${baseApiUrl}/auth.php`, { params: { operation: 'logout' }, withCredentials: true }); } catch {}
      location.href = '/intro/master/login.html';
    });
  }
  const trigger = document.getElementById('profile-trigger');
  const menu = document.getElementById('profile-menu');
  const headerLogout = document.getElementById('header-logout');
  const headerProfile = document.getElementById('header-profile');
  if (trigger && menu){
    trigger.addEventListener('click', (e) => {
      e.preventDefault();
      menu.classList.toggle('hidden');
    });
    document.addEventListener('click', (e) => {
      if (!menu.classList.contains('hidden')){
        const within = trigger.contains(e.target) || menu.contains(e.target);
        if (!within) menu.classList.add('hidden');
      }
    });
  }
  if (headerLogout){
    headerLogout.addEventListener('click', async () => {
      const result = await confirmLogout();
      
      if (result.isConfirmed) {
        try { await axios.get(`${baseApiUrl}/auth.php`, { params: { operation: 'logout' }, withCredentials: true }); } catch {}
        location.href = '/intro/master/login.html';
      }
    });
  }
  if (headerProfile){
    headerProfile.addEventListener('click', async () => {
      menu && menu.classList.add('hidden');
      await openProfile();
    });
  }
}

export function fillProfile(user){
  const nameEl = document.getElementById('profile-name');
  const roleEl = document.getElementById('profile-role');
  const avatarEl = document.getElementById('profile-avatar');
  const displayName = (() => {
    const first = (user.first_name || '').trim();
    const last = (user.last_name || '').trim();
    if (first || last) return `${first}${first && last ? ' ' : ''}${last}`.trim();
    const u = (user.username || '').trim();
    if (u.includes('@')) return u.split('@')[0];
    return u || 'HR';
  })();
  if (nameEl) nameEl.textContent = displayName;
  if (roleEl) roleEl.textContent = user.role || 'hr';
  if (avatarEl) avatarEl.textContent = (displayName || 'H').substring(0,1).toUpperCase();
}

export function buildFormData(map) {
  const fd = new FormData();
  Object.entries(map).forEach(([k, v]) => fd.append(k, v));
  return fd;
}

// removed unload-based auto logout to avoid logging out on refresh

export function mountProfileModal(){
  if (document.getElementById('hrProfileModal')) return;
  const modal = document.createElement('div');
  modal.id = 'hrProfileModal';
  modal.className = 'portal-modal fixed inset-0 z-50 hidden';
  modal.innerHTML = `
    <div class="absolute inset-0 bg-black/50" data-close="true"></div>
    <div class="relative mx-auto mt-24 w-full max-w-md">
      <div class="bg-white rounded-lg shadow">
        <div class="flex items-center justify-between border-b px-4 py-3"><h5 class="font-semibold">My Profile</h5><button class="text-gray-500 text-xl" data-close="true">×</button></div>
        <div class="p-4 grid gap-3">
          <div>
            <label class="block text-sm text-gray-600 mb-1">First name</label>
            <input id="hrp-first" class="w-full border rounded px-3 py-2" />
          </div>
          <div>
            <label class="block text-sm text-gray-600 mb-1">Last name</label>
            <input id="hrp-last" class="w-full border rounded px-3 py-2" />
          </div>
          <div>
            <label class="block text-sm text-gray-600 mb-1">Email/Username</label>
            <input id="hrp-email" type="email" class="w-full border rounded px-3 py-2" />
          </div>
          <div>
            <label class="block text-sm text-gray-600 mb-1">Phone</label>
            <input id="hrp-phone" class="w-full border rounded px-3 py-2" />
          </div>
          <div>
            <label class="block text-sm text-gray-600 mb-1">New Password (optional)</label>
            <input id="hrp-password" type="password" class="w-full border rounded px-3 py-2" placeholder="Leave blank to keep current password" />
          </div>
        </div>
        <div class="flex justify-end gap-2 border-t px-4 py-3">
          <button class="px-3 py-2 text-sm rounded border" data-close="true">Cancel</button>
          <button id="hrp-save" class="px-3 py-2 text-sm rounded bg-primary-600 text-white hover:bg-primary-700">Save</button>
        </div>
      </div>
    </div>`;
  document.body.appendChild(modal);
  modal.querySelectorAll('[data-close="true"]').forEach(el => el.addEventListener('click', () => modal.classList.add('hidden')));
  const saveBtn = modal.querySelector('#hrp-save');
  if (saveBtn){
    saveBtn.addEventListener('click', async () => {
      await saveProfile();
    });
  }
}

async function openProfile(){
  const modal = document.getElementById('hrProfileModal');
  if (!modal) return;
  try {
    // Get current session user
    const meRes = await axios.get(`${baseApiUrl}/auth.php`, { params: { operation: 'me' }, withCredentials: true });
    const me = meRes.data && meRes.data.user ? meRes.data.user : null;
    if (!me) { showToast('Not authenticated', 'error'); return; }
    let details = { first_name: '', last_name: '', email: me.username || '', phone: '' };
    if (me.employee_id){
      const res = await axios.get(`${baseApiUrl}/employees.php`, { params: { operation: 'getEmployee', employee_id: me.employee_id } });
      details = res.data || details;
    }
    modal.dataset.me = JSON.stringify(me || {});
    modal.dataset.orig = JSON.stringify(details || {});
    const g = (id) => document.getElementById(id);
    if (g('hrp-first')) g('hrp-first').value = details.first_name || '';
    if (g('hrp-last')) g('hrp-last').value = details.last_name || '';
    if (g('hrp-email')) g('hrp-email').value = details.email || me.username || '';
    if (g('hrp-phone')) g('hrp-phone').value = details.phone || '';
    if (g('hrp-password')) g('hrp-password').value = '';
    modal.classList.remove('hidden');
  } catch {
    showToast('Unable to load profile', 'error');
  }
}

async function saveProfile(){
  const modal = document.getElementById('hrProfileModal');
  if (!modal) return;
  const me = (() => { try { return JSON.parse(modal.dataset.me || '{}'); } catch { return {}; } })();
  const orig = (() => { try { return JSON.parse(modal.dataset.orig || '{}'); } catch { return {}; } })();
  const first = (document.getElementById('hrp-first').value || '').trim();
  const last = (document.getElementById('hrp-last').value || '').trim();
  const email = (document.getElementById('hrp-email').value || '').trim();
  const phone = (document.getElementById('hrp-phone').value || '').trim();
  const newPwd = (document.getElementById('hrp-password').value || '').trim();
  if (!email) { showToast('Email is required', 'warning'); return; }
  try {
    if (me.employee_id){
      const payload = {
        employee_id: me.employee_id,
        first_name: first || orig.first_name || '',
        last_name: last || orig.last_name || '',
        email: email,
        phone: phone || orig.phone || '',
        department: orig.department || '',
        position: 'hr',
        basic_salary: orig.basic_salary != null ? orig.basic_salary : 0,
        date_hired: orig.date_hired || '',
        status: orig.status || 'active'
      };
      if (newPwd) payload.hr_password = newPwd;
      await axios.post(`${baseApiUrl}/employees.php`, buildFormData({ operation: 'updateEmployee', json: JSON.stringify(payload) }));
    } else {
      // Fallback: update username/password only
      const payload = { username: email, password: newPwd || undefined };
      await axios.post(`${baseApiUrl}/auth.php`, buildFormData({ operation: 'updateProfile', json: JSON.stringify(payload) }));
    }
    modal.classList.add('hidden');
    showToast('Profile updated', 'success');
    // Refresh header name/avatar
    document.getElementById('profile-name').textContent = email;
    document.getElementById('profile-avatar').textContent = (email || 'H').substring(0,1).toUpperCase();
  } catch {
    showToast('Failed to update profile', 'error');
  }
}
