/* ============================================================
   Main controller — screens, game session, input, HUD, settings
   ============================================================ */
const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const fmtTime = s => { s = Math.max(0, Math.floor(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const fmtNum = n => Math.floor(n).toLocaleString('en-US');

/* ===================== UI helpers ===================== */
const UI = {
  current: 'menu',

  show(name) {
    const from = $(`#screen-${this.current}`), to = $(`#screen-${name}`);
    if (!to || from === to) return;
    from.classList.add('leaving'); from.classList.remove('active');
    setTimeout(() => from.classList.remove('leaving'), 450);
    to.classList.add('active');
    this.current = name;
    document.body.classList.toggle('in-game', name === 'game' || name === 'versus');
    if (name === 'menu') this.refreshMenu();
    if (name === 'modes') this.refreshModes();
    if (name === 'records') this.renderRecords(this.recTab || 'classic');
    if (name === 'stats') this.renderStats();
    if (name === 'settings') this.renderSettings();
  },

  toast(icon, small, title, desc) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = `<div class="t-icon">${icon}</div><div><small>${small}</small><b>${title}</b>${desc ? `<em>${desc}</em>` : ''}</div>`;
    $('#toasts').appendChild(el);
    setTimeout(() => el.remove(), 4200);
  },

  levelUp(level, unlockText) {
    const el = $('#levelup');
    $('#lu-level').textContent = level;
    $('#lu-unlock').textContent = unlockText || '';
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    AudioFX.play('levelup');
  },

  refreshMenu() {
    const d = Storage.data, lv = d.profile.level, need = Progress.xpForLevel(lv);
    $('#pc-level').textContent = lv;
    $('#pc-rank').textContent = Progress.rank(lv);
    $('#pc-xp').textContent = `${d.profile.xp} / ${need} XP`;
    $('#pc-xp-fill').style.width = (d.profile.xp / need * 100) + '%';
    $('#pc-best').textContent = fmtNum(d.stats.highScore);
    $('#pc-ach').textContent = `${Object.keys(d.achievements).length}/${ACHIEVEMENTS.length}`;
    $('#play-mode-label').textContent = MODE_NAMES[d.settings.lastMode] || 'CLASSIC';
  },

  refreshModes() {
    const pm = Storage.data.stats.perMode;
    $$('[data-best]').forEach(el => {
      const m = el.dataset.best;
      if (m === 'versus') { el.textContent = (Storage.data.stats.versus || {}).games || 0; return; }
      el.textContent = m === 'survival' ? fmtTime(pm[m].bestTime) : fmtNum(pm[m].best);
    });
  },

  renderRecords(mode) {
    this.recTab = mode;
    $$('#records-tabs .tab').forEach(t => t.classList.toggle('active', t.dataset.rec === mode));
    const list = Storage.data.records[mode];
    const table = $('#records-table');
    const surv = mode === 'survival';
    const linesLabel = mode === 'sand' ? 'CLEARS' : 'LINES';
    let html = `<tr><th>#</th>${surv ? '<th>TIME</th><th>SCORE</th>' : '<th>SCORE</th><th>TIME</th>'}<th>${linesLabel}</th><th>LEVEL</th><th>COMBO</th><th>DATE</th></tr>`;
    if (!list.length) html += `<tr><td colspan="7" class="empty">No records yet — go set one!</td></tr>`;
    list.forEach((r, i) => {
      const date = new Date(r.date).toLocaleDateString();
      const sc = `<td class="score">${fmtNum(r.score)}${r.victory ? ' 🏆' : ''}</td>`;
      const tm = surv ? `<td class="score">${fmtTime(r.time)}</td>` : `<td>${fmtTime(r.time)}</td>`;
      html += `<tr class="r${i + 1}" style="animation-delay:${i * 0.04}s"><td class="rank">${i + 1}</td>${surv ? tm + `<td>${fmtNum(r.score)}</td>` : sc + tm}<td>${r.lines}</td><td>${r.level}</td><td>×${r.combo}</td><td>${date}</td></tr>`;
    });
    table.innerHTML = html;
  },

  renderStats() {
    const d = Storage.data, s = d.stats;
    const cards = [
      ['HIGHEST SCORE', fmtNum(s.highScore)],
      ['GAMES PLAYED', s.gamesPlayed],
      ['TOTAL LINES', fmtNum(s.totalLines)],
      ['HIGHEST LEVEL', s.highestLevel],
      ['LONGEST SURVIVAL', fmtTime(s.longestSurvival)],
      ['BEST COMBO', '×' + s.bestCombo],
      ['TETRISES', s.tetrises],
      ['SAND CLEARS', s.sandClears, `${s.sandWins} victories`],
      ['TOTAL PLAY TIME', fmtTime(s.totalTime)],
      ['TOTAL SCORE', fmtNum(s.totalScore)],
      ['PLAYER LEVEL', d.profile.level, Progress.rank(d.profile.level)],
      ['VERSUS MATCHES', (s.versus || {}).games || 0, `P1 ${(s.versus || {}).p1 || 0} · P2 ${(s.versus || {}).p2 || 0} wins`]
    ];
    $('#stats-grid').innerHTML = cards.map(([k, v, e], i) => `<div class="stat-card" style="animation-delay:${i * 0.03}s"><small>${k}</small><b>${v}</b>${e ? `<em>${e}</em>` : ''}</div>`).join('');
    $('#stats-modes').innerHTML = MODES.map(m => {
      const p = s.perMode[m];
      const main = m === 'survival' ? fmtTime(p.bestTime) : fmtNum(p.best);
      const sub = m === 'survival' ? `best score ${fmtNum(p.best)}` : `${m === 'sand' ? 'clears' : 'lines'} ${p.bestLines}`;
      return `<div class="stat-card"><small>${MODE_NAMES[m]}</small><b>${main}</b><em>${p.games} games · ${sub}</em></div>`;
    }).join('');
    const got = Object.keys(d.achievements).length;
    $('#ach-count').textContent = `${got}/${ACHIEVEMENTS.length}`;
    $('#ach-grid').innerHTML = ACHIEVEMENTS.map(a => {
      const t = d.achievements[a.id];
      return `<div class="ach ${t ? 'unlocked' : ''}"><div class="ach-icon">${t ? a.icon : '🔒'}</div><div><b>${a.name}</b><small>${a.desc}</small></div></div>`;
    }).join('');
    const lv = d.profile.level;
    const themeItems = Object.entries(THEMES).map(([id, t]) =>
      `<div class="unlock ${lv >= t.unlock ? '' : 'locked'}"><div class="swatch">${Object.values(t.pieces).slice(0, 5).map(c => `<i style="background:${c}"></i>`).join('')}</div><div><b>${t.name}</b><br><small>${lv >= t.unlock ? 'Unlocked' : 'Player level ' + t.unlock}</small></div></div>`);
    const fxItems = Object.entries(EFFECT_UNLOCKS).map(([id, e]) =>
      `<div class="unlock ${lv >= e.unlock ? '' : 'locked'}"><div class="ach-icon">✨</div><div><b>${e.name}</b><br><small>${lv >= e.unlock ? 'Unlocked' : 'Player level ' + e.unlock}</small></div></div>`);
    $('#unlock-grid').innerHTML = themeItems.concat(fxItems).join('');
  },

  renderSettings() {
    const st = Storage.data.settings, lv = Storage.data.profile.level;
    $('#set-music-on').checked = st.musicOn;
    $('#set-music').value = Math.round(st.music * 100); $('#val-music').textContent = Math.round(st.music * 100) + '%';
    $('#set-sfx').value = Math.round(st.sfx * 100); $('#val-sfx').textContent = Math.round(st.sfx * 100) + '%';
    $('#set-anim').value = st.animations;
    $('#set-ghost').checked = st.ghost;
    $('#set-shake').checked = st.shake;
    $('#set-particles').checked = st.particles;
    for (const id of ['trail', 'rainbow']) {
      const ok = Progress.effectUnlocked(id);
      const box = $(`#set-${id}`);
      box.checked = st[id] && ok; box.disabled = !ok;
      $(`#row-${id}`).classList.toggle('locked', !ok);
      $(`[data-lock="${id}"]`).textContent = ok ? '' : `🔒 LVL ${EFFECT_UNLOCKS[id].unlock}`;
    }
    $('#theme-picker').innerHTML = Object.entries(THEMES).map(([id, t]) => {
      const locked = lv < t.unlock;
      return `<button class="theme-opt ${st.theme === id ? 'active' : ''} ${locked ? 'locked' : ''}" data-theme="${id}">${t.name}
        <div class="swatch">${Object.values(t.pieces).map(c => `<i style="background:${c}"></i>`).join('')}</div>
        <small>${locked ? '🔒 Unlocks at level ' + t.unlock : st.theme === id ? '✔ Active' : 'Click to apply'}</small></button>`;
    }).join('');
  }
};

/* ===================== Game session ===================== */
const Session = {
  game: null, mode: 'classic', state: 'idle', // idle | countdown | running | paused | over
  boardCanvas: null, ctx: null, holdCtx: null, nextCtx: null,
  W: 0, H: 0, shownScore: 0, cdTimer: 0, cdStep: 0,
  input: { left: false, right: false, dir: 0, das: 0, arr: 0 },
  hudCache: {},

  init() {
    this.boardCanvas = $('#board-canvas');
    this.ctx = this.boardCanvas.getContext('2d');
    this.holdCanvas = $('#hold-canvas'); this.holdCtx = this.holdCanvas.getContext('2d');
    this.nextCanvas = $('#next-canvas'); this.nextCtx = this.nextCanvas.getContext('2d');
    window.addEventListener('resize', () => this.layout());
  },

  layout() {
    if (!this.game) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const sideW = $('.side-left').offsetWidth + $('.side-right').offsetWidth + 44 + 24;
    const availH = window.innerHeight - 24 - 26 - 8;
    const availW = window.innerWidth - sideW;
    let cell = Math.floor(Math.min(availH / VISIBLE, availW / COLS));
    cell = Math.max(12, Math.min(42, cell));
    if (this.mode === 'sand') cell = Math.max(12, Math.floor(cell / 3) * 3); // keeps grains near-integer pixels
    this.game.cell = cell;
    this.W = COLS * cell; this.H = VISIBLE * cell;
    const bc = this.boardCanvas;
    bc.width = this.W * dpr; bc.height = this.H * dpr;
    bc.style.width = this.W + 'px'; bc.style.height = this.H + 'px';
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const [cv, cx] of [[this.holdCanvas, this.holdCtx], [this.nextCanvas, this.nextCtx]]) {
      cv.width = cv.clientWidth * dpr; cv.height = cv.clientHeight * dpr;
      cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    $('.side-left').style.height = $('.side-right').style.height = '';
  },

  start(mode) {
    AudioFX.init();
    this.mode = mode;
    Storage.data.settings.lastMode = mode; Storage.save();
    let game = null;
    // hooks ignore late callbacks from a game that was already abandoned
    const hooks = {
      onGameOver: r => { if (this.game === game) this.onGameOver(r); },
      onEvent: (n, d) => { if (this.game === game) this.onEvent(n, d); }
    };
    game = mode === 'sand' ? new SandGame(hooks) : new ClassicGame(mode, hooks);
    this.game = game;
    this.shownScore = 0; this.hudCache = {};
    this.input = { left: false, right: false, dir: 0, das: 0, arr: 0 };
    $('#overlay-gameover').classList.remove('show');
    $('#overlay-pause').classList.remove('show');
    UI.show('game');
    // HUD labels & mode panel
    $('#mode-tag').textContent = MODE_NAMES[mode];
    $('#hud-lines-label').textContent = mode === 'sand' ? 'CLEARS' : 'LINES';
    $('#timer-bar').classList.toggle('show', mode === 'timeattack');
    this.buildModePanel();
    requestAnimationFrame(() => this.layout());
    this.layout();
    AudioFX.setIntensity(0);
    this.beginCountdown();
  },

  buildModePanel() {
    const p = $('#mode-panel');
    const m = this.mode;
    if (m === 'classic') p.innerHTML = `<h4>NEXT LEVEL</h4><div class="xp-bar"><div class="xp-fill" id="mp-fill"></div></div><div id="mp-text" style="margin-top:6px">10 lines to go</div>`;
    else if (m === 'timeattack') p.innerHTML = `<h4>TIME LEFT</h4><div class="big" id="mp-big">2:00</div><div style="margin-top:6px">Line bonus: +1s · +3s · +5s · +8s</div>`;
    else if (m === 'survival') p.innerHTML = `<h4>SURVIVED</h4><div class="big" id="mp-big">0:00</div><div id="mp-text" style="margin-top:6px"></div>`;
    else p.innerHTML = `<h4>VICTORY</h4><div class="big" id="mp-big">0 / ${SAND_VICTORY}</div>
      <div class="legend"><div><i class="pt pt-sand"></i>Sand</div><div><i class="pt pt-heavy"></i>Heavy — sinks</div><div><i class="pt pt-ice"></i>Ice — rigid, melts</div><div><i class="pt pt-bomb"></i>Explosive</div></div>
      <div style="margin-top:8px;font-size:13px">Connect one colour wall-to-wall!</div>`;
  },

  beginCountdown() {
    this.state = 'countdown'; this.cdTimer = 0; this.cdStep = -1;
  },

  tickCountdown(dt) {
    const reduced = Storage.data.settings.animations === 'reduced';
    const stepLen = reduced ? 0.35 : 0.6;
    this.cdTimer += dt;
    const step = Math.floor(this.cdTimer / stepLen);
    if (step !== this.cdStep) {
      this.cdStep = step;
      const labels = ['3', '2', '1', 'GO!'];
      if (step < 4) {
        $('#countdown').innerHTML = `<div class="cd">${labels[step]}</div>`;
        AudioFX.play('count', step === 3);
      } else {
        $('#countdown').innerHTML = '';
        this.state = 'running';
      }
    }
  },

  pause() {
    if (this.state !== 'running' || !this.game || this.game.state === 'over') return;
    this.state = 'paused';
    $('#btn-pause-music').textContent = `♫ MUSIC: ${Storage.data.settings.musicOn ? 'ON' : 'OFF'}`;
    $('#overlay-pause').classList.add('show');
    AudioFX.duck(true);
    AudioFX.play('click');
  },
  resume() {
    if (this.state !== 'paused') return;
    $('#overlay-pause').classList.remove('show');
    AudioFX.duck(false);
    this.beginCountdown();
  },
  quit() {
    this.state = 'idle'; this.game = null;
    $('#overlay-pause').classList.remove('show');
    $('#overlay-gameover').classList.remove('show');
    $('#countdown').innerHTML = '';
    AudioFX.duck(false); AudioFX.setIntensity(0);
    UI.show('menu');
  },

  onEvent(name, data) {
    if (!this.game) return;
    if (name === 'combo') {
      const el = $('#combo-pop');
      el.textContent = (this.mode === 'sand' ? 'CHAIN ×' : 'COMBO ×') + data;
      el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    }
    if (name === 'levelup') AudioFX.setIntensity((data - 1) / 12);
    if (name === 'explode') Progress.unlock('sand_boom');
    Progress.liveCheck(this.game);
  },

  onGameOver(result) {
    if (this.state === 'over') return;
    this.state = 'over';
    const prevXp = Storage.data.profile.xp, prevLevel = Storage.data.profile.level;
    const sum = Progress.finishMatch(result);
    const m = result.mode;

    $('#go-title').textContent = result.victory ? 'VICTORY!' : (result.reason === 'TIME UP' ? "TIME'S UP!" : 'GAME OVER');
    $('#go-mode').textContent = MODE_NAMES[m];
    $('#go-level').textContent = result.level;
    $('#go-lines-label').textContent = m === 'sand' ? 'CLEARS' : 'LINES';
    $('#go-lines').textContent = result.lines;
    $('#go-time').textContent = fmtTime(result.time);
    $('#go-combo').textContent = '×' + result.maxCombo;
    $('#go-xp').textContent = '+' + sum.xp;
    // records & unlocks list
    const items = sum.newRecords.map(t => `<div>★ ${t}</div>`)
      .concat(sum.unlocks.map(t => `<div class="ach">🔓 Unlocked ${t}</div>`))
      .concat(sum.newAch ? [`<div class="ach">🏅 ${sum.newAch} achievement${sum.newAch > 1 ? 's' : ''} unlocked</div>`] : []);
    $('#go-records').innerHTML = items.map((h, i) => h.replace('<div', `<div style="animation-delay:${0.6 + i * 0.15}s"`)).join('');

    // animated score count-up
    const target = Math.floor(result.score), t0 = performance.now();
    const scoreEl = $('#go-score');
    const anim = now => {
      const k = Math.min(1, (now - t0) / 1000), e = 1 - Math.pow(1 - k, 3);
      scoreEl.textContent = fmtNum(target * e);
      if (k < 1) requestAnimationFrame(anim);
    };
    requestAnimationFrame(anim);

    // XP bar animation (with level-up)
    const fill = $('#go-xp-fill');
    fill.style.transition = 'none';
    fill.style.width = (prevXp / Progress.xpForLevel(prevLevel) * 100) + '%';
    $('#go-plevel').textContent = 'LVL ' + prevLevel;
    void fill.offsetWidth;
    fill.style.transition = '';
    setTimeout(() => {
      if (sum.levelAfter > sum.levelBefore) {
        fill.style.width = '100%';
        setTimeout(() => {
          UI.levelUp(sum.levelAfter, sum.unlocks.join(' · '));
          fill.style.transition = 'none'; fill.style.width = '0%'; void fill.offsetWidth; fill.style.transition = '';
          $('#go-plevel').textContent = 'LVL ' + sum.levelAfter;
          fill.style.width = (Storage.data.profile.xp / Progress.xpForLevel(sum.levelAfter) * 100) + '%';
        }, 900);
      } else {
        fill.style.width = (Storage.data.profile.xp / Progress.xpForLevel(sum.levelAfter) * 100) + '%';
      }
    }, 500);

    $('#overlay-gameover').classList.add('show');
    AudioFX.setIntensity(0);
  },

  /* ---------------- input ---------------- */
  keyDown(e) {
    const k = e.code;
    if (this.state === 'paused') {
      if (k === 'KeyP' || k === 'Escape') { e.preventDefault(); this.resume(); }
      return;
    }
    if (this.state === 'over') {
      if (k === 'Enter') this.start(this.mode);
      return;
    }
    if (k === 'KeyP' || k === 'Escape') { e.preventDefault(); this.pause(); return; }
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(k)) e.preventDefault();
    if (this.state !== 'running' || !this.game) {
      // remember held directions during countdown
      if (k === 'ArrowLeft') this.input.left = true;
      if (k === 'ArrowRight') this.input.right = true;
      return;
    }
    if (e.repeat) return;
    const g = this.game, inp = this.input;
    switch (k) {
      case 'ArrowLeft': inp.left = true; inp.dir = -1; inp.das = 0; inp.arr = 0; g.move(-1); break;
      case 'ArrowRight': inp.right = true; inp.dir = 1; inp.das = 0; inp.arr = 0; g.move(1); break;
      case 'ArrowDown': g.softDropping = true; break;
      case 'ArrowUp': case 'KeyX': g.rotate(1); break;
      case 'KeyZ': g.rotate(-1); break;
      case 'Space': g.hardDrop(); break;
      case 'KeyC': case 'ShiftLeft': case 'ShiftRight': g.hold(); break;
    }
  },
  keyUp(e) {
    const inp = this.input;
    if (e.code === 'ArrowLeft') { inp.left = false; inp.dir = inp.right ? 1 : 0; inp.das = 0; }
    if (e.code === 'ArrowRight') { inp.right = false; inp.dir = inp.left ? -1 : 0; inp.das = 0; }
    if (e.code === 'ArrowDown' && this.game) this.game.softDropping = false;
  },
  updateInput(dt) {
    const inp = this.input, g = this.game;
    if (!inp.dir) { if (inp.left) inp.dir = -1; else if (inp.right) inp.dir = 1; else return; }
    const { das, arr } = g.dasConfig;
    inp.das += dt;
    if (inp.das >= das) {
      inp.arr += dt;
      let n = 0;
      while (inp.arr >= arr && n++ < 10) { inp.arr -= arr; if (!g.move(inp.dir)) { inp.arr = 0; break; } }
    }
  },

  /* ---------------- per-frame ---------------- */
  frame(dt) {
    if (!this.game || UI.current !== 'game') return;
    if (this.state === 'countdown') this.tickCountdown(dt);
    else if (this.state === 'running' || this.state === 'over') {
      if (this.state === 'running') this.updateInput(dt);
      this.game.update(dt);
    }
    if (!this.game) return;
    this.game.render(this.ctx, this.W, this.H);
    this.game.renderHold(this.holdCtx, this.holdCanvas.clientWidth, this.holdCanvas.clientHeight);
    this.game.renderNext(this.nextCtx, this.nextCanvas.clientWidth, this.nextCanvas.clientHeight);
    this.updateHud(dt);
  },

  setHud(id, val, bump) {
    if (this.hudCache[id] === val) return;
    this.hudCache[id] = val;
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = val;
    if (bump) { el.classList.add('bump'); setTimeout(() => el.classList.remove('bump'), 160); }
  },

  updateHud(dt) {
    const h = this.game.hud();
    this.shownScore += (h.score - this.shownScore) * Math.min(1, dt * 10);
    if (Math.abs(h.score - this.shownScore) < 1) this.shownScore = h.score;
    this.setHud('hud-score', fmtNum(this.shownScore));
    this.setHud('hud-level', h.level, true);
    this.setHud('hud-lines', h.lines, true);
    this.setHud('hud-speed', h.speed);
    this.setHud('hud-time', fmtTime(h.time));
    this.setHud('hud-combo', '×' + h.combo, true);
    if (this.mode === 'classic') {
      const into = h.lines % 10;
      const f = $('#mp-fill'); if (f) f.style.width = (into * 10) + '%';
      this.setHud('mp-text', `${10 - into} line${10 - into === 1 ? '' : 's'} to level ${h.level + 1}`);
    } else if (this.mode === 'timeattack') {
      this.setHud('mp-big', fmtTime(Math.ceil(h.timeLeft)));
      this.setHud('timer-text', fmtTime(Math.ceil(h.timeLeft)));
      $('#timer-fill').style.width = Math.min(100, h.timeLeft / h.timeMax * 100) + '%';
      $('#timer-bar').classList.toggle('low', h.timeLeft <= 15);
    } else if (this.mode === 'survival') {
      this.setHud('mp-big', fmtTime(h.time));
      const nextSpeed = 30 - (h.time % 30);
      this.setHud('mp-text', h.level >= 20 ? 'MAX SPEED!' : `Speed up in ${Math.ceil(nextSpeed)}s`);
    } else {
      this.setHud('mp-big', h.victory ? `🏆 ${h.clears} — WON!` : `${h.clears} / ${SAND_VICTORY}`);
    }
  }
};

/* ===================== Settings binding ===================== */
function applySettings() {
  const st = Storage.data.settings;
  if (!Progress.themeUnlocked(st.theme)) st.theme = 'neon';
  Theme.apply(st.theme);
  document.body.classList.toggle('reduced-motion', st.animations === 'reduced');
  AudioFX.setVolumes(st.sfx, st.music, st.musicOn);
}

function bindSettings() {
  const st = () => Storage.data.settings;
  const save = () => { Storage.save(); applySettings(); };
  $('#set-music-on').addEventListener('change', e => { st().musicOn = e.target.checked; save(); });
  $('#set-music').addEventListener('input', e => { st().music = e.target.value / 100; $('#val-music').textContent = e.target.value + '%'; save(); });
  $('#set-sfx').addEventListener('input', e => { st().sfx = e.target.value / 100; $('#val-sfx').textContent = e.target.value + '%'; save(); });
  $('#set-sfx').addEventListener('change', () => AudioFX.play('rotate'));
  $('#set-anim').addEventListener('change', e => { st().animations = e.target.value; save(); });
  for (const id of ['ghost', 'shake', 'particles', 'trail', 'rainbow']) $(`#set-${id}`).addEventListener('change', e => { st()[id] = e.target.checked; save(); });
  $('#theme-picker').addEventListener('click', e => {
    const b = e.target.closest('.theme-opt');
    if (!b || b.classList.contains('locked')) { if (b) AudioFX.play('warn'); return; }
    st().theme = b.dataset.theme; save(); UI.renderSettings(); AudioFX.play('click');
  });
  $('#btn-reset').addEventListener('click', () => $('#confirm').classList.add('show'));
  $('#confirm-no').addEventListener('click', () => $('#confirm').classList.remove('show'));
  $('#confirm-yes').addEventListener('click', () => {
    Storage.reset(); applySettings(); UI.renderSettings();
    $('#confirm').classList.remove('show');
    UI.toast('🗑️', 'DATA', 'Progress reset', 'All records and statistics were cleared.');
  });
}

function toggleMusic() {
  const st = Storage.data.settings;
  st.musicOn = !st.musicOn; Storage.save(); applySettings();
  UI.toast('♫', 'AUDIO', `Music ${st.musicOn ? 'on' : 'off'}`);
  return st.musicOn;
}

const startMode = m => (m === 'versus' ? Versus.start() : Session.start(m));

/* ===================== Boot ===================== */
function boot() {
  Storage.load();
  applySettings();
  Background.init();
  Session.init();
  Versus.init();
  bindSettings();
  UI.refreshMenu();

  // navigation
  document.addEventListener('click', e => {
    const go = e.target.closest('[data-goto]');
    if (go) { AudioFX.play('click'); UI.show(go.dataset.goto); return; }
    const st = e.target.closest('[data-start]');
    if (st) { AudioFX.play('click'); startMode(st.dataset.start); return; }
    const card = e.target.closest('.mode-card');
    if (card && !e.target.closest('button')) { AudioFX.play('click'); startMode(card.dataset.mode); return; }
    const tab = e.target.closest('[data-rec]');
    if (tab) { AudioFX.play('click'); UI.renderRecords(tab.dataset.rec); }
  });
  $('[data-action="play"]').addEventListener('click', () => Session.start(Storage.data.settings.lastMode || 'classic'));
  $('#btn-pause').addEventListener('click', () => Session.pause());
  $('[data-action="versus"]').addEventListener('click', () => Versus.start());
  $('#btn-resume').addEventListener('click', () => Session.resume());
  $('#btn-restart').addEventListener('click', () => Session.start(Session.mode));
  $('#btn-quit').addEventListener('click', () => Session.quit());
  $('#btn-pause-music').addEventListener('click', e => { e.target.textContent = `♫ MUSIC: ${toggleMusic() ? 'ON' : 'OFF'}`; });
  $('#btn-go-restart').addEventListener('click', () => Session.start(Session.mode));
  $('#btn-go-menu').addEventListener('click', () => Session.quit());

  // hover sounds
  document.addEventListener('mouseover', e => {
    const b = e.target.closest('.btn, .tab, .btn-back, .theme-opt, .mode-card');
    if (b && b !== UI._lastHover) { UI._lastHover = b; AudioFX.play('hover'); }
    if (!b) UI._lastHover = null;
  });

  // first interaction unlocks audio (browser autoplay policy)
  const unlockAudio = () => { AudioFX.init(); applySettings(); if (Storage.data.settings.musicOn) AudioFX.startMusic(); };
  window.addEventListener('pointerdown', unlockAudio, { once: true });
  window.addEventListener('keydown', unlockAudio, { once: true });

  window.addEventListener('keydown', e => {
    if (e.code === 'KeyM' && !e.repeat) { toggleMusic(); return; }
    if (UI.current === 'game') { Session.keyDown(e); return; }
    if (UI.current === 'versus') { Versus.keyDown(e); return; }
    if (e.code === 'Enter' && UI.current === 'menu') Session.start(Storage.data.settings.lastMode || 'classic');
    if (e.code === 'Escape' && UI.current !== 'menu') UI.show('menu');
  });
  window.addEventListener('keyup', e => { if (UI.current === 'game') Session.keyUp(e); if (UI.current === 'versus') Versus.keyUp(e); });
  window.addEventListener('blur', () => { Session.pause(); Versus.pause(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { Session.pause(); Versus.pause(); } });

  // main loop
  let last = performance.now();
  const loop = now => {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    Background.frame(dt);
    Session.frame(dt);
    Versus.frame(dt);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);

  // debug/test hook
  window.TN = { Session, Versus, Storage, Progress, UI };
}

document.addEventListener('DOMContentLoaded', boot);
