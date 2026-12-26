/* ============================================================
   Themes — colour palettes, unlocked by player level
   Piece order: I O T S Z J L
   ============================================================ */
const THEMES = {
  neon: {
    name: 'Neon Pulse', unlock: 1,
    bg: '#06050e', bg2: '#140c33', a1: '#00f0ff', a2: '#ff2bd6', a3: '#ffe600',
    pieces: { I: '#00f0ff', O: '#ffe600', T: '#b04dff', S: '#39ff88', Z: '#ff3b6b', J: '#3d7bff', L: '#ff9a1f' },
    sand: ['#00e5ff', '#ff3b8b', '#ffd23f', '#5cff8a']
  },
  synthwave: {
    name: 'Synthwave Sunset', unlock: 3,
    bg: '#0d0221', bg2: '#2a0a4a', a1: '#ff2e97', a2: '#ffb800', a3: '#00f6ff',
    pieces: { I: '#00f6ff', O: '#ffb800', T: '#c13cff', S: '#ff6ad5', Z: '#ff2e63', J: '#6a5cff', L: '#ff8c2e' },
    sand: ['#ff2e97', '#00f6ff', '#ffb800', '#c13cff']
  },
  toxic: {
    name: 'Toxic Matrix', unlock: 5,
    bg: '#020a05', bg2: '#062814', a1: '#39ff14', a2: '#00ffa3', a3: '#d4ff00',
    pieces: { I: '#00ffa3', O: '#d4ff00', T: '#7dff5c', S: '#39ff14', Z: '#00c9a7', J: '#1aff8c', L: '#b4ff39' },
    sand: ['#39ff14', '#00e0ff', '#d4ff00', '#00ffa3']
  },
  inferno: {
    name: 'Inferno', unlock: 8,
    bg: '#0e0302', bg2: '#3a0a05', a1: '#ff5e00', a2: '#ff1744', a3: '#ffd000',
    pieces: { I: '#ffd000', O: '#ffea70', T: '#ff1744', S: '#ff8a00', Z: '#d50032', J: '#ff5e00', L: '#ffb347' },
    sand: ['#ff1744', '#ffd000', '#ff7a00', '#ffffff']
  },
  glacier: {
    name: 'Glacier', unlock: 12,
    bg: '#020814', bg2: '#0a2240', a1: '#7fdcff', a2: '#b5a8ff', a3: '#ffffff',
    pieces: { I: '#bff4ff', O: '#e8f8ff', T: '#b5a8ff', S: '#7fffd9', Z: '#ff9ed2', J: '#5c9dff', L: '#9be7ff' },
    sand: ['#7fdcff', '#ff9ed2', '#e8f8ff', '#b5a8ff']
  },
  prism: {
    name: 'Golden Prism', unlock: 16,
    bg: '#0a0806', bg2: '#2b1f08', a1: '#ffd54a', a2: '#ff6ec7', a3: '#7cf9ff',
    pieces: { I: '#7cf9ff', O: '#ffd54a', T: '#ff6ec7', S: '#9dff6e', Z: '#ff6e6e', J: '#8a7cff', L: '#ffb36e' },
    sand: ['#ffd54a', '#ff6ec7', '#7cf9ff', '#9dff6e']
  }
};

/* Visual effects unlocked by player level */
const EFFECT_UNLOCKS = {
  trail: { name: 'Comet hard-drop trail', unlock: 4 },
  rainbow: { name: 'Rainbow line burst', unlock: 10 }
};

const Theme = {
  current: THEMES.neon,
  apply(id) {
    const t = THEMES[id] || THEMES.neon;
    this.current = t;
    const s = document.documentElement.style;
    s.setProperty('--bg', t.bg); s.setProperty('--bg2', t.bg2);
    s.setProperty('--a1', t.a1); s.setProperty('--a2', t.a2); s.setProperty('--a3', t.a3);
    if (typeof Sprites !== 'undefined') Sprites.clear();
  }
};

/* Colour helpers */
function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgba(hex, a) { const [r, g, b] = hexToRgb(hex); return `rgba(${r},${g},${b},${a})`; }
function shade(hex, amt) { // amt -1..1
  const [r, g, b] = hexToRgb(hex);
  const f = v => Math.max(0, Math.min(255, Math.round(amt < 0 ? v * (1 + amt) : v + (255 - v) * amt)));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}
