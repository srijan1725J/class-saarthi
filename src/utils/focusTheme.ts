export type FocusThemeId =
  | 'lime'
  | 'sunrise'
  | 'victory'
  | 'ocean'
  | 'forest'
  | 'aurora'
  | 'mono'
  | 'rise'
  | 'morning'
  | 'blossom';

export interface FocusTheme {
  id: FocusThemeId;
  name: string;
  light?: boolean;
  /** [skyTop, skyMid, skyHorizon, sunLight, sunWarm, farRidge, nearRidge, fgDark] */
  sc: [string, string, string, string, string, string, string, string];
  /** Focus 2027 time-boxing block palette (--k0..--k4) */
  k: [string, string, string, string, string];
  v: {
    bg: string;
    card: string;
    well: string;
    line: string;
    ink: string;
    mute: string;
    hot: string;
    sun: string;
    g1: string;
    g2: string;
    on: string;
    rb: string;
    dim: string;
    pot: string;
    peach: string;
    bk: string;
    ov1: string;
    ov2: string;
    nx: string;
    po1: string;
    po2: string;
    fg0: string;
    num: string;
  };
}

export const FOCUS_THEMES: FocusTheme[] = [
  {
    id: 'lime',
    name: 'Lime',
    sc: ['#0c0e0b', '#3b452b', '#c7e56a', '#f8ffdc', '#dcfa6a', '#4c5937', '#252c1d', '#090b08'],
    k: ['#ddff5c', '#ffffff', '#b4b7be', '#8e929b', '#8fd3c8'],
    v: {
      bg: '#0a0a0b',
      card: '#17181b',
      well: '#232529',
      line: '#2e3035',
      ink: '#ffffff',
      mute: '#b4b7be',
      hot: '#ddff5c',
      sun: '#ddff5c',
      g1: '#ddff5c',
      g2: '#c8f03a',
      on: '#0a0a0b',
      rb: '#34373d',
      dim: '#5d616a',
      pot: '#4a4d55',
      peach: '#eaffa0',
      bk: '#0a0a0b',
      ov1: '#090b0880',
      ov2: '#090b0866',
      nx: '#090b08e6',
      po1: '#090b08f5',
      po2: '#090b0894',
      fg0: '#090b08',
      num: '"Barlow Condensed", "Arial Narrow", sans-serif',
    },
  },
  {
    id: 'sunrise',
    name: 'Terracotta',
    sc: ['#2a1420', '#96402f', '#f0aa68', '#ffecc9', '#ffb870', '#8a3f37', '#4a1f24', '#170a0d'],
    k: ['#e58a5f', '#d9b26b', '#c98f8f', '#d8c6b8', '#9db8a4'],
    v: {
      bg: '#160e0c',
      card: '#221815',
      well: '#30231e',
      line: '#433129',
      ink: '#fbf1e8',
      mute: '#c0aa9d',
      hot: '#e58a5f',
      sun: '#efa57a',
      g1: '#f3b07c',
      g2: '#d9713f',
      on: '#2a120a',
      rb: '#43322a',
      dim: '#876f63',
      pot: '#6b554a',
      peach: '#ffdcb5',
      bk: '#2a120a',
      ov1: '#170a0d73',
      ov2: '#170a0d59',
      nx: '#170a0de6',
      po1: '#170a0df5',
      po2: '#170a0d94',
      fg0: '#170a0d',
      num: '"Instrument Serif", Georgia, serif',
    },
  },
  {
    id: 'victory',
    name: 'Velvet',
    sc: ['#1b0f24', '#5d2d50', '#d99b72', '#ffe8c2', '#e9ad72', '#6f3c5a', '#3a1d3a', '#140a19'],
    k: ['#e2b475', '#93b8a8', '#d9919b', '#b7a4cf', '#d8c6b4'],
    v: {
      bg: '#1a0f1c',
      card: '#281a2b',
      well: '#37253a',
      line: '#49344c',
      ink: '#fbf1e8',
      mute: '#c6b2bd',
      hot: '#e2b475',
      sun: '#edc68d',
      g1: '#f3d6a2',
      g2: '#d39b5a',
      on: '#2a1420',
      rb: '#4a354d',
      dim: '#8b7387',
      pot: '#6d566e',
      peach: '#f3d9b0',
      bk: '#2a1420',
      ov1: '#140a1973',
      ov2: '#140a1959',
      nx: '#140a19e6',
      po1: '#140a19f5',
      po2: '#140a1994',
      fg0: '#140a19',
      num: '"Instrument Serif", Georgia, serif',
    },
  },
  {
    id: 'ocean',
    name: 'Midnight',
    sc: ['#0a1424', '#24476a', '#d9bb8d', '#fff2d6', '#e8c993', '#2f5374', '#152d47', '#070f1a'],
    k: ['#dcbb83', '#7fb3c4', '#e09e8d', '#a9b6d6', '#93c2a7'],
    v: {
      bg: '#0b1420',
      card: '#14212f',
      well: '#1f3042',
      line: '#2e4359',
      ink: '#f5f1e8',
      mute: '#a9bac9',
      hot: '#dcbb83',
      sun: '#e7cb99',
      g1: '#f0dcb4',
      g2: '#cfa766',
      on: '#14212f',
      rb: '#2c4157',
      dim: '#6b8196',
      pot: '#536a80',
      peach: '#f0dcb4',
      bk: '#10202e',
      ov1: '#070f1a73',
      ov2: '#070f1a59',
      nx: '#070f1ae6',
      po1: '#070f1af5',
      po2: '#070f1a94',
      fg0: '#070f1a',
      num: '"Instrument Serif", Georgia, serif',
    },
  },
  {
    id: 'forest',
    name: 'Emerald',
    sc: ['#0a1c18', '#2c5c4b', '#dcc181', '#fff4d4', '#e9ca82', '#386754', '#183b31', '#06110e'],
    k: ['#d8b878', '#8cc0a6', '#dd9d86', '#b9c7a0', '#8fb4c4'],
    v: {
      bg: '#0c1714',
      card: '#15241f',
      well: '#20342d',
      line: '#30493f',
      ink: '#f6f2e6',
      mute: '#adc0b4',
      hot: '#d8b878',
      sun: '#e4c98f',
      g1: '#eed9ad',
      g2: '#c9a35c',
      on: '#13241e',
      rb: '#2e463c',
      dim: '#6d8679',
      pot: '#557065',
      peach: '#eed9ad',
      bk: '#10201a',
      ov1: '#06110e73',
      ov2: '#06110e59',
      nx: '#06110ee6',
      po1: '#06110ef5',
      po2: '#06110e94',
      fg0: '#06110e',
      num: '"Instrument Serif", Georgia, serif',
    },
  },
  {
    id: 'aurora',
    name: 'Amethyst',
    sc: ['#150f2b', '#523f7c', '#dfa9b6', '#ffeee8', '#f1bab3', '#57447f', '#2b2150', '#0d091b'],
    k: ['#e0a9b8', '#a99fe0', '#e5c08e', '#8fbccb', '#cfc3dd'],
    v: {
      bg: '#120e20',
      card: '#1e1832',
      well: '#2b2346',
      line: '#3d335c',
      ink: '#f7f1f7',
      mute: '#bdb1d2',
      hot: '#e0a9b8',
      sun: '#ebbdc8',
      g1: '#f3d3d3',
      g2: '#cf93b0',
      on: '#221630',
      rb: '#3a3058',
      dim: '#7f739f',
      pot: '#665a86',
      peach: '#f3d3d3',
      bk: '#1d1430',
      ov1: '#0d091b73',
      ov2: '#0d091b59',
      nx: '#0d091be6',
      po1: '#0d091bf5',
      po2: '#0d091b94',
      fg0: '#0d091b',
      num: '"Instrument Serif", Georgia, serif',
    },
  },
  {
    id: 'mono',
    name: 'Ink',
    sc: ['#0f0f10', '#4c4c4e', '#d9d8d5', '#ffffff', '#e6e4df', '#5c5c5e', '#2a2a2c', '#080809'],
    k: ['#ffffff', '#cfcfcf', '#a9a9a9', '#8d8d8d', '#d8a48c'],
    v: {
      bg: '#0c0c0d',
      card: '#17171a',
      well: '#242428',
      line: '#36363b',
      ink: '#fafaf8',
      mute: '#b8b8bc',
      hot: '#ffffff',
      sun: '#ffffff',
      g1: '#ffffff',
      g2: '#cfcfcf',
      on: '#0c0c0d',
      rb: '#38383d',
      dim: '#77777d',
      pot: '#5d5d63',
      peach: '#ffffff',
      bk: '#0c0c0d',
      ov1: '#08080973',
      ov2: '#08080959',
      nx: '#080809e6',
      po1: '#080809f5',
      po2: '#08080994',
      fg0: '#080809',
      num: '"Instrument Serif", Georgia, serif',
    },
  },
  {
    id: 'rise',
    name: 'Golden hour',
    light: true,
    sc: ['#5a3443', '#b9685a', '#f0c491', '#fff3da', '#f4c98a', '#a8656a', '#613843', '#2a171d'],
    k: ['#8e2f3c', '#2f6357', '#93631d', '#50668a', '#6f5446'],
    v: {
      bg: '#f5eee4',
      card: '#fffdf9',
      well: '#f2e8da',
      line: '#e3d5c2',
      ink: '#2d1b1a',
      mute: '#6d584e',
      hot: '#8e2f3c',
      sun: '#8e2f3c',
      g1: '#46212a',
      g2: '#8e2f3c',
      on: '#fff6ea',
      rb: '#e3d4bf',
      dim: '#a08d7f',
      pot: '#b8a493',
      peach: '#f3d9b0',
      bk: '#fff8ee',
      ov1: '#2a171d73',
      ov2: '#2a171d59',
      nx: '#2a171de6',
      po1: '#2a171df5',
      po2: '#2a171d94',
      fg0: '#2a171d',
      num: '"Instrument Serif", Georgia, serif',
    },
  },
  {
    id: 'morning',
    name: 'Porcelain',
    light: true,
    sc: ['#33506b', '#7f9fb2', '#f0ddc4', '#fffaf0', '#f5deb6', '#829eaf', '#486479', '#182a3b'],
    k: ['#2c5b80', '#3c7163', '#a4565c', '#80652b', '#5a6671'],
    v: {
      bg: '#eef1f2',
      card: '#ffffff',
      well: '#e4eaed',
      line: '#cfd9de',
      ink: '#16283a',
      mute: '#50636e',
      hot: '#1f4566',
      sun: '#1f4566',
      g1: '#16324c',
      g2: '#34668c',
      on: '#f8fbfd',
      rb: '#ccd8de',
      dim: '#8799a3',
      pot: '#93a5b0',
      peach: '#f0dcc2',
      bk: '#ffffff',
      ov1: '#182a3b73',
      ov2: '#182a3b59',
      nx: '#182a3be6',
      po1: '#182a3bf5',
      po2: '#182a3b94',
      fg0: '#182a3b',
      num: '"Instrument Serif", Georgia, serif',
    },
  },
  {
    id: 'blossom',
    name: 'Rosewood',
    light: true,
    sc: ['#5c2b3e', '#b06270', '#f2cab6', '#fff4ea', '#f7d0b4', '#ad6a76', '#673244', '#28131b'],
    k: ['#8a2f4b', '#4a6f60', '#94632c', '#6b5f8f', '#80596a'],
    v: {
      bg: '#f7edeb',
      card: '#fffbfa',
      well: '#f4e3e1',
      line: '#e6cbc9',
      ink: '#3a1a26',
      mute: '#78535e',
      hot: '#8a2f4b',
      sun: '#8a2f4b',
      g1: '#5f1e34',
      g2: '#a0425c',
      on: '#fff5f2',
      rb: '#e8cfcd',
      dim: '#a9868d',
      pot: '#b8979c',
      peach: '#f6d7c4',
      bk: '#fff5f2',
      ov1: '#28131b73',
      ov2: '#28131b59',
      nx: '#28131be6',
      po1: '#28131bf5',
      po2: '#28131b94',
      fg0: '#28131b',
      num: '"Instrument Serif", Georgia, serif',
    },
  },
];

const STORAGE_KEY = 'class-sarthi-focus-theme';
export const THEME_CHANGE_EVENT = 'class-sarthi-theme-change';

export function getFocusTheme(id?: string | null): FocusTheme {
  return FOCUS_THEMES.find((t) => t.id === id) ?? FOCUS_THEMES[0];
}

export function loadSavedFocusThemeId(): FocusThemeId {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw && FOCUS_THEMES.some((t) => t.id === raw)) {
      return raw as FocusThemeId;
    }
  } catch {
    // ignore storage errors
  }
  return 'lime';
}

function writeThemeVars(theme: FocusTheme) {
  const root = document.documentElement;
  root.dataset.focusTheme = theme.id;
  root.dataset.focusLight = theme.light ? '1' : '0';
  root.style.colorScheme = theme.light ? 'light' : 'dark';
  for (const [k, val] of Object.entries(theme.v)) {
    root.style.setProperty(`--${k}`, val);
  }
  theme.k.forEach((col, i) => {
    root.style.setProperty(`--k${i}`, col);
  });
  root.style.setProperty('--grad', `linear-gradient(135deg, ${theme.v.g1}, ${theme.v.g2})`);
  // Sync legacy variables used by untouched components
  root.style.setProperty('--surface-canvas', theme.v.bg);
  root.style.setProperty('--surface-glass', theme.v.card);
  root.style.setProperty('--surface-glass-strong', theme.v.card);
  root.style.setProperty('--surface-dock', theme.v.card);
  root.style.setProperty('--border-glass', theme.v.line);
  root.style.setProperty('--border-glass-hover', theme.v.hot);
  root.style.setProperty('--accent-amber', theme.v.hot);
  root.style.setProperty('--ink-primary', theme.v.ink);
  root.style.setProperty('--ink-secondary', theme.v.ink);
  root.style.setProperty('--ink-muted', theme.v.mute);
}

export function applyFocusTheme(
  id: FocusThemeId,
  origin?: { clientX: number; clientY: number } | null
) {
  const theme = getFocusTheme(id);
  try {
    localStorage.setItem(STORAGE_KEY, theme.id);
  } catch {
    // ignore
  }

  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const commit = () => {
    writeThemeVars(theme);
    window.dispatchEvent(new CustomEvent(THEME_CHANGE_EVENT, { detail: theme.id }));
  };

  const doc = document as Document & {
    startViewTransition?: (cb: () => void) => { ready: Promise<void> };
  };

  if (origin && doc.startViewTransition && !prefersReduced) {
    const x = origin.clientX;
    const y = origin.clientY;
    const r = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y)
    );
    const transition = doc.startViewTransition(commit);
    transition.ready
      .then(() => {
        document.documentElement.animate(
          {
            clipPath: [
              `circle(0px at ${x}px ${y}px)`,
              `circle(${r}px at ${x}px ${y}px)`,
            ],
          },
          {
            duration: 620,
            easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
            pseudoElement: '::view-transition-new(root)',
          }
        );
      })
      .catch(() => {
        // ignore aborted transition
      });
  } else {
    commit();
  }
}

export function hydrateFocusTheme(): FocusThemeId {
  const id = loadSavedFocusThemeId();
  if (typeof document !== 'undefined') {
    writeThemeVars(getFocusTheme(id));
  }
  return id;
}
