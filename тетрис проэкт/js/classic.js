/* ============================================================
   ClassicGame — powers Classic, Time Attack and Survival modes
   ============================================================ */
const COLS = 10, ROWS = 22, HIDDEN = 2, VISIBLE = ROWS - HIDDEN;
const LOCK_DELAY = 0.5, MAX_LOCK_RESETS = 15;
const LINE_SCORES = [0, 100, 300, 500, 800];
const TIME_BONUS = [0, 1, 3, 5, 8];
const LINE_NAMES = ['', 'SINGLE', 'DOUBLE', 'TRIPLE', 'TETRIS!'];

function gravityInterval(level) {
  const l = Math.min(level, 20);
  return Math.max(1 / 60, Math.pow(0.8 - (l - 1) * 0.007, l - 1));
}

class ClassicGame {
  constructor(mode, hooks) {
    this.mode = mode;               // 'classic' | 'timeattack' | 'survival'
    this.hooks = hooks;
    this.fx = new FX();
    this.cell = 30;
    this.grid = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
    this.bag = new Bag();
    this.score = 0; this.lines = 0; this.level = 1; this.time = 0;
    this.streak = 0; this.maxCombo = 0; this.tetrises = 0; this.b2b = false;
    this.holdType = null; this.holdUsed = false;
    this.softDropping = false;
    this.state = 'playing';
    this.clearRows = []; this.clearTimer = 0;
    this.trails = [];
    this.timeLeft = mode === 'timeattack' ? 120 : 0;
    this.timeMax = 120;
    this.garbageTimer = 0;
    this.pendingGarbage = 0;   // versus: incoming lines waiting to rise
    this.attackSent = 0;       // versus: total lines sent to the opponent
    this.lastWarnSec = -1;
    this.dasConfig = { das: 0.15, arr: 0.04 };
    this.spawn();
  }

  /* ---------------- core helpers ---------------- */
  cellsOf(p, rot = p.rot, x = p.x, y = p.y) {
    const out = [];
    SHAPES[p.type][rot].forEach((row, r) => row.forEach((v, c) => { if (v) out.push([x + c, y + r]); }));
    return out;
  }
  collides(p, rot = p.rot, x = p.x, y = p.y) {
    for (const [cx, cy] of this.cellsOf(p, rot, x, y)) {
      if (cx < 0 || cx >= COLS || cy >= ROWS) return true;
      if (cy >= 0 && this.grid[cy][cx]) return true;
    }
    return false;
  }
  get interval() {
    return gravityInterval(this.level);
  }
  color(t) { return t === 'G' ? '#5a5f7a' : Theme.current.pieces[t]; }

  spawn(type) {
    type = type || this.bag.next();
    const p = { type, rot: 0, x: type === 'O' ? 4 : 3, y: 1 };
    if (this.collides(p)) { p.y = 0; if (this.collides(p)) { this.piece = p; return this.gameOver('BLOCK OUT'); } }
    this.piece = p;
    this.rx = p.x; this.ry = p.y;
    this.dropTimer = 0; this.lockTimer = 0; this.lockResets = 0; this.lowestY = p.y;
  }

  /* ---------------- player actions ---------------- */
  canAct() { return this.state === 'playing' && this.piece; }

  onGround() { return this.collides(this.piece, this.piece.rot, this.piece.x, this.piece.y + 1); }

  resetLock() {
    if (this.onGround() && this.lockResets < MAX_LOCK_RESETS) { this.lockTimer = 0; this.lockResets++; }
  }

  move(dir) {
    if (!this.canAct()) return false;
    const p = this.piece;
    if (this.collides(p, p.rot, p.x + dir, p.y)) return false;
    p.x += dir; this.resetLock();
    AudioFX.play('move');
    return true;
  }

  rotate(dir) {
    if (!this.canAct()) return false;
    const p = this.piece, to = (p.rot + (dir > 0 ? 1 : 3)) % 4;
    for (const [kx, ky] of getKicks(p.type, p.rot, to)) {
      if (!this.collides(p, to, p.x + kx, p.y + ky)) {
        p.rot = to; p.x += kx; p.y += ky;
        if (kx || ky) { this.rx = p.x; this.ry = p.y; }
        this.resetLock();
        AudioFX.play('rotate');
        return true;
      }
    }
    return false;
  }

  hardDrop() {
    if (!this.canAct()) return;
    const p = this.piece, startY = p.y;
    while (!this.collides(p, p.rot, p.x, p.y + 1)) p.y++;
    const dist = p.y - startY;
    this.addScore(dist * 2);
    const c = this.cell, color = this.color(p.type);
    if (Storage.data.settings.trail && Progress.effectUnlocked('trail') && dist > 0) {
      const cols = {};
      this.cellsOf(p).forEach(([x, y]) => { if (cols[x] === undefined || y < cols[x]) cols[x] = y; });
      for (const x in cols) this.trails.push({ x: +x, y0: startY + (cols[x] - p.y), y1: cols[x], color, life: 0 });
    }
    this.cellsOf(p).forEach(([x, y]) => this.fx.burst((x + 0.5) * c, (y - HIDDEN + 1) * c, color, 3, 160, { angle: -Math.PI / 2, spread: 2.2, life: 0.5 }));
    this.fx.shake(3 + Math.min(dist, 12) * 0.5);
    AudioFX.play('hard');
    this.ry = p.y;
    this.lock();
  }

  hold() {
    if (!this.canAct() || this.holdUsed) return;
    const cur = this.piece.type;
    AudioFX.play('hold');
    if (this.holdType) { const h = this.holdType; this.holdType = cur; this.spawn(h); }
    else { this.holdType = cur; this.spawn(); }
    this.holdUsed = true;
  }

  /* ---------------- locking & clearing ---------------- */
  lock() {
    const p = this.piece;
    let allHidden = true;
    for (const [x, y] of this.cellsOf(p)) {
      if (y >= 0) this.grid[y][x] = p.type;
      if (y >= HIDDEN) allHidden = false;
    }
    this.piece = null;
    if (allHidden) return this.gameOver('LOCK OUT');

    const full = [];
    for (let y = 0; y < ROWS; y++) if (this.grid[y].every(v => v)) full.push(y);

    if (!full.length) {
      AudioFX.play('lock');
      this.streak = 0;
      this.holdUsed = false;
      if (this.pendingGarbage > 0) { this.receiveGarbage(); if (this.state === 'over') return; }
      this.spawn();
      return;
    }

    // ---- scoring ----
    const n = full.length;
    let pts = LINE_SCORES[n] * this.level;
    let label = LINE_NAMES[n];
    if (n === 4) {
      if (this.b2b) { pts = Math.round(pts * 1.5); label = 'B2B TETRIS!'; }
      this.b2b = true; this.tetrises++;
      this.hooks.onEvent('tetris');
    } else this.b2b = false;
    this.streak++;
    this.maxCombo = Math.max(this.maxCombo, this.streak);
    if (this.streak > 1) pts += 50 * (this.streak - 1) * this.level;

    // perfect clear check
    const remaining = this.grid.filter((row, y) => !full.includes(y) && row.some(v => v)).length;
    if (remaining === 0) { pts += 2000 * this.level; label = 'PERFECT CLEAR!'; }

    this.addScore(pts);
    this.lines += n;

    // ---- effects ----
    const c = this.cell, midY = (full.reduce((a, b) => a + b, 0) / n - HIDDEN + 0.5) * c;
    const rainbow = Storage.data.settings.rainbow && Progress.effectUnlocked('rainbow');
    full.forEach(y => {
      for (let x = 0; x < COLS; x++) {
        this.fx.burst((x + 0.5) * c, (y - HIDDEN + 0.5) * c, this.color(this.grid[y][x]), n === 4 ? 6 : 4, n === 4 ? 420 : 280, { rainbow, square: true, size: 3.5 });
      }
    });
    this.fx.text(`+${pts}`, COLS * c / 2, midY - 26, Theme.current.a3, 20);
    this.fx.text(label, COLS * c / 2, midY, n === 4 ? Theme.current.a2 : Theme.current.a1, n === 4 ? 30 : 24, 1.3);
    if (n === 4) { this.fx.shake(14); this.fx.doFlash(0.35, Theme.current.a2); this.fx.ring(COLS * c / 2, midY, Theme.current.a2, 220); AudioFX.play('tetris'); }
    else { this.fx.shake(4 + n * 2); AudioFX.play('clear', n); }
    if (this.streak > 1) {
      AudioFX.play('combo', this.streak);
      this.hooks.onEvent('combo', this.streak);
    }

    if (this.mode === 'versus') {
      // attack: 2 lines → 1, 3 → 2, Tetris → 4, plus combo / B2B / perfect-clear bonuses
      let atk = [0, 0, 1, 2, 4][n];
      if (label === 'B2B TETRIS!') atk += 1;
      if (this.streak >= 3) atk += this.streak >= 5 ? 2 : 1;
      if (remaining === 0) atk += 4;
      const cancel = Math.min(atk, this.pendingGarbage);   // clearing first cancels incoming garbage
      this.pendingGarbage -= cancel; atk -= cancel;
      if (atk > 0) {
        this.attackSent += atk;
        this.fx.text(`ATTACK +${atk}`, COLS * c / 2, midY + 30, '#ff3b6b', 18);
        this.hooks.onEvent('attack', atk);
      } else if (cancel > 0) this.fx.text(`BLOCKED ${cancel}`, COLS * c / 2, midY + 30, '#39ff88', 16);
    }

    if (this.mode === 'timeattack') {
      const bonus = TIME_BONUS[n];
      this.timeLeft += bonus;
      this.fx.text(`+${bonus}s`, COLS * c / 2, midY + 30, '#39ff88', 18);
      AudioFX.play('timeBonus');
    }

    this.state = 'clearing';
    this.clearRows = full;
    this.clearTimer = 0;
    this.clearDuration = Storage.data.settings.animations === 'reduced' ? 0.12 : 0.36;
    this.hooks.onEvent('clear', n);
  }

  finishClear() {
    for (const y of this.clearRows.sort((a, b) => a - b)) {
      this.grid.splice(y, 1);
      this.grid.unshift(Array(COLS).fill(null));
    }
    this.clearRows = [];
    this.state = 'playing';
    // level progression (Survival levels by time instead)
    if (this.mode !== 'survival') {
      const newLevel = 1 + Math.floor(this.lines / 10);
      if (newLevel > this.level) this.levelUp(newLevel);
    }
    this.holdUsed = false;
    this.spawn();
  }

  levelUp(lv) {
    this.level = lv;
    this.fx.text(`LEVEL ${lv}`, COLS * this.cell / 2, VISIBLE * this.cell * 0.3, Theme.current.a3, 32, 1.6);
    this.fx.doFlash(0.2, Theme.current.a1);
    AudioFX.play('levelup');
    this.hooks.onEvent('levelup', lv);
  }

  addScore(n) { this.score += n; }

  receiveGarbage() {
    const n = Math.min(this.pendingGarbage, 8);
    this.pendingGarbage -= n;
    const hole = Math.floor(Math.random() * COLS);   // one hole column per attack batch
    for (let i = 0; i < n && this.state !== 'over'; i++) this.addGarbage(hole);
    this.fx.doFlash(0.18, '#ff3b6b');
  }

  addGarbage(hole = Math.floor(Math.random() * COLS)) {
    const top = this.grid.shift();
    const overflow = top.some(v => v);
    this.grid.push(Array.from({ length: COLS }, (_, x) => x === hole ? null : 'G'));
    AudioFX.play('garbage');
    this.fx.shake(5);
    if (overflow) return this.gameOver('TOPPED OUT');
    if (this.piece && this.collides(this.piece)) {
      this.piece.y--;
      if (this.collides(this.piece)) return this.gameOver('CRUSHED');
    }
  }

  gameOver(reason) {
    if (this.state === 'over') return;
    this.state = 'over';
    this.reason = reason;
    this.overTimer = 0;
    AudioFX.play('gameover');
    this.fx.shake(16);
    // grey-out animation: rows turn to garbage from the bottom
    this.greyRow = ROWS;
  }

  result() {
    return {
      mode: this.mode, score: this.score, level: this.level, lines: this.lines, time: this.time,
      maxCombo: this.maxCombo, tetrises: this.tetrises, reason: this.reason || '',
      victory: false, sandClears: 0
    };
  }

  /* ---------------- update ---------------- */
  update(dt) {
    this.fx.update(dt);
    for (let i = this.trails.length - 1; i >= 0; i--) { this.trails[i].life += dt; if (this.trails[i].life > 0.35) this.trails.splice(i, 1); }

    if (this.state === 'over') {
      this.overTimer += dt;
      if (this.greyRow > 0 && this.overTimer > 0.03) {
        this.overTimer = 0; this.greyRow--;
        this.grid[this.greyRow] = this.grid[this.greyRow].map(v => v ? 'G' : null);
      }
      if (this.greyRow <= 0 && !this.reported) { this.reported = true; setTimeout(() => this.hooks.onGameOver(this.result()), 350); }
      return;
    }

    this.time += dt;

    // ---- mode rules ----
    if (this.mode === 'timeattack') {
      this.timeLeft -= dt;
      const sec = Math.ceil(this.timeLeft);
      if (sec <= 10 && sec !== this.lastWarnSec && sec > 0) { this.lastWarnSec = sec; AudioFX.play('warn'); }
      if (this.timeLeft <= 0) { this.timeLeft = 0; return this.gameOver('TIME UP'); }
    }
    if (this.mode === 'survival') {
      const newLevel = Math.min(20, 1 + Math.floor(this.time / 30));
      if (newLevel > this.level) this.levelUp(newLevel);
      this.score += 10 * dt; // survival bonus
      this.garbageTimer += dt;
      const gInt = Math.max(3.5, 14 - this.level * 0.9);
      if (this.garbageTimer >= gInt && this.state === 'playing') { this.garbageTimer = 0; this.addGarbage(); if (this.state === 'over') return; }
    }

    if (this.state === 'clearing') {
      this.clearTimer += dt;
      if (this.clearTimer >= this.clearDuration) this.finishClear();
      return;
    }
    if (!this.piece) return;

    // ---- gravity ----
    const p = this.piece;
    const base = this.interval;
    const iv = this.softDropping ? Math.min(base, Math.max(base / 20, 0.03)) : base;
    this.dropTimer += dt;
    while (this.dropTimer >= iv) {
      this.dropTimer -= iv;
      if (!this.collides(p, p.rot, p.x, p.y + 1)) {
        p.y++;
        if (this.softDropping) { this.addScore(1); }
        if (p.y > this.lowestY) { this.lowestY = p.y; this.lockResets = 0; this.lockTimer = 0; }
      } else { this.dropTimer = 0; break; }
    }
    if (this.onGround()) {
      this.lockTimer += dt;
      if (this.lockTimer >= LOCK_DELAY) {
        // small landing puff
        this.cellsOf(p).forEach(([x, y]) => this.fx.burst((x + 0.5) * this.cell, (y - HIDDEN + 1) * this.cell, this.color(p.type), 2, 90, { angle: -Math.PI / 2, spread: 2.5, life: 0.35 }));
        this.fx.shake(1.5);
        this.lock();
        return;
      }
    }

    // smooth visual position
    const k = Math.min(1, dt * 28);
    this.rx += (p.x - this.rx) * k;
    this.ry += (p.y - this.ry) * k;
    if (Math.abs(p.y - this.ry) > 3) this.ry = p.y;
  }

  ghostY() {
    const p = this.piece; let y = p.y;
    while (!this.collides(p, p.rot, p.x, y + 1)) y++;
    return y;
  }

  hud() {
    return {
      score: Math.floor(this.score), level: this.level, lines: this.lines,
      speed: (1 / this.interval).toFixed(1) + '/s', time: this.time, combo: this.maxCombo,
      timeLeft: this.timeLeft, timeMax: this.timeMax
    };
  }

  /* ---------------- rendering ---------------- */
  render(ctx, W, H) {
    const c = this.cell;
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    const [sx, sy] = this.fx.shakeOffset();
    ctx.translate(sx, sy);

    // background gradient + grid
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, rgba(Theme.current.bg2, 0.6)); bg.addColorStop(1, rgba(Theme.current.bg, 0.9));
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

    // column guide under the active piece
    if (this.piece && this.state === 'playing') {
      const xs = new Set(this.cellsOf(this.piece).map(([x]) => x));
      const col = this.color(this.piece.type);
      xs.forEach(x => {
        const g = ctx.createLinearGradient(0, 0, 0, H);
        g.addColorStop(0, rgba(col, 0)); g.addColorStop(1, rgba(col, 0.09));
        ctx.fillStyle = g; ctx.fillRect(x * c, 0, c, H);
      });
    }

    ctx.strokeStyle = 'rgba(255,255,255,0.045)'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 1; x < COLS; x++) { ctx.moveTo(x * c + 0.5, 0); ctx.lineTo(x * c + 0.5, H); }
    for (let y = 1; y < VISIBLE; y++) { ctx.moveTo(0, y * c + 0.5); ctx.lineTo(W, y * c + 0.5); }
    ctx.stroke();

    // danger glow when stack is high
    let topRow = ROWS;
    for (let y = 0; y < ROWS; y++) if (this.grid[y].some(v => v)) { topRow = y; break; }
    if (topRow < HIDDEN + 5 && this.state !== 'over') {
      const a = 0.25 + Math.sin(performance.now() / 150) * 0.12;
      const g = ctx.createLinearGradient(0, 0, 0, c * 5);
      g.addColorStop(0, `rgba(255,40,80,${a})`); g.addColorStop(1, 'rgba(255,40,80,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, c * 5);
    }

    // hard-drop trails
    for (const t of this.trails) {
      const a = 1 - t.life / 0.35;
      const y0 = (t.y0 - HIDDEN) * c, y1 = (t.y1 - HIDDEN) * c;
      const g = ctx.createLinearGradient(0, y0, 0, y1);
      g.addColorStop(0, rgba(t.color, 0)); g.addColorStop(1, rgba(t.color, 0.55 * a));
      ctx.fillStyle = g; ctx.fillRect(t.x * c + c * 0.1, y0, c * 0.8, y1 - y0);
    }

    // locked blocks
    const clearing = this.state === 'clearing';
    const k = clearing ? Math.min(1, this.clearTimer / this.clearDuration) : 0;
    for (let y = HIDDEN; y < ROWS; y++) {
      const isClear = clearing && this.clearRows.includes(y);
      for (let x = 0; x < COLS; x++) {
        const v = this.grid[y][x];
        if (!v) continue;
        const px = x * c, py = (y - HIDDEN) * c;
        if (isClear) {
          // blocks shrink outward from the centre
          const delay = Math.abs(x - 4.5) / 4.5 * 0.4;
          const kk = Math.max(0, Math.min(1, (k - delay * 0.5) / 0.6));
          const s = c * (1 - kk);
          if (s > 1) Sprites.draw(ctx, this.color(v), px + (c - s) / 2, py + (c - s) / 2, s, 'solid');
        } else {
          Sprites.draw(ctx, this.color(v), px, py, c, v === 'G' ? 'garbage' : 'solid');
        }
      }
      if (isClear) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = (1 - k) * 0.9;
        const g = ctx.createLinearGradient(0, 0, W, 0);
        g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, '#fff'); g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        const hgt = c * (0.4 + k * 0.8);
        ctx.fillRect(0, (y - HIDDEN) * c + c / 2 - hgt / 2, W, hgt);
        ctx.restore();
      }
    }

    // ghost + active piece
    if (this.piece && this.state === 'playing') {
      const p = this.piece, col = this.color(p.type);
      if (Storage.data.settings.ghost) {
        const gy = this.ghostY();
        if (gy !== p.y) this.cellsOf(p, p.rot, p.x, gy).forEach(([x, y]) => { if (y >= HIDDEN) Sprites.draw(ctx, col, x * c, (y - HIDDEN) * c, c, 'ghost'); });
      }
      const ox = this.rx - p.x, oy = this.ry - p.y;
      // lock-delay pulse
      const lockA = this.onGround() ? 0.75 + 0.25 * Math.cos(this.lockTimer / LOCK_DELAY * Math.PI * 3) : 1;
      this.cellsOf(p).forEach(([x, y]) => {
        const py = (y + oy - HIDDEN) * c;
        if (py > -c) Sprites.draw(ctx, col, (x + ox) * c, py, c, 'solid', lockA);
      });
    }

    this.fx.render(ctx, W, H);
    ctx.restore();
  }

  renderHold(ctx, W, H) {
    ctx.clearRect(0, 0, W, H);
    if (!this.holdType) return;
    const cell = Math.min(W / 5, H / 3);
    drawMiniPiece(ctx, this.holdType, W / 2, H / 2, cell, this.color(this.holdType), this.holdUsed ? 0.3 : 1);
  }

  renderNext(ctx, W, H) {
    ctx.clearRect(0, 0, W, H);
    const list = this.bag.peek(5);
    const slot = H / 5.6;
    list.forEach((t, i) => {
      const big = i === 0;
      const cell = Math.min(W / 5, slot / 2.4) * (big ? 1.15 : 0.8);
      const cy = big ? slot * 0.65 : slot * 0.65 + slot * 0.25 + i * slot;
      drawMiniPiece(ctx, t, W / 2, cy, cell, this.color(t), big ? 1 : 0.75);
    });
  }
}
