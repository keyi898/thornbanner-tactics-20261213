// audio.js — tiny WebAudio synth: no audio files, no network. Every sound is
// an oscillator envelope shaped for its moment (step, bow, hit, heal...).
let ctx = null;
let enabled = true;

function ensureContext() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) ctx = new AC();
  }
  if (ctx && ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freqFrom, freqTo, seconds, type, volume, delay = 0) {
  if (!enabled) return;
  const ac = ensureContext();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freqFrom, t0);
  osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqTo), t0 + seconds);
  gain.gain.setValueAtTime(volume, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
  osc.connect(gain).connect(ac.destination);
  osc.start(t0); osc.stop(t0 + seconds + 0.02);
}

function noiseBurst(seconds, volume, delay = 0) {
  if (!enabled) return;
  const ac = ensureContext();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const buffer = ac.createBuffer(1, Math.ceil(ac.sampleRate * seconds), ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = ac.createBufferSource(); src.buffer = buffer;
  const gain = ac.createGain(); gain.gain.value = volume;
  const filter = ac.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 900;
  src.connect(filter).connect(gain).connect(ac.destination);
  src.start(t0);
}

export const sfx = {
  select() { tone(660, 880, 0.07, 'sine', 0.06); },
  step() { noiseBurst(0.05, 0.05); },
  bow() { tone(1200, 300, 0.16, 'sawtooth', 0.05); noiseBurst(0.1, 0.04); },
  hit() { noiseBurst(0.14, 0.16); tone(180, 70, 0.16, 'square', 0.10); },
  crit() { noiseBurst(0.2, 0.2); tone(900, 1400, 0.18, 'square', 0.09); tone(180, 60, 0.22, 'square', 0.12, 0.02); },
  miss() { tone(500, 900, 0.12, 'sine', 0.05); },
  heal() { tone(523, 784, 0.22, 'sine', 0.08); tone(784, 1046, 0.26, 'sine', 0.07, 0.12); },
  nova() { noiseBurst(0.4, 0.22); tone(120, 40, 0.4, 'sawtooth', 0.14); },
  stun() { tone(300, 90, 0.25, 'square', 0.11); },
  death() { tone(320, 55, 0.45, 'triangle', 0.14); },
  phase() { tone(392, 392, 0.12, 'triangle', 0.09); tone(587, 587, 0.18, 'triangle', 0.09, 0.12); },
  victory() { [523, 659, 784, 1046].forEach((f, i) => tone(f, f, 0.3, 'triangle', 0.11, i * 0.15)); },
  defeat() { [392, 330, 262, 196].forEach((f, i) => tone(f, f * 0.97, 0.36, 'triangle', 0.11, i * 0.18)); },
};
export function setSoundEnabled(on) { enabled = on; }
export function soundEnabled() { return enabled; }
