// Everything is synthesised: footsteps, pickups, a small tune, and the school chime.
let ac = null, out = null, timer = 0, beat = 0, next = 0, tempo = 118;
export const sound = { on: true };

function tone(f, at, len, vol = 0.1, type = 'sine') {
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.value = f;
  g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(vol, at + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  o.connect(g).connect(out); o.start(at); o.stop(at + len + 0.05);
}
function noise(len, vol, freq) {
  const b = ac.createBuffer(1, ac.sampleRate * len, ac.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = b; f.type = 'bandpass'; f.frequency.value = freq; g.gain.value = vol;
  s.connect(f).connect(g).connect(out); s.start();
}
export function wake() {
  if (!ac) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return; ac = new C(); out = ac.createGain(); out.gain.value = sound.on ? 0.8 : 0; out.connect(ac.destination); }
  if (ac.state === 'suspended') ac.resume().catch(() => {});
}
export function setSound(on) { sound.on = on; if (out) out.gain.value = on ? 0.8 : 0; }

const hz = (n) => 440 * 2 ** ((n - 69) / 12);
export const sfx = {
  step: () => noise(0.05, 0.13, 320), jump: () => [0, 1].forEach((i) => tone(300 + i * 160, ac.currentTime + i * 0.05, 0.12, 0.07, 'triangle')),
  slide: () => noise(0.35, 0.2, 900), hit: () => { noise(0.22, 0.6, 180); tone(95, ac.currentTime, 0.25, 0.25, 'square'); },
  near: () => tone(990, ac.currentTime, 0.1, 0.05), food: () => [72, 76, 79].forEach((n, i) => tone(hz(n), ac.currentTime + i * 0.06, 0.18, 0.09, 'triangle')),
  gift: () => [76, 79, 83, 88, 91].forEach((n, i) => tone(hz(n), ac.currentTime + i * 0.09, 0.4, 0.09)),
  ping: () => [88, 84].forEach((n, i) => tone(hz(n), ac.currentTime + i * 0.09, 0.2, 0.05)), door: () => noise(0.18, 0.4, 420),
  tick: () => tone(1500, ac.currentTime, 0.04, 0.05, 'square'), horn: () => [415, 523].forEach((f) => tone(f, ac.currentTime, 0.3, 0.06, 'sawtooth')),
  // kin-kon-kan-kon: the Westminster chime every Japanese school uses
  chime: () => [69, 65, 67, 60, 0, 60, 67, 69, 65].forEach((n, i) => n && tone(hz(n), ac.currentTime + i * 0.42, 1.5, 0.16)),
};
for (const k in sfx) { const f = sfx[k]; sfx[k] = () => { if (ac && sound.on) f(); }; }

const BASS = [45, 45, 41, 41, 43, 43, 40, 40], TUNE = [69, 0, 72, 76, 0, 74, 72, 0, 69, 0, 72, 74, 0, 72, 69, 67, 65, 0, 69, 72, 0, 74, 76, 0, 79, 0, 76, 74, 72, 0, 74, 0];
export function music(play, fast = false) {
  tempo = fast ? 146 : 118;
  if (play === !!timer) return;
  clearInterval(timer); timer = 0;
  if (!play) return;
  timer = setInterval(() => {
    if (!ac || ac.state !== 'running') return;
    if (next < ac.currentTime) next = ac.currentTime + 0.05;
    while (next < ac.currentTime + 0.2) {
      const bar = (beat >> 3) % 8;
      if (beat % 4 === 0) tone(hz(BASS[bar]), next, 0.28, 0.12, 'triangle');
      if (beat % 4 === 2) [12, 19, 24].forEach((k) => tone(hz(BASS[bar] + k), next, 0.12, 0.018, 'sawtooth'));
      const n = TUNE[beat % 32]; if (n && (beat >> 5) % 4 !== 3) tone(hz(n), next, 0.2, 0.03, 'triangle');
      next += 60 / tempo / 2; beat++;
    }
  }, 60);
}
