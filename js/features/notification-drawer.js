import { showToast } from '../shared/toast.js';
import { baseApiUrl } from '../shared/api.js';

const endpoint = `${baseApiUrl}/notifications.php`;

async function updateNotification(operation, id) {
  const body = new FormData();
  body.append('operation', operation);
  body.append('json', JSON.stringify({ notification_id: id }));
  const { data } = await axios.post(endpoint, body, { withCredentials: true });
  if (!data?.success) throw new Error('Notification update failed');
}

export async function openNotificationDrawer({ formatDate, refresh, canRead }) {
  if (document.getElementById('notification-drawer')) return;

  const drawer = document.createElement('dialog');
  drawer.id = 'notification-drawer';
  drawer.className = 'notification-drawer bg-white text-slate-900';
  drawer.setAttribute('aria-labelledby', 'notification-drawer-title');
  drawer.innerHTML = `
    <div class="notification-drawer-layout">
      <header class="flex items-center justify-between gap-4 border-b border-slate-200 px-5 py-4">
        <h2 id="notification-drawer-title" class="text-lg font-semibold">Notifications</h2>
        <button type="button" data-close class="min-h-10 min-w-10 rounded-lg text-xl hover:bg-slate-100" aria-label="Close notifications" autofocus>&times;</button>
      </header>
      <div class="px-5 pt-3">
        <button type="button" data-read-all class="min-h-10 rounded-lg px-2 text-sm font-semibold text-primary-700 hover:bg-slate-100" hidden>Mark all read</button>
        <p data-status role="status" class="text-sm text-slate-600">Loading notifications...</p>
      </div>
      <ul data-list class="notification-drawer-list space-y-2 px-5 py-3"></ul>
    </div>`;
  const closeButton = drawer.querySelector('[data-close]');
  const readAll = drawer.querySelector('[data-read-all]');
  const status = drawer.querySelector('[data-status]');
  const list = drawer.querySelector('[data-list]');
  const trigger = document.getElementById('notif-toggle');
  const controller = new AbortController();

  closeButton.addEventListener('click', () => drawer.close());
  drawer.addEventListener('click', event => {
    if (event.target === drawer) drawer.close();
  });
  drawer.addEventListener('close', () => {
    controller.abort();
    drawer.remove();
    trigger?.focus();
  }, { once: true });
  document.body.append(drawer);
  drawer.showModal();

  let items;
  try {
    const { data } = await axios.get(endpoint, {
      params: { operation: 'getNotifications' },
      signal: controller.signal,
      withCredentials: true
    });
    items = data?.notifications ?? data;
    if (!Array.isArray(items)) throw new Error('Invalid notification response');
  } catch {
    if (drawer.open) status.textContent = 'Could not load notifications. Close and reopen to try again.';
    return;
  }
  if (!drawer.open) return;

  const rows = items.map(item => {
    const id = item.id ?? item.notification_id ?? item.notificationID;
    const row = document.createElement('li');
    row.className = 'rounded-lg border border-slate-200 p-3';
    row.innerHTML = '<div class="flex flex-wrap items-center justify-between gap-2"><p data-date class="text-xs text-slate-600"></p><span data-new class="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-semibold text-blue-900">Unread</span></div><p data-message class="mt-2 break-words text-sm"></p>';
    row.querySelector('[data-message]').textContent = item.message || item.text || item.title || 'Notification';
    row.querySelector('[data-date]').textContent = formatDate(item.created_at || item.createdAt || item.created || '');
    const actions = document.createElement('div');
    actions.className = 'mt-2 flex flex-wrap gap-2';
    const record = { row, id, unread: !item.read_at && !item.readAt && !item.read };
    row.classList.toggle('bg-blue-50', record.unread);
    row.querySelector('[data-new]').hidden = !record.unread;
    if (id != null && canRead && record.unread) {
      record.markButton = makeAction('Mark read', async () => {
        await updateNotification('markAsRead', id);
        markRowRead(record);
      }, 'Notification marked as read.');
      actions.append(record.markButton);
    }
    if (actions.childElementCount) row.append(actions);
    list.append(row);
    return record;
  });

  function makeAction(label, action, confirmation) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'min-h-8 rounded px-2 text-xs font-medium text-primary-700 hover:bg-slate-100';
    button.textContent = label;
    button.addEventListener('click', () => runAction(action, confirmation));
    return button;
  }

  function markRowRead(record) {
    record.unread = false;
    record.row.classList.remove('bg-blue-50');
    record.row.querySelector('[data-new]').hidden = true;
    record.markButton?.remove();
  }

  function unreadRows() {
    return rows.filter(record => record.unread && record.id != null && record.row.isConnected);
  }

  function updateControls() {
    readAll.hidden = unreadRows().length === 0;
    const openRows = rows.filter(record => record.row.isConnected);
    const unreadCount = openRows.filter(record => record.unread).length;
    status.textContent = openRows.length ? `${unreadCount} unread, ${openRows.length} total` : 'No notifications.';
  }

  let updating = false;
  async function runAction(action, confirmation) {
    if (updating) return;
    updating = true;
    try {
      await action();
      if (drawer.open) {
        updateControls();
        showToast(confirmation, 'success');
        if (!drawer.contains(document.activeElement) || (readAll.hidden && document.activeElement === readAll)) {
          closeButton.focus();
        }
      }
      await refresh();
    } catch {
      if (drawer.open) status.textContent = 'Could not update notifications. Please try again.';
    } finally {
      updating = false;
    }
  }

  readAll.addEventListener('click', () => runAction(async () => {
    const results = await Promise.allSettled(unreadRows().map(async record => {
      await updateNotification('markAsRead', record.id);
      markRowRead(record);
    }));
    if (results.some(result => result.status === 'rejected')) {
      updateControls();
      await refresh();
      throw new Error('Some notifications could not be marked read');
    }
  }, 'All notifications marked as read.'));
  updateControls();
}
