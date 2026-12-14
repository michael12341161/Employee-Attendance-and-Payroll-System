import { showToast } from '../shared/toast.js';

const link = document.getElementById('forgot-password-link');
const dialog = document.getElementById('password-reset-dialog');
const content = document.getElementById('password-reset-content');
const closeButton = document.getElementById('close-password-reset');

let activeRequest;

async function openReset(event) {
  if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  if (dialog.open) return;
  const pending = document.createElement('p');
  pending.className = 'p-6 pr-14 text-sm text-gray-700';
  pending.setAttribute('role', 'status');
  pending.textContent = 'Loading password reset...';
  content.replaceChildren(pending);
  const controller = new AbortController();
  activeRequest = controller;
  dialog.showModal();

  try {
    const [html, { mountPasswordReset }] = await Promise.all([
      fetch(link.href, { signal: controller.signal }).then(response => {
        if (!response.ok) throw new Error('Password reset form unavailable');
        return response.text();
      }),
      import('./forgot-password.js')
    ]);
    if (controller.signal.aborted) return;
    const page = new DOMParser().parseFromString(html, 'text/html');
    const card = page.getElementById('forgot-card');
    if (!card) throw new Error('Password reset form missing');
    card.querySelector('#back-to-login').parentElement.remove();
    content.replaceChildren(card);
    mountPasswordReset(card, () => {
      dialog.close();
      showToast('Password reset successfully. Sign in with your new password.', 'success');
    });
    card.querySelector('#forgot-username').focus();
  } catch {
    if (!controller.signal.aborted) pending.textContent = 'Could not load password reset. Close this dialog and try again.';
  }
}

if (typeof dialog.showModal === 'function') {
  link.addEventListener('click', openReset);
  closeButton.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    activeRequest?.abort();
    content.replaceChildren();
    link.focus();
  });
}
