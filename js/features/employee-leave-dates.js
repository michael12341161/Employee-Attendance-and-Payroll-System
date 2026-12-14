import { leaveDateMin } from '../shared/leave-types.js';

const dayMs = 86400000;
const wiredForms = new WeakMap();
export const leaveAllocations = { remainingVacation: 5, remainingSick: 5, remainingBirthday: 1 };

function balanceKey(type) {
  switch (String(type ?? '').trim().toLowerCase()) {
    case 'vacation':
    case 'vacation leave': return 'remainingVacation';
    case 'sick':
    case 'sick leave': return 'remainingSick';
    case 'birthday':
    case 'birthday leave': return 'remainingBirthday';
    default: return null;
  }
}

export function wireLeaveDateLimits(modal, getBalances) {
  if (wiredForms.has(modal)) return wiredForms.get(modal);
  const type = modal.querySelector('#lv-type');
  const start = modal.querySelector('#lv-start');
  const end = modal.querySelector('#lv-end');
  const hint = modal.querySelector('#lv-date-limit');

  function refresh(reportError = false) {
    start.min = leaveDateMin();
    const key = balanceKey(type.value);
    const days = key ? getBalances()?.[key] ?? 0 : null;
    start.disabled = !type.value || days === 0;
    const hasStart = !start.disabled && start.value && start.checkValidity();
    end.disabled = !hasStart;
    end.min = hasStart ? start.value : start.min;
    end.max = hasStart && days !== null
      ? new Date(Date.parse(start.value) + (days - 1) * dayMs).toISOString().slice(0, 10)
      : '';
    if (hint) {
      hint.textContent = !type.value ? 'Select a leave type to choose dates.'
        : days === 0 ? 'No days remaining for this leave type.'
        : days === null ? 'Choose your start and end dates.'
        : days === 1 ? '1 day remaining for this leave type.'
        : `${days} days remaining for this leave type.`;
    }
    return Boolean(hasStart && end.value && (reportError ? end.reportValidity() : end.checkValidity()));
  }

  function updatePicker() {
    refresh();
    if (end.disabled || !end.validity.valid) end.value = '';
  }

  type.addEventListener('change', updatePicker);
  start.addEventListener('change', updatePicker);
  wiredForms.set(modal, refresh);
  return refresh;
}
