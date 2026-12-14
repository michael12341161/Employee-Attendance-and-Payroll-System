const styles = {
  success: { label: 'Success', symbol: '\u2713' },
  error: { label: 'Error', symbol: '\u00d7' },
  warning: { label: 'Warning', symbol: '!' },
  info: { label: 'Information', symbol: 'i' }
};
const stacks = new WeakMap();

function getStack(owner) {
  if (stacks.has(owner)) return stacks.get(owner);
  const stack = document.createElement('div');
  stack.className = 'hot-toast-stack';
  stack.setAttribute('aria-label', 'Status notifications');
  const announcer = document.createElement('div');
  announcer.className = 'hot-toast-announcer';
  announcer.setAttribute('aria-live', 'polite');
  announcer.setAttribute('aria-atomic', 'true');
  stack.append(announcer);
  owner.append(stack);
  const state = { stack, announcer, dismissals: new Map() };
  stacks.set(owner, state);
  return state;
}

export function showToast(message = 'Done', type = 'info', duration) {
  const text = String(message ?? '').trim();
  if (!text) return;
  const requestedType = String(type).toLowerCase();
  const variant = Object.hasOwn(styles, requestedType) ? requestedType : 'info';
  const { label, symbol } = styles[variant];
  const timeout = Number.isFinite(duration) ? duration : variant === 'error' ? 6500 : 4000;
  const openDialogs = document.querySelectorAll('dialog[open]');
  const owner = openDialogs[openDialogs.length - 1] || document.body;
  const { stack, announcer, dismissals } = getStack(owner);

  if (dismissals.size >= 4) dismissals.values().next().value();
  const toast = document.createElement('div');
  toast.className = 'hot-toast';
  toast.dataset.variant = variant;
  const icon = document.createElement('span');
  icon.className = 'hot-toast-icon';
  icon.setAttribute('aria-hidden', 'true');
  icon.textContent = symbol;
  const content = document.createElement('div');
  const title = document.createElement('strong');
  title.className = 'hot-toast-label';
  title.textContent = label;
  const description = document.createElement('div');
  description.textContent = text;
  content.append(title, description);

  const close = document.createElement('button');
  close.className = 'hot-toast-close';
  close.type = 'button';
  close.setAttribute('aria-label', 'Dismiss notification');
  close.textContent = '\u00d7';
  toast.append(icon, content, close);
  stack.append(toast);

  announcer.textContent = '';
  requestAnimationFrame(() => {
    if (toast.isConnected) announcer.textContent = `${label}: ${text}`;
  });

  let timer;
  function dismiss() {
    clearTimeout(timer);
    dismissals.delete(toast);
    toast.remove();
  }
  function pause() {
    clearTimeout(timer);
  }
  function resume() {
    clearTimeout(timer);
    if (timeout > 0) timer = setTimeout(dismiss, timeout);
  }
  dismissals.set(toast, dismiss);
  close.addEventListener('click', dismiss);
  toast.addEventListener('pointerenter', pause);
  toast.addEventListener('pointerleave', () => {
    if (!toast.contains(document.activeElement)) resume();
  });
  toast.addEventListener('focusin', pause);
  toast.addEventListener('focusout', event => {
    if (!toast.contains(event.relatedTarget) && !toast.matches(':hover')) resume();
  });
  resume();

  return dismiss;
}

window.showToast = showToast;
