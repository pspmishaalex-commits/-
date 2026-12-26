/* ============================================================
   Progress — XP / player level, records, statistics, achievements
   ============================================================ */
const ACHIEVEMENTS = [
  { id: 'first_game',    icon: '🎮', name: 'First Steps',        desc: 'Finish your first game.' },
  { id: 'first_tetris',  icon: '💥', name: 'Tetris!',            desc: 'Clear 4 lines with a single piece.' },
  { id: 'lines_100',     icon: '📏', name: 'Centurion',          desc: 'Clear 100 lines in total.' },
  { id: 'lines_500',     icon: '🏗️', name: 'Architect',          desc: 'Clear 500 lines in total.' },
  { id: 'score_10k',     icon: '⭐', name: 'High Scorer',        desc: 'Score 10,000 points in one game.' },
  { id: 'score_50k',     icon: '🌟', name: 'Score Legend',       desc: 'Score 50,000 points in one game.' },
  { id: 'combo_10',      icon: '🔥', name: 'Unstoppable',        desc: '10 consecutive line clears (combo ×10).' },
  { id: 'combo_5',       icon: '⚡', name: 'Chain Reaction',     desc: 'Reach a combo of ×5.' },
  { id: 'sand_victory',  icon: '🏜️', name: 'Desert King',        desc: 'Win a Sand Tetris game (10 clears).' },
  { id: 'sand_boom',     icon: '🧨', name: 'Demolition',         desc: 'Detonate an explosive in Sand Tetris.' },
  { id: 'survive_180',   icon: '🛡️', name: 'Survivor',           desc: 'Survive 3 minutes in Survival.' },
  { id: 'time_15k',      icon: '⏱️', name: 'Against the Clock',  desc: 'Score 15,000 in Time Attack.' },
  { id: 'level_10',      icon: '🚀', name: 'Velocity',           desc: 'Reach level 10 in any match.' },
  { id: 'player_5',      icon: '🎖️', name: 'Veteran',            desc: 'Reach player level 5.' },
  { id: 'all_modes',     icon: '🧭', name: 'Explorer',           desc: 'Play every game mode.' },
  { id: 'versus_match',  icon: '⚔️', name: 'Rivals',             desc: 'Play a 2-player Versus match.' },
  { id: 'games_25',     icon: '🏆', name: 'Dedicated',          desc: 'Play 25 games.' }
];

const RANKS = ['Rookie Stacker', 'Block Cadet', 'Line Runner', 'Combo Pilot', 'Neon Architect', 'Grid Master', 'Tetra Legend', 'Nova Overlord'];

const Progress = {
  xpForLevel(lv) { return 100 + (lv - 1) * 80; },
  rank(lv) { return RANKS[Math.min(RANKS.length - 1, Math.floor((lv - 1) / 3))]; },
  effectUnlocked(id) { return Storage.data.profile.level >= EFFECT_UNLOCKS[id].unlock; },
  themeUnlocked(id) { return Storage.data.profile.level >= THEMES[id].unlock; },

  isUnlocked(id) { return !!Storage.data.achievements[id]; },
  unlock(id) {
    if (this.isUnlocked(id)) return false;
    const a = ACHIEVEMENTS.find(x => x.id === id);
    if (!a) return false;
    Storage.data.achievements[id] = Date.now();
    Storage.save();
    UI.toast(a.icon, 'ACHIEVEMENT UNLOCKED', a.name, a.desc);
    AudioFX.play('achievement');
    return true;
  },

  /* Checks that can fire during a match */
  liveCheck(game) {
    const s = Storage.data.stats;
    const r = game.result();
    if (r.tetrises > 0) this.unlock('first_tetris');
    if (r.maxCombo >= 5) this.unlock('combo_5');
    if (r.maxCombo >= 10) this.unlock('combo_10');
    if (r.score >= 10000) this.unlock('score_10k');
    if (r.score >= 50000) this.unlock('score_50k');
    if (r.level >= 10) this.unlock('level_10');
    if (r.victory) this.unlock('sand_victory');
    if (s.totalLines + r.lines >= 100) this.unlock('lines_100');
    if (s.totalLines + r.lines >= 500) this.unlock('lines_500');
    if (r.mode === 'survival' && r.time >= 180) this.unlock('survive_180');
    if (r.mode === 'timeattack' && r.score >= 15000) this.unlock('time_15k');
  },

  /* Adds XP, handles level-ups, returns what was unlocked. Saves. */
  addXp(xp) {
    const d = Storage.data;
    const levelBefore = d.profile.level;
    d.profile.xp += xp;
    while (d.profile.xp >= this.xpForLevel(d.profile.level)) {
      d.profile.xp -= this.xpForLevel(d.profile.level);
      d.profile.level++;
    }
    const levelAfter = d.profile.level;
    const unlocks = [];
    for (const id in THEMES) if (THEMES[id].unlock > levelBefore && THEMES[id].unlock <= levelAfter) unlocks.push(`Theme: ${THEMES[id].name}`);
    for (const id in EFFECT_UNLOCKS) if (EFFECT_UNLOCKS[id].unlock > levelBefore && EFFECT_UNLOCKS[id].unlock <= levelAfter) unlocks.push(`Effect: ${EFFECT_UNLOCKS[id].name}`);
    if (levelAfter >= 5) this.unlock('player_5');
    Storage.save();
    return { xp, levelBefore, levelAfter, unlocks };
  },

  /* Called once at the end of every match. Returns a summary for the game-over screen. */
  finishMatch(r) {
    const d = Storage.data, s = d.stats, pm = s.perMode[r.mode];
    r.score = Math.floor(r.score);
    const newRecords = [];

    // --- records & stats ---
    const isSurvival = r.mode === 'survival';
    if (pm.games > 0 && (isSurvival ? r.time > pm.bestTime : r.score > pm.best)) newRecords.push(`New ${MODE_NAMES[r.mode]} record!`);
    if (r.score > s.highScore && s.gamesPlayed > 0) newRecords.push('New all-time high score!');
    if (r.maxCombo > s.bestCombo && r.maxCombo > 1) newRecords.push(`Best combo ever: ×${r.maxCombo}`);
    if (isSurvival && r.time > s.longestSurvival && s.longestSurvival > 0) newRecords.push('Longest survival time!');

    s.gamesPlayed++;
    s.totalLines += r.lines;
    s.totalScore += r.score;
    s.totalTime += r.time;
    s.highScore = Math.max(s.highScore, r.score);
    s.highestLevel = Math.max(s.highestLevel, r.level);
    s.bestCombo = Math.max(s.bestCombo, r.maxCombo);
    s.tetrises += r.tetrises;
    if (r.mode === 'sand') { s.sandClears += r.sandClears; if (r.victory) s.sandWins++; }
    if (isSurvival) s.longestSurvival = Math.max(s.longestSurvival, r.time);
    pm.games++;
    pm.best = Math.max(pm.best, r.score);
    pm.bestLines = Math.max(pm.bestLines, r.lines);
    pm.bestTime = Math.max(pm.bestTime, r.time);

    // leaderboard (top 10 per mode)
    const entry = { score: r.score, lines: r.lines, level: r.level, time: Math.floor(r.time), combo: r.maxCombo, date: Date.now(), victory: !!r.victory };
    const list = d.records[r.mode];
    list.push(entry);
    list.sort(isSurvival ? (a, b) => b.time - a.time || b.score - a.score : (a, b) => b.score - a.score);
    list.length = Math.min(list.length, 10);
    const rank = list.indexOf(entry);
    if (rank >= 0 && list.length > 1) newRecords.push(`Leaderboard rank #${rank + 1}`);

    // --- XP ---
    const { xp, levelBefore, levelAfter, unlocks } =
      this.addXp(Math.round(15 + r.score / 120 + r.lines * 4 + r.time / 6 + (r.victory ? 150 : 0)));

    // --- achievements ---
    const before = Object.keys(d.achievements).length;
    this.unlock('first_game');
    this.liveCheck({ result: () => ({ ...r, lines: 0 }) }); // totals already include this match
    if (s.totalLines >= 100) this.unlock('lines_100');
    if (s.totalLines >= 500) this.unlock('lines_500');
    if (d.profile.level >= 5) this.unlock('player_5');
    if (s.gamesPlayed >= 25) this.unlock('games_25');
    if (MODES.every(m => s.perMode[m].games > 0)) this.unlock('all_modes');
    const newAch = Object.keys(d.achievements).length - before;

    return { xp, levelBefore, levelAfter, newRecords, unlocks, newAch, rank };
  }
};
