import { baseApiUrl } from '../shared/api.js';
import { openNotificationDrawer } from '../features/notification-drawer.js';
import { formatTime } from '../shared/dates.js';

document.addEventListener('click', event => {
  const bell = event.target.closest('#notif-toggle');
  if (!bell) return;

  event.preventDefault();
  event.stopImmediatePropagation();
  document.getElementById('notif-dropdown')?.classList.add('hidden');
  void openNotificationDrawer({
    formatDate: value => value ? formatTime(value) : '',
    refresh: () => document.dispatchEvent(new Event('notifications:updated')),
    canRead: bell.hasAttribute('data-notif-read')
  }).catch(error => console.error('Could not open notifications', error));
}, true);

const badge = document.querySelector('[data-live-unread-count]');
if (badge) {
  let requestNumber = 0;
  const refreshUnreadCount = async () => {
    const request = ++requestNumber;
    try {
      const response = await fetch(`${baseApiUrl}/notifications.php?operation=getNotifications`, { cache: 'no-store' });
      if (!response.ok) return;
      const data = await response.json();
      if (request !== requestNumber) return;
      const list = data.notifications;
      if (!Array.isArray(list) && data.success !== 0) return;
      const unread = Array.isArray(list) ? list.filter(item => !item.read_at).length : 0;
      badge.textContent = unread ? String(unread) : '';
      badge.classList.toggle('hidden', unread === 0);
      document.getElementById('notif-toggle')?.setAttribute('aria-label', unread ? `Notifications, ${unread} unread` : 'Notifications');
    } catch {
      // A temporary connection error leaves the last confirmed count visible.
    }
  };

  void refreshUnreadCount();
  setInterval(refreshUnreadCount, 30000);
  window.addEventListener('focus', refreshUnreadCount);
  document.addEventListener('notifications:updated', refreshUnreadCount);
}
