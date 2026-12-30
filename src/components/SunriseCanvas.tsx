import { useEffect, useRef } from 'react';
import {
  getFocusTheme,
  loadSavedFocusThemeId,
  THEME_CHANGE_EVENT,
  type FocusThemeId,
} from '../utils/focusTheme';
import { HERO_RIPPLE_EVENT } from '../utils/focusFeedback';

export interface SunriseCanvasProps {
  /** 0..1 overall daily progress controlling sun height */
  progress?: number;
  /** 1..5 sky mood brightness */
  mood?: number;
  /** 0..1 water fullness */
  water?: number;
  /** show soaring birds (e.g. active streak / focus) */
  birds?: boolean;
  /** extra sun glow when focus timer is active */
  focusActive?: boolean;
  /** show extra twinkling stars */
  stars?: boolean;
  /** landscape seed */
  seed?: number;
  /** explicit theme preview (disables following active theme) */
  themeId?: FocusThemeId;
  /** animate continuously (false for lightweight static swatches) */
  live?: boolean;
  /** enable subtle pointer parallax */
  parallax?: boolean;
  /** render raw progress instead of 0.4..1 clamp */
  raw?: boolean;
  className?: string;
}

function hx(c: string): [number, number, number] {
  return [
    parseInt(c.slice(1, 3), 16),
    parseInt(c.slice(3, 5), 16),
    parseInt(c.slice(5, 7), 16),
  ];
}

function mix(a: string, b: string, t: number): string {
  const x = hx(a);
  const y = hx(b);
  const k = Math.max(0, Math.min(1, t));
  return (
    '#' +
    x
      .map((v, i) =>
        Math.round(v + (y[i] - v) * k)
          .toString(16)
          .padStart(2, '0')
      )
      .join('')
  );
}

function al(c: string, a: number): string {
  return (
    c +
    Math.round(Math.max(0, Math.min(1, a)) * 255)
      .toString(16)
      .padStart(2, '0')
  );
}

function makeRng(seed: number) {
  let k = seed;
  return () => {
    k = Math.imul(k ^ (k >>> 15), k | 1);
    k ^= k + Math.imul(k ^ (k >>> 7), k | 61);
    return ((k ^ (k >>> 14)) >>> 0) / 4294967296;
  };
}

let cachedGrain: HTMLCanvasElement | null = null;
function getPaperGrain(): HTMLCanvasElement {
  if (!cachedGrain && typeof document !== 'undefined') {
    cachedGrain = document.createElement('canvas');
    cachedGrain.width = 160;
    cachedGrain.height = 160;
    const g = cachedGrain.getContext('2d');
    if (g) {
      const d = g.createImageData(160, 160);
      const r = makeRng(99);
      for (let i = 0; i < d.data.length; i += 4) {
        const v = r() > 0.5 ? 255 : 0;
        d.data[i] = d.data[i + 1] = d.data[i + 2] = v;
        d.data[i + 3] = r() * 9;
      }
      g.putImageData(d, 0, 0);
    }
  }
  return cachedGrain!;
}

function drawRidge(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  y: number,
  amp: number,
  k: number,
  col: string,
  mist: string,
  dx: number
) {
  const g = ctx.createLinearGradient(0, y - amp * 0.9, 0, y + amp * 0.55);
  g.addColorStop(0, col);
  g.addColorStop(1, mist);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-w * 0.05, h);
  for (let i = 0; i <= 120; i++) {
    const x = (i / 120) * 6 + k;
    ctx.lineTo(
      (i / 120 * 1.1 - 0.05) * w + dx,
      y -
        amp *
          (0.42 +
            0.34 * Math.sin(x * 0.9) +
            0.16 * Math.sin(x * 2.1 + k) +
            0.05 * Math.sin(x * 4.6 + k * 2))
    );
  }
  ctx.lineTo(w * 1.05, h);
  ctx.fill();
}

function drawSunriseScene(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  sc: [string, string, string, string, string, string, string, string],
  opts: {
    p: number;
    m: number;
    w: number;
    birds: boolean;
    focusActive: boolean;
    stars: boolean;
    seed: number;
    px: number;
    rip: number;
    raw: boolean;
    live: boolean;
  },
  t: number
) {
  const [T, M, H, A, B, FAR, NEAR, F] = sc;
  const p = opts.raw ? opts.p : 0.4 + 0.6 * opts.p;
  const m = opts.m || 3;
  const u = Math.min(w, h);
  const small = u < 150 && !opts.live;
  const X = opts.px || 0;
  const r = makeRng((opts.seed || 7) * 7919 + 13);

  const q = (m - 3) / 2;
  const moodTint = (c: string) => (q < 0 ? mix(c, F, -q * 0.34) : mix(c, A, q * 0.17));
  const K: [string, string, string] = [moodTint(T), moodTint(M), moodTint(H)];

  const d = (1 - p) * 0.66;
  const top = mix(K[0], F, d * 0.8);
  const mid = mix(K[1], K[0], d * 0.85);
  const hor = mix(K[2], K[1], d * 0.7);
  const hy = h * 0.655;
  const wide = w > h * 1.25;

  let g = ctx.createLinearGradient(0, 0, 0, hy);
  g.addColorStop(0, top);
  g.addColorStop(0.56, mid);
  g.addColorStop(1, hor);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  if (!small) {
    const starCount = opts.stars ? 44 : 20;
    for (let i = 0; i < starCount; i++) {
      const sx0 = r() * w;
      const sy0 = r() * h * 0.42;
      const sq = r();
      ctx.globalAlpha =
        Math.max(0, (opts.stars ? 0.72 : 0.42) - p * 0.3) *
        (0.4 + 0.6 * Math.abs(Math.sin(t * 0.5 + sq * 9)));
      ctx.fillStyle = A;
      ctx.beginPath();
      ctx.arc(sx0, sy0, 0.5 + sq * 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  const R = u * (wide ? 0.145 : 0.155);
  const sx = w * (wide ? 0.735 : 0.64) - X * w * 0.008;
  const sy = hy + R * 0.5 + (h * 0.335 - hy - R * 0.5) * p;
  const glow = 1 + (opts.focusActive ? 0.22 : 0) + Math.sin(t * 0.6) * 0.02;

  g = ctx.createRadialGradient(sx, sy, R * 0.6, sx, sy, R * 6.2 * glow);
  g.addColorStop(0, al(B, 0.5 + 0.35 * p));
  g.addColorStop(0.28, al(B, 0.22 + 0.12 * p));
  g.addColorStop(1, al(B, 0));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  g = ctx.createRadialGradient(sx, sy, R * 0.94, sx, sy, R * 1.9 * glow);
  g.addColorStop(0, al(A, 0.5));
  g.addColorStop(1, al(A, 0));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  g = ctx.createLinearGradient(0, sy - R, 0, sy + R);
  g.addColorStop(0, A);
  g.addColorStop(1, B);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(sx, sy, R, 0, Math.PI * 2);
  ctx.fill();

  const clouds = opts.focusActive ? 3 : 2;
  for (let i = 0; i < clouds; i++) {
    const kx = u * (0.34 + r() * 0.42);
    const cx = ((r() * 1.5 * w + t * (4 + i * 1.4)) % (w * 1.6)) - w * 0.3;
    const cy = h * (0.13 + r() * 0.34);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, 0.075 + r() * 0.04);
    g = ctx.createRadialGradient(0, 0, 0, 0, 0, kx);
    g.addColorStop(0, al(mix(hor, A, 0.45), 0.55));
    g.addColorStop(1, al(hor, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, kx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  if (opts.birds && !small) {
    ctx.strokeStyle = al(F, 0.72);
    ctx.lineWidth = Math.max(1, u * 0.0038);
    ctx.lineCap = 'round';
    for (let i = 0; i < 5; i++) {
      const bx = ((((0.42 + i * 0.04 + t * 0.009) % 1.3) + 1.3) % 1.3 - 0.15) * w;
      const by =
        h *
        (0.235 +
          [0.045, 0.018, 0, 0.03, 0.062][i] +
          Math.sin(t * 0.8 + i) * 0.01);
      const wing = u * 0.0155;
      const flap = Math.sin(t * 4.2 + i * 1.3) * wing * 0.7;
      ctx.beginPath();
      ctx.moveTo(bx - wing, by - flap);
      ctx.quadraticCurveTo(bx - wing * 0.45, by - wing * 0.38, bx, by);
      ctx.quadraticCurveTo(bx + wing * 0.45, by - wing * 0.38, bx + wing, by - flap);
      ctx.stroke();
    }
  }

  const hh = Math.min(h, w * 0.8);
  const k = ((opts.seed || 0) % 17) * 0.61;
  drawRidge(ctx, w, h, hy + h * 0.015, hh * 0.2, k + 1, mix(FAR, hor, 0.5), mix(hor, A, 0.12), X * w * 0.006);
  drawRidge(ctx, w, h, hy + h * 0.05, hh * 0.17, k + 4.2, mix(FAR, hor, 0.16), mix(FAR, hor, 0.55), X * w * 0.012);
  drawRidge(ctx, w, h, hy + h * 0.085, hh * 0.11, k + 7.7, mix(NEAR, FAR, 0.3), mix(FAR, hor, 0.3), X * w * 0.02);

  const ly = h * (0.79 - 0.07 * (opts.w || 0));
  g = ctx.createLinearGradient(0, ly, 0, h);
  g.addColorStop(0, mix(hor, FAR, 0.42));
  g.addColorStop(0.35, mix(FAR, NEAR, 0.45));
  g.addColorStop(1, mix(NEAR, F, 0.6));
  ctx.fillStyle = g;
  ctx.fillRect(0, ly, w, h - ly);

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, ly, w, h - ly);
  ctx.clip();
  ctx.translate(sx, ly);
  ctx.scale(1, (h - ly) / (R * 2.1));
  g = ctx.createRadialGradient(0, 0, 0, 0, 0, R * 2.1);
  g.addColorStop(0, al(B, 0.55));
  g.addColorStop(1, al(B, 0));
  ctx.fillStyle = g;
  ctx.fillRect(-R * 2.2, 0, R * 4.4, R * 2.2);
  ctx.restore();

  ctx.fillStyle = A;
  for (let i = 0; i < 11; i++) {
    const ry = ly + ((i + 0.5) * (h - ly)) / 11.5;
    const rl = R * (1.15 - i * 0.07) * (0.6 + 0.4 * Math.sin(t * 1.1 + i * 2.3));
    ctx.globalAlpha = (0.16 + 0.4 * p) * (1 - i * 0.075);
    ctx.beginPath();
    ctx.ellipse(
      sx + Math.sin(t * 0.7 + i * 1.4) * R * 0.1,
      ry,
      Math.max(1, rl),
      Math.max(0.5, h * 0.0021),
      0,
      0,
      Math.PI * 2
    );
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  if (opts.rip >= 0 && opts.rip < 2) {
    ctx.strokeStyle = A;
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 3; i++) {
      const rq = opts.rip - i * 0.22;
      if (rq < 0 || rq > 1.5) continue;
      ctx.globalAlpha = (1 - rq / 1.5) * 0.72;
      ctx.beginPath();
      ctx.ellipse(w * 0.5, ly + (h - ly) * 0.3, u * 0.24 * rq + 2, u * 0.04 * rq + 1, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  g = ctx.createLinearGradient(0, h * 0.8, 0, h);
  g.addColorStop(0, mix(NEAR, F, 0.55));
  g.addColorStop(1, F);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.845);
  ctx.bezierCurveTo(w * 0.2, h * 0.825, w * 0.36, h * 0.95, w * 0.62, h * 1.01);
  ctx.lineTo(0, h * 1.01);
  ctx.fill();

  if (!small && t > 0) {
    for (let i = 0; i < 15; i++) {
      const a = r();
      const b = r();
      const mq = r();
      const my = (1 - ((b + t * 0.008 * (1 + mq)) % 1)) * h * 0.9;
      const mx = ((a + Math.sin(t * 0.12 + i) * 0.02) % 1) * w;
      ctx.globalAlpha = (0.1 + 0.32 * Math.abs(Math.sin(t * 0.5 + i * 1.7))) * p;
      ctx.fillStyle = A;
      ctx.beginPath();
      ctx.arc(mx, my, 0.7 + mq * 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

}

export function SunriseCanvas({
  progress = 0.62,
  mood = 3,
  water = 0.55,
  birds = true,
  focusActive = false,
  stars = true,
  seed = 14,
  themeId,
  live = true,
  parallax = false,
  raw = false,
  className = '',
}: SunriseCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef({
    targetP: progress,
    curP: progress,
    px: 0,
    targetPx: 0,
    rip: 9,
    themeId: themeId ?? loadSavedFocusThemeId(),
    mood,
    water,
    birds,
    focusActive,
    stars,
    seed,
    raw,
    live,
  });

  useEffect(() => {
    stateRef.current.targetP = Math.max(0, Math.min(1, progress));
    stateRef.current.mood = mood;
    stateRef.current.water = water;
    stateRef.current.birds = birds;
    stateRef.current.focusActive = focusActive;
    stateRef.current.stars = stars;
    stateRef.current.seed = seed;
    stateRef.current.raw = raw;
    stateRef.current.live = live;
    if (themeId) stateRef.current.themeId = themeId;
  }, [progress, mood, water, birds, focusActive, stars, seed, raw, live, themeId]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let rafId = 0;
    const startTs = performance.now();
    let lastTs = startTs;
    let lastDrawTs = 0;
    let dims = { w: 1, h: 1, dpr: 1 };
    let grainPattern: CanvasPattern | null = null;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = Math.max(1, Math.round(rect.width * dpr));
      const ch = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }
      dims = { w: rect.width, h: rect.height, dpr };
    };

    const render = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      lastDrawTs = now;
      const st = stateRef.current;
      st.curP += (st.targetP - st.curP) * Math.min(1, dt * 4.5);
      st.px += (st.targetPx - st.px) * Math.min(1, dt * 5);
      if (st.rip < 2) st.rip += dt * 1.1;

      const { w, h, dpr } = dims;
      if (w > 1 && h > 1) {
        ctx.save();
        ctx.scale(dpr, dpr);
        const theme = getFocusTheme(st.themeId);
        drawSunriseScene(
          ctx,
          w,
          h,
          theme.sc,
          {
            p: st.curP,
            m: st.mood,
            w: st.water,
            birds: st.birds,
            focusActive: st.focusActive,
            stars: st.stars,
            seed: st.seed,
            px: st.px,
            rip: st.rip,
            raw: st.raw,
            live: st.live,
          },
          st.live && !prefersReduced ? (now - startTs) / 1000 : 12
        );
        if (grainPattern) {
          ctx.fillStyle = grainPattern;
          ctx.fillRect(0, 0, w, h);
        }
        ctx.restore();
      }
    };

    const onTheme = (e: Event) => {
      if (!themeId) {
        const nextId = (e as CustomEvent<FocusThemeId>).detail;
        stateRef.current.themeId = nextId || loadSavedFocusThemeId();
      }
      render(performance.now());
    };

    const onRipple = () => {
      if (live) stateRef.current.rip = 0;
    };

    const onMove = (e: PointerEvent) => {
      if (!parallax || prefersReduced) return;
      stateRef.current.targetPx = (e.clientX / window.innerWidth - 0.5) * 2;
    };

    resize();
    if (live && !prefersReduced) {
      const grain = getPaperGrain();
      if (grain) grainPattern = ctx.createPattern(grain, 'repeat');
    }

    window.addEventListener(THEME_CHANGE_EVENT, onTheme);
    if (live) window.addEventListener(HERO_RIPPLE_EVENT, onRipple);
    if (parallax) window.addEventListener('pointermove', onMove, { passive: true });

    render(performance.now());

    if (live && !prefersReduced) {
      const loop = (now: number) => {
        if (now - lastDrawTs >= 32) {
          render(now);
        }
        rafId = requestAnimationFrame(loop);
      };
      rafId = requestAnimationFrame(loop);
    }

    const ro = new ResizeObserver(() => {
      resize();
      render(performance.now());
    });
    ro.observe(canvas);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener(THEME_CHANGE_EVENT, onTheme);
      window.removeEventListener(HERO_RIPPLE_EVENT, onRipple);
      window.removeEventListener('pointermove', onMove);
    };
  }, [live, parallax, themeId]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={className}
    />
  );
}
