/* ============================================================
   Versus — local 2-player mode on one screen.
   Player 1: W A S D   ·   Player 2: arrow keys.
   Clearing 2+ lines sends garbage rows to the opponent.
   ============================================================ */
const VS_KEYS = [
  { left: ['KeyA'], right: ['KeyD'], soft: ['KeyS'], cw: ['KeyW'], ccw: ['KeyQ'], hard: ['Space'], hold: ['KeyE', 'ShiftLeft'] },
  { left: ['ArrowLeft'], right: ['ArrowRight'], soft: ['ArrowDown'], cw: ['ArrowUp'], ccw: ['Slash', 'Numpad1'], hard: ['Enter', 'NumpadEnter', 'Numpad0'], hold: ['ShiftRight', 'Period'] }
];
const VS_NAMES = ['PLAYER 1', 'PLAYER 2'];

const Versus = {
  players: [], els: [], state: 'idle', tally: [0, 0], winner: null, decided: false, resultShown: false,
  cdTimer: 0, cdStep: -1,

  init() {
    const hints = [
      '<kbd>A</kbd><kbd>D</kbd> move · <kbd>S</kbd> drop · <kbd>W</kbd>/<kbd>Q</kbd> rotate · <kbd>Space</kbd> hard · <kbd>E</kbd> hold',
      '<kbd>←</kbd><kbd>→</kbd> move · <kbd>↓</kbd> drop · <kbd>↑</kbd>/<kbd>/</kbd> rotate · <kbd>Enter</kbd> hard · <kbd>R-Shift</kbd> hold'
    ];
    this.els = [0, 1].map(i => {
      const root = document.getElementById(`vs-p${i + 1}`);
      root.innerHTML = `
        <div class="vs-side">
          <div class="vs-name">${VS_NAMES[i]}<small>${i ? 'ARROWS' : 'W A S D'}</small></div>
          <div class="panel"><div class="panel-title">HOLD</div><canvas class="mini-canvas vs-hold"></canvas></div>
          <div class="panel"><div class="panel-title">NEXT</div><canvas class="mini-canvas vs-next"></canvas></div>
          <div class="panel stats-panel">
            <div class="stat-row"><span>SCORE</span><b class="hud-big" data-h="score">0</b></div>
            <div class="stat-row"><span>LINES</span><b data-h="lines">0</b></div>
            <div class="stat-row"><span>LEVEL</span><b data-h="level">1</b></div>
            <div class="stat-row"><span>SENT</span><b data-h="sent">0</b></div>
          </div>
        </div>
        <div class="vs-board-wrap">
          <div class="vs-keys">${hints[i]}</div>
          <div class="vs-board-row">
            <div class="garbage-meter"><div class="gm-fill"></div></div>
            <canvas class="vs-board"></canvas>
          </div>
          <div class="vs-banner"></div>
        </div>`;
      const q = s => root.querySelector(s);
      const board = q('.vs-board'), hold = q('.vs-hold'), next = q('.vs-next');
      return {
        root, board, hold, next, bctx: board.getContext('2d'), hctx: hold.getContext('2d'), nctx: next.getContext('2d'),
        meter: q('.gm-fill'), banner: q('.vs-banner'),
        hud: Object.fromEntries([...root.querySelectorAll('[data-h]')].map(el => [el.dataset.h, el]))
      };
    });
    window.addEventListener('resize', () => this.layout());
    document.getElementById('vs-btn-pause').addEventListener('click', () => this.pause());
    document.getElementById('vs-resume').addEventListener('click', () => this.resume());
    document.getElementById('vs-restart').addEventListener('click', () => this.start());
    document.getElementById('vs-quit').addEventListener('click', () => this.quit());
    document.getElementById('vs-rematch').addEventListener('click', () => this.start());
    document.getElementById('vs-menu').addEventListener('click', () => this.quit());
  },

  start() {
    AudioFX.init();
    document.getElementById('vs-pause').classList.remove('show');
    document.getElementById('vs-result').classList.remove('show');
    UI.show('versus');
    this.players = [0, 1].map(i => {
      let game = null;
      const hooks = {
        onGameOver: () => { if (this.players[i] && this.players[i].game === game) this.onPlayerDone(i); },
        onEvent: (n, d) => { if (this.players[i] && this.players[i].game === game) this.onEvent(i, n, d); }
      };
      game = new ClassicGame('versus', hooks);
      return { game, input: { left: false, right: false, dir: 0, das: 0, arr: 0 }, shown: 0, cache: {} };
    });
    this.els.forEach(e => { e.banner.className = 'vs-banner'; e.banner.textContent = ''; e.root.classList.remove('lost', 'won'); });
    this.winner = null; this.decided = false; this.resultShown = false;
    this.updateTally();
    requestAnimationFrame(() => this.layout());
    this.layout();
    AudioFX.setIntensity(0.3);
    this.beginCountdown();
  },

  layout() {
    if (!this.players.length) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const side = this.els[0].root.querySelector('.vs-side').offsetWidth || 140;
    const center = document.querySelector('.vs-center').offsetWidth || 70;
    const availW = (window.innerWidth - side * 2 - center - 24 * 2 - 40 - 30) / 2;
    const availH = window.innerHeight - 24 - 60;
    const cell = Math.max(10, Math.min(36, Math.floor(Math.min(availH / VISIBLE, availW / COLS))));
    this.W = COLS * cell; this.H = VISIBLE * cell;
    this.players.forEach((p, i) => {
      const e = this.els[i];
      p.game.cell = cell;
      e.board.width = this.W * dpr; e.board.height = this.H * dpr;
      e.board.style.width = this.W + 'px'; e.board.style.height = this.H + 'px';
      e.bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      e.root.querySelector('.garbage-meter').style.height = this.H + 'px';
      for (const [cv, cx] of [[e.hold, e.hctx], [e.next, e.nctx]]) {
        cv.width = cv.clientWidth * dpr; cv.height = cv.clientHeight * dpr;
        cx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    });
  },

  beginCountdown() { this.state = 'countdown'; this.cdTimer = 0; this.cdStep = -1; },

  tickCountdown(dt) {
    const stepLen = Storage.data.settings.animations === 'reduced' ? 0.35 : 0.6;
    this.cdTimer += dt;
    const step = Math.floor(this.cdTimer / stepLen);
    if (step === this.cdStep) return;
    this.cdStep = step;
    const el = document.getElementById('vs-countdown');
    if (step < 4) { el.innerHTML = `<div class="cd">${['3', '2', '1', 'FIGHT!'][step]}</div>`; AudioFX.play('count', step === 3); }
    else { el.innerHTML = ''; this.state = 'running'; }
  },

  pause() {
    if (this.state !== 'running' || this.decided) return;
    this.state = 'paused';
    document.getElementById('vs-pause').classList.add('show');
    AudioFX.duck(true); AudioFX.play('click');
  },
  resume() {
    if (this.state !== 'paused') return;
    document.getElementById('vs-pause').classList.remove('show');
    AudioFX.duck(false);
    this.beginCountdown();
  },
  quit() {
    this.state = 'idle'; this.players = [];
    document.getElementById('vs-pause').classList.remove('show');
    document.getElementById('vs-result').classList.remove('show');
    document.getElementById('vs-countdown').innerHTML = '';
    AudioFX.duck(false); AudioFX.setIntensity(0);
    UI.show('menu');
  },

  onEvent(i, name, d) {
    if (name === 'attack' && !this.decided) {
      const opp = this.players[1 - i].game;
      opp.pendingGarbage += d;
      opp.fx.shake(4);
      const m = this.els[1 - i].meter;
      m.classList.remove('hit'); void m.offsetWidth; m.classList.add('hit');
    }
    if (name === 'combo' || name === 'tetris') {
      const b = this.els[i].banner;
      b.textContent = name === 'tetris' ? 'TETRIS!' : `COMBO ×${d}`;
      b.className = 'vs-banner'; void b.offsetWidth; b.className = 'vs-banner pop';
    }
  },

  decide() {
    const over = this.players.map(p => p.game.state === 'over');
    if (!over[0] && !over[1]) return;
    this.decided = true;
    this.winner = over[0] && over[1] ? -1 : (over[0] ? 1 : 0);
    if (this.winner >= 0) this.tally[this.winner]++;
    this.updateTally();
    this.els.forEach((e, i) => {
      const won = i === this.winner;
      e.root.classList.add(won ? 'won' : 'lost');
      e.banner.textContent = this.winner < 0 ? 'DRAW' : (won ? 'WINNER!' : 'K.O.');
      e.banner.className = 'vs-banner final ' + (won ? 'win' : 'lose');
    });
    if (this.winner >= 0) {
      const g = this.players[this.winner].game;
      g.fx.burst(this.W / 2, this.H / 2, Theme.current.a3, 60, 500, { rainbow: true, life: 1.2 });
      g.fx.ring(this.W / 2, this.H / 2, Theme.current.a3, 260);
    }
  },

  onPlayerDone() {
    if (this.resultShown) return;
    this.resultShown = true;
    setTimeout(() => this.showResult(), 600);
  },

  showResult() {
    if (UI.current !== 'versus' || !this.players.length) return;
    this.state = 'over';
    this.resultAt = performance.now();
    const w = this.winner;
    const title = document.getElementById('vs-res-title');
    title.textContent = w < 0 ? 'DRAW!' : `${VS_NAMES[w]} WINS!`;
    title.className = 'glow-text ' + (w === 1 ? 'p2c' : w === 0 ? 'p1c' : '');
    document.getElementById('vs-res-grid').innerHTML = this.players.map((p, i) => {
      const r = p.game;
      return `<div class="vs-res-col ${i === w ? 'win' : ''}"><h4>${VS_NAMES[i]} ${i === w ? '🏆' : ''}</h4>
        <div><small>SCORE</small><b>${fmtNum(r.score)}</b></div>
        <div><small>LINES</small><b>${r.lines}</b></div>
        <div><small>ATTACK SENT</small><b>${r.attackSent}</b></div>
        <div><small>BEST COMBO</small><b>×${r.maxCombo}</b></div></div>`;
    }).join('');
    document.getElementById('vs-res-tally').textContent = `${this.tally[0]} : ${this.tally[1]}`;
    document.getElementById('vs-res-time').textContent = fmtTime(Math.max(this.players[0].game.time, this.players[1].game.time));

    // persistent versus statistics + shared XP
    const s = Storage.data.stats;
    s.versus = s.versus || { games: 0, p1: 0, p2: 0, draws: 0 };
    s.versus.games++;
    if (w === 0) s.versus.p1++; else if (w === 1) s.versus.p2++; else s.versus.draws++;
    const lines = this.players[0].game.lines + this.players[1].game.lines;
    const sum = Progress.addXp(Math.round(30 + lines * 2));
    document.getElementById('vs-res-xp').textContent = `+${sum.xp} XP`;
    Progress.unlock('first_game');
    Progress.unlock('versus_match');
    if (sum.levelAfter > sum.levelBefore) setTimeout(() => UI.levelUp(sum.levelAfter, sum.unlocks.join(' · ')), 700);
    document.getElementById('vs-result').classList.add('show');
    AudioFX.setIntensity(0);
  },

  updateTally() {
    document.getElementById('vs-tally-1').textContent = this.tally[0];
    document.getElementById('vs-tally-2').textContent = this.tally[1];
  },

  /* ---------------- input ---------------- */
  actionOf(code) {
    for (let i = 0; i < 2; i++) for (const a in VS_KEYS[i]) if (VS_KEYS[i][a].includes(code)) return [i, a];
    return null;
  },

  keyDown(e) {
    const k = e.code;
    // short guard so a player still mashing Enter/Space doesn't skip the result screen
    if (this.state === 'over') { if (performance.now() - this.resultAt < 1200) return; if (k === 'Enter' || k === 'Space') { e.preventDefault(); this.start(); } else if (k === 'Escape') this.quit(); return; }
    if (k === 'KeyP' || k === 'Escape') { e.preventDefault(); this.state === 'paused' ? this.resume() : this.pause(); return; }
    const act = this.actionOf(k);
    if (!act) return;
    e.preventDefault();
    const [i, a] = act, p = this.players[i];
    if (!p) return;
    const inp = p.input;
    if (a === 'left') inp.left = true;
    if (a === 'right') inp.right = true;
    if (this.state !== 'running' || this.decided || e.repeat) return;
    const g = p.game;
    switch (a) {
      case 'left': inp.dir = -1; inp.das = 0; inp.arr = 0; g.move(-1); break;
      case 'right': inp.dir = 1; inp.das = 0; inp.arr = 0; g.move(1); break;
      case 'soft': g.softDropping = true; break;
      case 'cw': g.rotate(1); break;
      case 'ccw': g.rotate(-1); break;
      case 'hard': g.hardDrop(); break;
      case 'hold': g.hold(); break;
    }
  },

  keyUp(e) {
    const act = this.actionOf(e.code);
    if (!act || !this.players[act[0]]) return;
    const [i, a] = act, p = this.players[i], inp = p.input;
    if (a === 'left') { inp.left = false; inp.dir = inp.right ? 1 : 0; inp.das = 0; }
    if (a === 'right') { inp.right = false; inp.dir = inp.left ? -1 : 0; inp.das = 0; }
    if (a === 'soft') p.game.softDropping = false;
  },

  updateInput(p, dt) {
    const inp = p.input, g = p.game;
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
    if (UI.current !== 'versus' || !this.players.length) return;
    if (this.state === 'countdown') this.tickCountdown(dt);
    else if (this.state === 'running' || this.state === 'over') {
      this.players.forEach((p, i) => {
        // the winner's board freezes once the match is decided
        if (this.decided && i === this.winner) { p.game.fx.update(dt); return; }
        if (!this.decided) this.updateInput(p, dt);
        p.game.update(dt);
      });
      if (!this.decided) this.decide();
    }
    this.players.forEach((p, i) => {
      const e = this.els[i], g = p.game;
      g.render(e.bctx, this.W, this.H);
      g.renderHold(e.hctx, e.hold.clientWidth, e.hold.clientHeight);
      g.renderNext(e.nctx, e.next.clientWidth, e.next.clientHeight);
      p.shown += (g.score - p.shown) * Math.min(1, dt * 10);
      if (Math.abs(g.score - p.shown) < 1) p.shown = g.score;
      const vals = { score: fmtNum(p.shown), lines: g.lines, level: g.level, sent: g.attackSent };
      for (const k in vals) if (p.cache[k] !== vals[k]) { p.cache[k] = vals[k]; e.hud[k].textContent = vals[k]; }
      const pct = Math.min(100, g.pendingGarbage / VISIBLE * 100) + '%';
      if (p.cache.meter !== pct) { p.cache.meter = pct; e.meter.style.height = pct; }
    });
  }
};
