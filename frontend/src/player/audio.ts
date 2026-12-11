/** Tiny synthesised SFX layer so gameplay feedback works without extra downloads. */
let context: AudioContext | null = null;
let muted = false;
try {
  muted = localStorage.getItem('bloxer-sfx-muted') === '1';
} catch {
  muted = false;
}

function getContext() {
  if (typeof window === 'undefined') return null;
  if (!context) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    context = new Ctor();
  }
  if (context.state === 'suspended') void context.resume();
  return context;
}

export function setSfxMuted(value: boolean) {
  muted = value;
  try { localStorage.setItem('bloxer-sfx-muted', value ? '1' : '0'); } catch { /* ignore */ }
}
export function getSfxMuted() {
  return muted;
}

type SfxName =
  | 'jump' | 'coin' | 'hit' | 'hurt' | 'shoot' | 'reload' | 'checkpoint'
  | 'win' | 'lose' | 'interact' | 'footstep' | 'footstep-grass' | 'footstep-stone' | 'footstep-wood' | 'purchase' | 'error';

const TONES: Record<SfxName, Array<[number, number, OscillatorType, number]>> = {
  jump: [[330, 90, 'sine', 0.12], [520, 120, 'sine', 0.06]],
  coin: [[880, 70, 'triangle', 0.1], [1320, 110, 'triangle', 0.08]],
  hit: [[180, 50, 'square', 0.08], [120, 80, 'sawtooth', 0.05]],
  hurt: [[120, 160, 'sawtooth', 0.12], [90, 200, 'square', 0.08]],
  shoot: [[220, 45, 'square', 0.07], [100, 60, 'sawtooth', 0.05]],
  reload: [[360, 40, 'square', 0.05], [260, 50, 'square', 0.05]],
  checkpoint: [[523, 80, 'sine', 0.09], [784, 120, 'sine', 0.09]],
  win: [[523, 120, 'triangle', 0.1], [659, 140, 'triangle', 0.1], [784, 220, 'triangle', 0.12]],
  lose: [[220, 180, 'sawtooth', 0.1], [160, 260, 'sawtooth', 0.1]],
  interact: [[440, 50, 'sine', 0.06], [620, 60, 'sine', 0.05]],
  footstep: [[80, 35, 'sine', 0.025]],
  'footstep-grass': [[68, 42, 'sine', 0.024]],
  'footstep-stone': [[116, 30, 'triangle', 0.032], [72, 24, 'sine', 0.018]],
  'footstep-wood': [[92, 34, 'triangle', 0.028]],
  purchase: [[660, 60, 'square', 0.05], [880, 90, 'square', 0.05]],
  error: [[150, 140, 'square', 0.08]],
};

export function playSfx(name: SfxName) {
  if (muted) return;
  const ctx = getContext();
  if (!ctx) return;
  const tones = TONES[name];
  let cursor = ctx.currentTime;
  for (const [frequency, duration, type, volume] of tones) {
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, cursor);
    gain.gain.setValueAtTime(0.0001, cursor);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), cursor + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, cursor + duration / 1000);
    oscillator.connect(gain).connect(ctx.destination);
    oscillator.start(cursor);
    oscillator.stop(cursor + duration / 1000 + 0.02);
    cursor += duration / 1000 * 0.55;
  }
}
