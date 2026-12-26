/* ============================================================
   Storage — persistent save data (localStorage)
   ============================================================ */
const MODES = ['classic', 'sand', 'timeattack', 'survival'];
const MODE_NAMES = { classic: 'CLASSIC', sand: 'SAND TETRIS', timeattack: 'TIME ATTACK', survival: 'SURVIVAL' };

const Storage = (() => {
  const KEY = 'tetranova.save.v1';

  function defaults() {
    const perMode = {};
    MODES.forEach(m => perMode[m] = { games: 0, best: 0, bestLines: 0, bestTime: 0 });
    return {
      settings: {
        music: 0.45, sfx: 0.7, musicOn: true, theme: 'neon', animations: 'full',
        ghost: true, shake: true, particles: true, trail: true, rainbow: true,
        lastMode: 'classic'
      },
      profile: { xp: 0, level: 1 },
      stats: {
        gamesPlayed: 0, totalLines: 0, highScore: 0, highestLevel: 0, longestSurvival: 0,
        bestCombo: 0, totalTime: 0, tetrises: 0, sandClears: 0, sandWins: 0, totalScore: 0,
        versus: { games: 0, p1: 0, p2: 0, draws: 0 },
        perMode
      },
      records: { classic: [], sand: [], timeattack: [], survival: [] },
      achievements: {}
    };
  }

  // Deep-merge saved data on top of defaults so new fields survive old saves
  function merge(base, saved) {
    if (saved === null || typeof saved !== 'object' || Array.isArray(saved)) return saved === undefined ? base : saved;
    const out = Array.isArray(base) ? [] : { ...base };
    for (const k of Object.keys(saved)) {
      out[k] = (base && typeof base[k] === 'object' && !Array.isArray(base[k]) && base[k] !== null)
        ? merge(base[k], saved[k]) : saved[k];
    }
    return out;
  }

  let data = defaults();

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) data = merge(defaults(), JSON.parse(raw));
    } catch (e) {
      console.warn('Save data could not be loaded, starting fresh.', e);
      data = defaults();
    }
    return data;
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(data)); }
    catch (e) { console.warn('Could not save', e); }
  }

  function reset() { data = defaults(); save(); return data; }

  return { load, save, reset, get data() { return data; } };
})();
