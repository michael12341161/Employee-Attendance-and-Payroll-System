const cooldownMs = 60_000;
const lastSuccessfulScan = new Map();
const pendingScans = new Set();

export async function runAttendanceScan(employeeId, record, isSuccessful) {
  const key = `intro:attendance-scan:${employeeId}`;
  let lastScan = lastSuccessfulScan.get(key) || -Infinity;
  try {
    const stored = localStorage.getItem(key);
    if (stored !== null) lastScan = Math.max(lastScan, Number(stored));
  } catch {}

  if (pendingScans.has(key)) return { blocked: 'Your previous scan is still being processed.' };
  if (Date.now() - lastScan < cooldownMs) {
    return { blocked: 'Please wait 1 minute after your last scan before scanning again.' };
  }

  pendingScans.add(key);
  try {
    const result = await record();
    if (isSuccessful(result)) {
      const recordedAt = Date.now();
      lastSuccessfulScan.set(key, recordedAt);
      try { localStorage.setItem(key, String(recordedAt)); } catch {}
    }
    return { result };
  } finally {
    pendingScans.delete(key);
  }
}

export function createScanRepeatGuard() {
  let lastCode;
  let lastMessage;
  let lastSeen = -Infinity;

  return (code, message, canProcess = true) => {
    const now = Date.now();
    const repeated = code === lastCode && message === lastMessage && now - lastSeen < 1000;
    if (!repeated && !canProcess) return false;
    lastCode = code;
    lastMessage = message;
    lastSeen = now;
    return !repeated;
  };
}
