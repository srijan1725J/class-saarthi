const SOUND_STORAGE_KEY = 'class-sarthi-snd';
export const HERO_RIPPLE_EVENT = 'class-sarthi-hero-ripple';

const PENTATONIC = [392, 440, 523.25, 587.33, 659.25, 783.99, 880, 1046.5];

let audioCtx: AudioContext | null = null;
let outGain: GainNode | null = null;
let soundEnabled = (() => {
  try {
    return localStorage.getItem(SOUND_STORAGE_KEY) !== '0';
  } catch {
    return true;
  }
})();

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    audioCtx = new Ctor();
    outGain = audioCtx.createGain();
    outGain.gain.value = 0.45;
    const limiter = audioCtx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.ratio.value = 8;
    limiter.attack.value = 0.004;
    outGain.connect(limiter).connect(audioCtx.destination);
  }
  if (audioCtx.state !== 'running') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  freq: number,
  delay = 0,
  duration = 0.5,
  volume = 0.2,
  type: OscillatorType = 'sine',
  slideTo?: number
) {
  if (!soundEnabled) return;
  try {
    const ctx = getCtx();
    if (!ctx || !outGain) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, t + duration * 0.4);
    }
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(volume, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain).connect(outGain);
    osc.start(t);
    osc.stop(t + duration + 0.05);
  } catch {
    // ignore Web Audio autoplay restrictions
  }
}

export function isSoundEnabled(): boolean {
  return soundEnabled;
}

export function toggleSound(): boolean {
  soundEnabled = !soundEnabled;
  try {
    localStorage.setItem(SOUND_STORAGE_KEY, soundEnabled ? '1' : '0');
  } catch {
    // ignore
  }
  if (soundEnabled) {
    playDone(2);
  }
  return soundEnabled;
}

export function playDone(step = 0) {
  const f = PENTATONIC[Math.min(Math.max(0, step), PENTATONIC.length - 1)];
  playTone(f, 0, 0.7, 0.22);
  playTone(f * 2, 0.015, 0.35, 0.07);
  playTone(f * 3.01, 0, 0.12, 0.04);
}

export function playUndo() {
  playTone(300, 0, 0.2, 0.12, 'sine', 220);
}

export function playTap() {
  playTone(520, 0, 0.12, 0.08);
}

export function playWater() {
  playTone(420, 0, 0.2, 0.18, 'sine', 980);
  playTone(620, 0.09, 0.16, 0.09, 'sine', 1300);
}

export function playFull() {
  [261.6, 329.6, 392, 523.3, 659.3, 784].forEach((f, i) => {
    playTone(f, i * 0.11, 2.2, 0.14);
    playTone(f * 2, i * 0.11, 1.1, 0.032);
  });
}

export function triggerHeroRipple() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(HERO_RIPPLE_EVENT));
  }
}

export function spawnSparks(x: number, y: number, big = false, progress = 0.5) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const hero = document.querySelector('[data-focus-hero]');
  const rect = hero?.getBoundingClientRect();
  const visible = rect && rect.bottom > 60 && rect.top < window.innerHeight;

  const tx = visible && rect
    ? rect.left + rect.width * (rect.width > rect.height * 1.25 ? 0.735 : 0.64)
    : x;
  const ty = visible && rect
    ? rect.top + rect.height * (0.72 - 0.385 * (0.4 + 0.6 * progress))
    : y - 160;

  const count = big ? 24 : 11;
  for (let i = 0; i < count; i++) {
    const spark = document.createElement('i');
    spark.className = 'f-spark';
    document.body.appendChild(spark);
    const angle = Math.random() * Math.PI * 2;
    const dist = 28 + Math.random() * (big ? 140 : 52);
    const mx = x + Math.cos(angle) * dist;
    const my = y + Math.sin(angle) * dist;

    const anim = spark.animate(
      [
        { transform: `translate(${x}px, ${y}px) scale(0.3)`, opacity: 1 },
        { transform: `translate(${mx}px, ${my}px) scale(1)`, opacity: 1, offset: 0.35 },
        { transform: `translate(${tx}px, ${ty}px) scale(0.2)`, opacity: 0.15 },
      ],
      {
        duration: 780 + Math.random() * 440,
        easing: 'cubic-bezier(0.3, 0.1, 0.3, 1)',
      }
    );
    anim.onfinish = () => spark.remove();
  }
}

/**
 * Lightweight tactile click ring matching Focus 2027's responsive tap feel.
 */
export function spawnTapRing(x: number, y: number) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const ring = document.createElement('i');
  ring.className = 'f-tap-ring';
  ring.style.left = `${x}px`;
  ring.style.top = `${y}px`;
  document.body.appendChild(ring);
  const anim = ring.animate(
    [
      { transform: 'translate(-50%, -50%) scale(0.3)', opacity: 0.55 },
      { transform: 'translate(-50%, -50%) scale(2.2)', opacity: 0 },
    ],
    { duration: 380, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }
  );
  anim.onfinish = () => ring.remove();
}
