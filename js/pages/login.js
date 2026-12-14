import { showAuthDialog } from '../shared/auth-dialog.js';
import { syncCompanyLogo } from '../shared/company-logo.js';
import { showToast } from '../shared/toast.js';
import { baseApiUrl } from '../shared/api.js';

/**
 * GLOBAL API BASE URL CONFIGURATION
 * Sets up the base URL for authentication API calls
 */

/**
 * MAIN LOGIN PAGE INITIALIZATION
 * Handles session timeout alerts, authentication check, and UI setup
 */
document.addEventListener('DOMContentLoaded', async () => {
  try {
    const params = new URLSearchParams(location.search);
    if (params.get('timeout') === '1') {
      const mins = parseInt(params.get('mins') || '0', 10);
      const msg = mins > 0 ? `Session expired after ${mins} minute${mins===1?'':'s'}. Please log in again.` : 'Session expired. Please log in again.';
      await showAuthDialog({
        title: 'Session expired',
        text: msg,
        confirmButtonText: 'OK'
      });
      // Clean the URL to avoid showing the alert again on refresh
      try { window.history.replaceState({}, document.title, location.pathname); } catch {}
    }
  } catch {}
  // If already authenticated, go to app
  try {
    const res = await axios.get(`${baseApiUrl}/auth.php`, { params: { operation: 'me' }, withCredentials: true });
    if (res.data && res.data.authenticated) {
      location.href = '/intro/master/admin/admin.html#dashboard';
      return;
    }
  } catch {}

  const form = document.getElementById('login-form');
  const error = document.getElementById('login-error');
  const toggle = document.getElementById('toggle-password');
  const pwdInput = document.getElementById('login-password');
  const captchaDisplay = document.getElementById('captcha-display');
  const captchaInput = document.getElementById('captcha-input');
  const captchaError = document.getElementById('captcha-error');
  const captchaTimer = document.getElementById('captcha-timer');
  const submitButton = form.querySelector('button[type="submit"]');
  const submitLabel = submitButton.textContent;
  let refreshTimer;
  let countdown;
  let captchaReady = false;

  toggle.addEventListener('click', () => {
    const showPassword = pwdInput.type === 'password';
    pwdInput.type = showPassword ? 'text' : 'password';
    toggle.textContent = showPassword ? 'Hide' : 'Show';
    toggle.setAttribute('aria-label', showPassword ? 'Hide password' : 'Show password');
  });

  captchaInput.addEventListener('input', () => {
    captchaInput.removeAttribute('aria-invalid');
    captchaError.hidden = true;
  });

  async function loadCaptcha() {
    captchaReady = false;
    clearTimeout(refreshTimer);
    clearInterval(countdown);
    try {
      const res = await axios.get(`${baseApiUrl}/auth.php`, {
        params: { operation: 'getCaptcha', len: 6 },
        withCredentials: true
      });
      const code = String(res.data?.captcha ?? '');
      if (!res.data?.success || !/^[0-9]{6}$/.test(code)) {
        throw new Error('Verification code unavailable');
      }

      captchaDisplay.textContent = code;
      captchaReady = true;
      const ttl = Math.max(5, Number(res.data.expires_in) || 120);
      const expiresAt = Date.now() + ttl * 1000;
      const renderCountdown = () => {
        const remaining = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
        const mins = Math.floor(remaining / 60);
        const secs = String(remaining % 60).padStart(2, '0');
        captchaTimer.textContent = `Expires in ${mins}:${secs}`;
      };
      renderCountdown();
      countdown = setInterval(renderCountdown, 1000);
      refreshTimer = setTimeout(loadCaptcha, (ttl - 5) * 1000 || 1000);
    } catch {
      captchaDisplay.textContent = 'Code unavailable';
      captchaTimer.textContent = 'Retrying shortly';
      refreshTimer = setTimeout(loadCaptcha, 5000);
    }
  }

  // Load System Configuration: populate company address and name on login page
  async function loadBranding() {
    const cfgRes = await axios.get(`${baseApiUrl}/system.php`, { params: { operation: 'getSystemSettings' } });
    const cfg = cfgRes.data || {};

    // Company address
    const addr = (cfg.company_address || '').toString().trim();
    const addrEl = document.getElementById('company-address');
    if (addr && addrEl) {
      addrEl.textContent = addr;
      addrEl.style.display = '';
    }

    // Company name (fallback to existing H1 if no explicit id)
    const name = (cfg.company_name || '').toString().trim();
    const nameEl = document.getElementById('company-name') || document.querySelector('h1');
    if (name && nameEl) {
      nameEl.textContent = name;
    }
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (submitButton.disabled) return;
    error.hidden = true;
    if (!captchaReady) {
      error.textContent = 'Wait for the verification code and try again.';
      error.hidden = false;
      return;
    }

    const username = document.getElementById('login-username').value.trim();
    const password = document.getElementById('login-password').value;
    const rememberMe = document.getElementById('remember-me').checked;
    const captcha = (captchaInput && captchaInput.value ? captchaInput.value.trim() : '');

    if (!username || !password) {
      showToast('Missing information: Please enter both username and password.', 'warning');
      return;
    }

    const fd = new FormData();
    fd.append('operation', 'login');
    fd.append('json', JSON.stringify({ username, password, rememberMe, captcha }));

    clearTimeout(refreshTimer);
    submitButton.disabled = true;
    let signedIn = false;
    submitButton.textContent = 'Signing in...';
    try {
      const res = await axios.post(`${baseApiUrl}/auth.php`, fd, { withCredentials: true });
      if (res.data && res.data.success) {
        signedIn = true;
        clearInterval(countdown);
        captchaInput.value = '';
        const role = res.data.user && res.data.user.role ? res.data.user.role : 'admin';

        // Store remember me preference
        if (rememberMe) {
          localStorage.setItem('rememberMe', 'true');
          localStorage.setItem('rememberedUsername', username);
        } else {
          localStorage.removeItem('rememberMe');
          localStorage.removeItem('rememberedUsername');
        }

        try { sessionStorage.setItem('introJustLoggedIn', '1'); } catch {}

        await showAuthDialog({
          title: 'Welcome',
          width: 'min(16rem, 100%)',
          padding: '.75rem',
          text: `Signed in as ${username}`,
          timer: 1000,
          showConfirmButton: false,
        });

        if (role === 'hr') {
          location.href = '/intro/master/hr/hr.html#dashboard';
        } else if (role === 'manager') {
          location.href = '/intro/master/manager.html#dashboard';
        } else if (role === 'employee') {
          location.href = '/intro/master/employee.html#dashboard';
        } else {
          location.href = '/intro/master/admin/admin.html#dashboard';
        }
      } else {
        // Show detailed lockout/attempt notifications
        const d = res.data || {};
        if (d.blocked) {
          showAuthDialog({
            title: 'Account locked',
            text: 'Please contact the administrator.',
            confirmButtonText: 'OK'
          });
        } else if (d.lockout) {
          const secs = Math.max(0, Number(d.remaining_seconds || 0));
          const mins = Math.floor(secs / 60);
          const secRem = secs % 60;
          const minLabel = mins === 1 ? 'minute' : 'minutes';
          const secLabel = secRem === 1 ? 'second' : 'seconds';
          const msg = `Oops! Too many failed attempts. You can try again in ${mins} ${minLabel} and ${secRem} ${secLabel}.`;
          showAuthDialog({
            title: 'Sign-in temporarily locked',
            text: msg,
            confirmButtonText: 'OK'
          });
        } else {
          const d = res.data || {};
          if (String(d.message || '').toLowerCase().includes('inactive')) {
            showToast('This account is inactive. Please contact the administrator.', 'warning');
          } else if (d.captcha_required || d.captcha_invalid || d.captcha_expired) {
            captchaInput.value = '';
            captchaInput.setAttribute('aria-invalid', 'true');
            captchaError.textContent = d.captcha_expired
              ? 'This code expired. Enter the new code.'
              : 'Enter the new verification code and try again.';
            captchaError.hidden = false;
            captchaInput.focus();
          } else {
            showToast('Login failed: Invalid username or password.', 'error');
          }
        }
      }
    } catch {
      error.textContent = 'Network error. Please try again.';
      error.hidden = false;
    } finally {
      if (!signedIn) {
        captchaInput.value = '';
        await loadCaptcha();
        submitButton.disabled = false;
        submitButton.textContent = submitLabel;
      }
    }
  });

  void loadBranding().catch(() => {});
  await loadCaptcha();
  submitButton.disabled = false;

  // Check for remembered username
  const rememberedUsername = localStorage.getItem('rememberedUsername');
  if (rememberedUsername) {
    document.getElementById('login-username').value = rememberedUsername;
    document.getElementById('remember-me').checked = true;
  }
});



void syncCompanyLogo();
