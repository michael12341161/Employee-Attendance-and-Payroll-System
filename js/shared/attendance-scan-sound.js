let audio;
let chime;

export async function enableAttendanceScanSound() {
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return false;
    audio ??= new AudioContext();
    if (audio.state !== 'running') await audio.resume();
    return audio.state === 'running';
  } catch {
    return false;
  }
}

export async function playAttendanceScanChime() {
  try {
    chime ??= new Audio(new URL('../../audio/attendance-chime.wav', import.meta.url).href);
    chime.currentTime = 0;
    await chime.play();
    return true;
  } catch {
    if (audio?.state !== 'running') return false;
  }

  [523.25, 659.25, 783.99].forEach((frequency, index) => {
    const start = audio.currentTime + index * 0.08;
    const note = audio.createOscillator();
    const gain = audio.createGain();
    note.frequency.value = frequency;
    gain.gain.setValueAtTime(0.001, start);
    gain.gain.exponentialRampToValueAtTime(0.22, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.14);
    note.connect(gain);
    gain.connect(audio.destination);
    note.start(start);
    note.stop(start + 0.15);
  });
  return true;
}
