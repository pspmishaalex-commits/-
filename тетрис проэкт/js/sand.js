/* ============================================================
   SandGame — falling-sand Tetris variant.
   Each block = RES×RES grains. When a piece lands it shatters
   into individual particles simulated on a cellular grid.
   Clear rule: a connected region of ONE colour touching both
   the left and right wall disappears.
   ============================================================ */
const RES = 6;                 // grains per block edge
const GW = COLS * RES;         // 60
const GH = VISIBLE * RES;      // 120
const P_EMPTY = 0, P_SAND = 1, P_HEAVY = 2, P_BOMB = 3, P_ICE = 4;
const P_NAMES = { 1: 'SAND', 2: 'HEAVY', 3: 'EXPLOSIVE', 4: 'ICE' };
const P_ICONS = { 1: '', 2: '◆', 3: '✸', 4: '❄' };
const SAND_VICTORY = 10;
const PHYS_HZ = 60;

class SandGame {
  constructor(hooks) {
    this.mode = 'sand';
    this.hooks = hooks;
    this.fx = new FX();
    this.cell = 30;
    const N = GW * GH;
    this.type = new Uint8Array(N);
    this.col = new Uint8Array(N);
    this.shade = new Uint8Array(N);
    this.aux = new Uint16Array(N);   // ice: melt countdown · bomb: group id
    this.flag = new Uint8Array(N);   // 1 = being cleared
    this.vis = new Uint32Array(N); this.stamp = 0;
    this.queue = new Int32Array(N);
    this.bombs = new Map();          // group id -> fuse seconds
    this.nextGroup = 1;

    this.img = document.createElement('canvas');
    this.img.width = GW; this.img.height = GH;
    this.imgCtx = this.img.getContext('2d');
    this.imgData = this.imgCtx.createImageData(GW, GH);
    this.buf32 = new Uint32Array(this.imgData.data.buffer);

    this.bag = new Bag();
    this.queueNext = [];
    this.score = 0; this.clears = 0; this.level = 1; this.time = 0;
    this.chain = 0; this.chainTimer = 0; this.maxCombo = 0;
    this.victory = false;
    this.holdItem = null; this.holdUsed = false;
    this.softDropping = false;
    this.state = 'playing';
    this.clearing = 0; this.clearTimer = 0;
    this.physAcc = 0; this.frame = 0; this.checkTimer = 0;
    this.dasConfig = { das: 0.13, arr: 0.022 };
    this.texCache = new Map();
    this.spawn();
  }

  get nColors() { return this.level < 3 ? 3 : 4; }
  palette() { return Theme.current.sand; }

  randomItem() {
    const r = Math.random();
    const lv = this.level;
    // special particles get more common with level
    const pBomb = 0.07 + Math.min(0.05, lv * 0.006);
    const pHeavy = 0.12 + Math.min(0.06, lv * 0.008);
    const pIce = 0.10;
    let ptype = P_SAND;
    if (r < pBomb) ptype = P_BOMB;
    else if (r < pBomb + pHeavy) ptype = P_HEAVY;
    else if (r < pBomb + pHeavy + pIce) ptype = P_ICE;
    return { type: this.bag.next(), color: Math.floor(Math.random() * this.nColors), ptype };
  }
  peek(n) { while (this.queueNext.length < n) this.queueNext.push(this.randomItem()); return this.queueNext.slice(0, n); }

  /* ---------------- piece geometry ---------------- */
  blocks(p, rot = p.rot) {
    const out = [];
    SHAPES[p.type][rot].forEach((row, r) => row.forEach((v, c) => { if (v) out.push([c, r]); }));
    return out;
  }
  collides(p, rot = p.rot, x = p.x, y = Math.floor(p.y)) {
    for (const [c, r] of this.blocks(p, rot)) {
      const bx = x + c * RES, by = y + r * RES;
      if (bx < 0 || bx + RES > GW || by + RES > GH) return true;
      for (let yy = Math.max(0, by); yy < by + RES; yy++) {
        const row = yy * GW;
        for (let xx = bx; xx < bx + RES; xx++) if (this.type[row + xx]) return true;
      }
    }
    return false;
  }

  spawn(item) {
    item = item || (this.peek(1), this.queueNext.shift());
    const m = SHAPES[item.type][0];
    let minRow = m.findIndex(row => row.some(v => v));
    const p = { ...item, rot: 0, x: Math.floor((GW - m.length * RES) / 2 / 3) * 3, y: -minRow * RES };
    this.piece = p;
    this.lockTimer = 0;
    if (this.collides(p)) this.gameOver('BURIED');
  }

  canAct() { return this.state === 'playing' && this.piece; }

  move(dir) {
    if (!this.canAct()) return false;
    const p = this.piece, nx = p.x + dir * 3;
    if (this.collides(p, p.rot, nx)) return false;
    p.x = nx; AudioFX.play('move');
    if (this.onGround()) this.lockTimer = Math.max(0, this.lockTimer - 0.1);
    return true;
  }

  rotate(dir) {
    if (!this.canAct()) return false;
    const p = this.piece, to = (p.rot + (dir > 0 ? 1 : 3)) % 4;
    for (const [dx, dy] of [[0, 0], [-3, 0], [3, 0], [-6, 0], [6, 0], [0, -3], [-9, 0], [9, 0], [0, -6]]) {
      if (!this.collides(p, to, p.x + dx, Math.floor(p.y) + dy)) {
        p.rot = to; p.x += dx; p.y += dy;
        AudioFX.play('rotate');
        return true;
      }
    }
    return false;
  }

  onGround() { const p = this.piece; return this.collides(p, p.rot, p.x, Math.floor(p.y) + 1); }

  dropY() { const p = this.piece; let y = Math.floor(p.y); while (!this.collides(p, p.rot, p.x, y + 1)) y++; return y; }

  hardDrop() {
    if (!this.canAct()) return;
    const p = this.piece, y0 = p.y;
    p.y = this.dropY();
    this.score += Math.round((p.y - y0) / RES) * 2;
    AudioFX.play('hard');
    this.fx.shake(4);
    this.lock();
  }

  hold() {
    if (!this.canAct() || this.holdUsed) return;
    const cur = { type: this.piece.type, color: this.piece.color, ptype: this.piece.ptype };
    AudioFX.play('hold');
    const h = this.holdItem; this.holdItem = cur;
    this.spawn(h || undefined);
    this.holdUsed = true;
  }

  /* ---------------- lock: shatter into grains ---------------- */
  lock() {
    const p = this.piece; const y = Math.floor(p.y);
    let group = 0;
    if (p.ptype === P_BOMB) { group = this.nextGroup++; if (this.nextGroup > 60000) this.nextGroup = 1; this.bombs.set(group, 1.8); }
    let overflow = false;
    for (const [c, r] of this.blocks(p)) {
      const bx = p.x + c * RES, by = y + r * RES;
      for (let j = 0; j < RES; j++) for (let i = 0; i < RES; i++) {
        const gy = by + j, gx = bx + i;
        if (gy < 0) { overflow = true; continue; }
        const idx = gy * GW + gx;
        this.type[idx] = p.ptype; this.col[idx] = p.color;
        this.shade[idx] = this.grainShade(i, j);
        this.flag[idx] = 0;
        this.aux[idx] = p.ptype === P_ICE ? 1000 + Math.floor(Math.random() * 400) : group; // ~8-12 s
      }
    }
    const pal = this.palette(), c = this.cell / RES;
    this.blocks(p).forEach(([bc, br]) => this.fx.burst((p.x + bc * RES + 3) * c, (y + br * RES + RES) * c, pal[p.color], 2, 80, { angle: -Math.PI / 2, spread: 2.6, life: 0.4, size: 2 }));
    AudioFX.play('sandLand');
    this.piece = null;
    if (overflow) return this.gameOver('OVERFLOW');
    this.holdUsed = false;
    this.spawn();
  }

  grainShade(i, j) {
    let s = 150 + Math.floor(Math.random() * 60);
    if (i === 0 || j === 0) s = 230;                 // highlight edge
    if (i === RES - 1 || j === RES - 1) s = 70;      // shadow edge
    return s;
  }

  /* ---------------- particle physics ---------------- */
  moveCell(a, b) {
    const T = this.type, C = this.col, S = this.shade, A = this.aux;
    T[b] = T[a]; C[b] = C[a]; S[b] = S[a]; A[b] = A[a];
    T[a] = 0; A[a] = 0;
  }
  swapCell(a, b) {
    const T = this.type, C = this.col, S = this.shade, A = this.aux;
    let t = T[a]; T[a] = T[b]; T[b] = t;
    t = C[a]; C[a] = C[b]; C[b] = t;
    t = S[a]; S[a] = S[b]; S[b] = t;
    t = A[a]; A[a] = A[b]; A[b] = t;
  }

  physicsStep() {
    const T = this.type, F = this.flag, A = this.aux;
    this.frame++;
    for (let y = GH - 1; y >= 0; y--) {
      const ltr = ((y + this.frame) & 1) === 0;
      const row = y * GW;
      for (let i = 0; i < GW; i++) {
        const x = ltr ? i : GW - 1 - i;
        const idx = row + x;
        const t = T[idx];
        if (!t || F[idx]) continue;
        if (t === P_ICE) { // melting
          if (--A[idx] === 0) { T[idx] = P_SAND; }
        }
        if (y === GH - 1) continue;
        const below = idx + GW;
        if (!T[below]) { this.moveCell(idx, below); continue; }
        if (t === P_HEAVY) {
          const bt = T[below];
          if (bt !== P_HEAVY && !F[below] && Math.random() < 0.3) { this.swapCell(idx, below); continue; }
        }
        if (t === P_ICE) continue; // ice is rigid: never slides
        const slide = t === P_HEAVY ? 0.55 : 0.85;
        if (Math.random() < slide) {
          const d = Math.random() < 0.5 ? -1 : 1;
          const x1 = x + d, x2 = x - d;
          if (x1 >= 0 && x1 < GW && !T[below + d] && !T[idx + d]) { this.moveCell(idx, below + d); continue; }
          if (x2 >= 0 && x2 < GW && !T[below - d] && !T[idx - d]) { this.moveCell(idx, below - d); continue; }
        }
      }
    }
  }

  /* ---------------- clear detection (flood fill) ---------------- */
  checkClears() {
    const T = this.type, C = this.col, F = this.flag, V = this.vis, Q = this.queue;
    let total = 0, colorHit = -1;
    for (let c = 0; c < 4; c++) {
      this.stamp++;
      const st = this.stamp;
      for (let y = 0; y < GH; y++) {
        const start = y * GW;
        if (!T[start] || C[start] !== c || F[start] || V[start] === st) continue;
        // BFS (8-connected)
        let head = 0, tail = 0, reachesRight = false;
        Q[tail++] = start; V[start] = st;
        while (head < tail) {
          const idx = Q[head++];
          const x = idx % GW, yy = (idx - x) / GW;
          if (x === GW - 1) reachesRight = true;
          for (let dy = -1; dy <= 1; dy++) {
            const ny = yy + dy; if (ny < 0 || ny >= GH) continue;
            for (let dx = -1; dx <= 1; dx++) {
              if (!dx && !dy) continue;
              const nx = x + dx; if (nx < 0 || nx >= GW) continue;
              const n = ny * GW + nx;
              if (V[n] !== st && T[n] && C[n] === c && !F[n]) { V[n] = st; Q[tail++] = n; }
            }
          }
        }
        if (reachesRight) {
          for (let k = 0; k < tail; k++) F[Q[k]] = 1;
          total += tail; colorHit = c;
        }
      }
    }
    if (total > 0) this.beginClear(total, colorHit);
  }

  beginClear(count, color) {
    this.clearing = count;
    this.clearTimer = 0;
    this.clears++;
    this.chain = this.chainTimer > 0 ? this.chain + 1 : 1;
    this.chainTimer = 4;
    this.maxCombo = Math.max(this.maxCombo, this.chain);
    const mult = 1 + (this.chain - 1) * 0.5;
    const pts = Math.round(count * this.level * mult);
    this.score += pts;
    const W = COLS * this.cell, pal = this.palette();
    this.fx.text(`+${pts}`, W / 2, this.cell * 7, Theme.current.a3, 22);
    this.fx.text(this.chain > 1 ? `CHAIN ×${this.chain}` : 'SAND CLEAR!', W / 2, this.cell * 8.4, pal[color], 26, 1.3);
    this.fx.doFlash(0.18, pal[color]);
    this.fx.shake(6 + this.chain * 2);
    AudioFX.play('sandClear');
    if (this.chain > 1) { AudioFX.play('combo', this.chain); this.hooks.onEvent('combo', this.chain); }
    this.hooks.onEvent('clear', 1);

    if (!this.victory && this.clears >= SAND_VICTORY) {
      this.victory = true;
      this.fx.text('VICTORY!', W / 2, this.cell * 4, Theme.current.a2, 40, 2.2);
      this.fx.ring(W / 2, this.cell * 4, Theme.current.a2, 260);
      AudioFX.play('levelup');
      this.hooks.onEvent('sandVictory');
    }
    const newLevel = 1 + Math.floor(this.clears / 3);
    if (newLevel > this.level) {
      this.level = newLevel;
      this.fx.text(`LEVEL ${newLevel}`, W / 2, this.cell * 11, Theme.current.a1, 28, 1.5);
      AudioFX.play('levelup');
      this.hooks.onEvent('levelup', newLevel);
    }
  }

  finishClear() {
    const T = this.type, F = this.flag, C = this.col, pal = this.palette();
    const p = this.cell / RES;
    const rainbow = Storage.data.settings.rainbow && Progress.effectUnlocked('rainbow');
    let k = 0;
    for (let i = 0; i < T.length; i++) {
      if (!F[i]) continue;
      if ((k++ & 7) === 0) {
        const x = i % GW, y = (i - x) / GW;
        this.fx.burst((x + 0.5) * p, (y + 0.5) * p, pal[C[i]], 1, 220, { size: 2.2, square: true, life: 0.9, up: 120, rainbow });
      }
      T[i] = 0; F[i] = 0; this.aux[i] = 0;
    }
    this.clearing = 0;
  }

  /* ---------------- explosives ---------------- */
  detonate(group) {
    const T = this.type, A = this.aux;
    let sx = 0, sy = 0, n = 0;
    for (let i = 0; i < T.length; i++) {
      if (T[i] === P_BOMB && A[i] === group) { const x = i % GW; sx += x; sy += (i - x) / GW; n++; T[i] = 0; A[i] = 0; this.flag[i] = 0; }
    }
    if (!n) return;
    const cx = sx / n, cy = sy / n, R = 13, pal = this.palette(), p = this.cell / RES;
    let destroyed = n;
    for (let y = Math.max(0, Math.floor(cy - R)); y <= Math.min(GH - 1, Math.ceil(cy + R)); y++) {
      for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(GW - 1, Math.ceil(cx + R)); x++) {
        const d2 = (x - cx) ** 2 + (y - cy) ** 2;
        const idx = y * GW + x;
        if (d2 <= R * R * (0.75 + Math.random() * 0.25) && T[idx] && !this.flag[idx]) {
          if (T[idx] === P_BOMB && A[idx] !== group) { this.bombs.set(A[idx], Math.min(this.bombs.get(A[idx]) || 0.2, 0.2)); continue; } // chain reaction
          if ((destroyed & 3) === 0) this.fx.burst((x + 0.5) * p, (y + 0.5) * p, pal[this.col[idx]], 1, 380, { size: 2.2, square: true, life: 0.9 });
          T[idx] = 0; A[idx] = 0; destroyed++;
        }
      }
    }
    const px = (cx + 0.5) * p, py = (cy + 0.5) * p;
    this.fx.burst(px, py, '#ffcf3f', 40, 520, { life: 0.7, size: 3.5 });
    this.fx.burst(px, py, '#ff3b3b', 30, 300, { life: 0.9, size: 4 });
    this.fx.ring(px, py, '#ffcf3f', R * p * 1.6);
    this.fx.doFlash(0.3, '#ff8a3b');
    this.fx.shake(14);
    const pts = Math.round(destroyed / 4) * this.level;
    this.score += pts;
    this.fx.text(`BOOM +${pts}`, Math.max(this.cell * 2.5, Math.min(COLS * this.cell - this.cell * 2.5, px)), py, '#ff6b3b', 20);
    AudioFX.play('explode');
    this.hooks.onEvent('explode');
  }

  gameOver(reason) {
    if (this.state === 'over') return;
    this.state = 'over'; this.reason = reason; this.overTimer = 0;
    AudioFX.play('gameover');
    this.fx.shake(16);
    this.fx.doFlash(0.4, '#ff3b6b');
  }

  result() {
    return {
      mode: 'sand', score: this.score, level: this.level, lines: this.clears, time: this.time,
      maxCombo: this.maxCombo, tetrises: 0, reason: this.reason || '', victory: this.victory, sandClears: this.clears
    };
  }

  /* ---------------- update ---------------- */
  get fallSpeed() { return 11 + this.level * 3; } // grains per second

  update(dt) {
    this.fx.update(dt);
    if (this.state === 'over') {
      this.overTimer += dt;
      // the whole pile collapses as a farewell
      if (this.overTimer < 1.6) { const T = this.type; for (let k = 0; k < 120; k++) { const i = Math.floor(Math.random() * T.length); if (T[i]) { T[i] = P_HEAVY; } } this.physicsStep(); }
      if (this.overTimer > 1.6 && !this.reported) { this.reported = true; this.hooks.onGameOver(this.result()); }
      return;
    }
    this.time += dt;
    if (this.chainTimer > 0) this.chainTimer -= dt;

    // fixed-rate physics (2 sub-steps per tick → grains fall fast)
    this.physAcc += dt;
    let guard = 0;
    while (this.physAcc >= 1 / PHYS_HZ && guard++ < 4) {
      this.physAcc -= 1 / PHYS_HZ;
      this.physicsStep(); this.physicsStep();
    }
    if (guard >= 4) this.physAcc = 0;

    // bombs
    for (const [g, fuse] of this.bombs) {
      const f = fuse - dt;
      if (f <= 0) { this.bombs.delete(g); this.detonate(g); }
      else this.bombs.set(g, f);
    }

    // clearing
    if (this.clearing) {
      this.clearTimer += dt;
      if (this.clearTimer >= (Storage.data.settings.animations === 'reduced' ? 0.2 : 0.55)) this.finishClear();
    } else {
      this.checkTimer += dt;
      if (this.checkTimer > 0.08) { this.checkTimer = 0; this.checkClears(); }
    }

    // active piece
    if (!this.piece) return;
    const p = this.piece;
    const speed = this.softDropping ? Math.max(110, this.fallSpeed) : this.fallSpeed;
    let move = speed * dt;
    while (move > 0) {
      const stepAmt = Math.min(1, move);
      const ny = p.y + stepAmt;
      if (!this.collides(p, p.rot, p.x, Math.floor(ny))) { if (this.softDropping && Math.floor(ny) > Math.floor(p.y) && Math.floor(ny) % RES === 0) this.score += 1; p.y = ny; }
      else { p.y = Math.floor(p.y); break; }
      move -= stepAmt;
    }
    if (this.onGround()) {
      this.lockTimer += dt;
      if (this.lockTimer > 0.35) this.lock();
    } else this.lockTimer = 0;
  }

  hud() {
    return {
      score: this.score, level: this.level, lines: this.clears,
      speed: (this.fallSpeed / RES).toFixed(1) + '/s', time: this.time, combo: this.maxCombo,
      victory: this.victory, clears: this.clears
    };
  }

  /* ---------------- rendering ---------------- */
  grainColor(t, ci, s, idx, now) {
    const pal = this.palette();
    let [r, g, b] = hexToRgb(pal[ci] || '#ffffff');
    let f = 0.55 + s / 255 * 0.6;
    if (t === P_HEAVY) { r = r * 0.35 + 70; g = g * 0.35 + 70; b = b * 0.35 + 85; f *= 0.85; }
    else if (t === P_ICE) {
      r = r * 0.4 + 150; g = g * 0.4 + 160; b = b * 0.4 + 170;
      if (((s * 7 + idx + (now >> 6)) % 211) === 0) { r = g = b = 255; f = 1; }
    } else if (t === P_BOMB) {
      const fuse = this.bombs.get(this.aux[idx]);
      const hz = fuse == null ? 2 : 2 + (1.8 - fuse) * 9;
      const on = Math.sin(now / 1000 * hz * Math.PI * 2) > 0;
      if (on) { r = 255; g = 60 + (s >> 2); b = 40; }
    }
    if (this.flag[idx]) {
      const k = Math.min(1, this.clearTimer / 0.45);
      const w = 0.4 + 0.6 * Math.abs(Math.sin(k * Math.PI * 3));
      r = r + (255 - r) * w; g = g + (255 - g) * w; b = b + (255 - b) * w; f = 1;
    }
    r = Math.min(255, r * f) | 0; g = Math.min(255, g * f) | 0; b = Math.min(255, b * f) | 0;
    return (255 << 24) | (b << 16) | (g << 8) | r;
  }

  blockTexture(colorIdx, ptype) {
    const key = Theme.current.name + colorIdx + '|' + ptype;
    if (this.texCache.has(key)) return this.texCache.get(key);
    const cv = document.createElement('canvas'); cv.width = cv.height = RES;
    const g = cv.getContext('2d'); const id = g.createImageData(RES, RES); const u = new Uint32Array(id.data.buffer);
    const savedFlag = this.flag; this.flag = new Uint8Array(1);
    for (let j = 0; j < RES; j++) for (let i = 0; i < RES; i++) u[j * RES + i] = this.grainColor(ptype === P_BOMB ? P_SAND : ptype, colorIdx, this.grainShade(i, j), 0, 0);
    this.flag = savedFlag;
    g.putImageData(id, 0, 0);
    this.texCache.set(key, cv);
    return cv;
  }

  render(ctx, W, H) {
    const c = this.cell, p = c / RES, now = performance.now() | 0;
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    const [sx, sy] = this.fx.shakeOffset();
    ctx.translate(sx, sy);

    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, rgba(Theme.current.bg2, 0.6)); bg.addColorStop(1, rgba(Theme.current.bg, 0.92));
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(255,255,255,0.035)'; ctx.lineWidth = 1; ctx.beginPath();
    for (let x = 1; x < COLS; x++) { ctx.moveTo(x * c + 0.5, 0); ctx.lineTo(x * c + 0.5, H); }
    for (let y = 1; y < VISIBLE; y++) { ctx.moveTo(0, y * c + 0.5); ctx.lineTo(W, y * c + 0.5); }
    ctx.stroke();

    // wall colour indicators: help players see what touches each wall
    const T = this.type, Cc = this.col, pal = this.palette();

    // danger line
    const dangerY = RES * 2.5;
    let high = false;
    for (let i = 0; i < GW * Math.ceil(dangerY + RES); i++) if (T[i]) { high = true; break; }
    ctx.setLineDash([6, 6]);
    ctx.strokeStyle = high ? `rgba(255,60,90,${0.6 + Math.sin(now / 120) * 0.3})` : 'rgba(255,60,90,0.25)';
    ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, dangerY * p); ctx.lineTo(W, dangerY * p); ctx.stroke();
    ctx.setLineDash([]);

    // grains → ImageData
    const B = this.buf32;
    for (let i = 0; i < B.length; i++) {
      const t = T[i];
      B[i] = t ? this.grainColor(t, Cc[i], this.shade[i], i, now) : 0;
    }
    this.imgCtx.putImageData(this.imgData, 0, 0);
    ctx.imageSmoothingEnabled = false;
    if (Storage.data.settings.animations !== 'reduced') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.35;
      ctx.filter = `blur(${Math.max(2, p * 1.4)}px)`;
      ctx.drawImage(this.img, 0, 0, W, H);
      ctx.restore();
    }
    ctx.drawImage(this.img, 0, 0, W, H);

    // wall markers
    for (let y = 0; y < GH; y += 2) {
      const l = y * GW, r = l + GW - 1;
      if (T[l]) { ctx.fillStyle = pal[Cc[l]]; ctx.fillRect(-4, y * p, 3, p * 2); }
      if (T[r]) { ctx.fillStyle = pal[Cc[r]]; ctx.fillRect(W + 1, y * p, 3, p * 2); }
    }

    // ghost + active piece
    if (this.piece && this.state === 'playing') {
      const pc = this.piece, col = pal[pc.color];
      const bl = this.blocks(pc);
      if (Storage.data.settings.ghost) {
        const gy = this.dropY();
        ctx.strokeStyle = rgba(col, 0.55); ctx.lineWidth = 1.5;
        ctx.fillStyle = rgba(col, 0.07);
        bl.forEach(([bc, br]) => {
          const x = (pc.x + bc * RES) * p, y = (gy + br * RES) * p;
          ctx.fillRect(x, y, c, c); ctx.strokeRect(x + 1, y + 1, c - 2, c - 2);
        });
      }
      const tex = this.blockTexture(pc.color, pc.ptype);
      const yy = pc.y;
      ctx.save();
      ctx.shadowColor = pc.ptype === P_BOMB ? '#ff3b3b' : col; ctx.shadowBlur = 14;
      bl.forEach(([bc, br]) => ctx.drawImage(tex, (pc.x + bc * RES) * p, (yy + br * RES) * p, c, c));
      ctx.restore();
      if (pc.ptype !== P_SAND) {
        // type badge in the centre of the piece
        let mx = 0, my = 0; bl.forEach(([bc, br]) => { mx += bc; my += br; }); mx /= bl.length; my /= bl.length;
        const cx = (pc.x + (mx + 0.5) * RES) * p, cy = (yy + (my + 0.5) * RES) * p;
        ctx.font = `900 ${Math.round(c * 0.75)}px Segoe UI Symbol, sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.shadowColor = '#000'; ctx.shadowBlur = 6;
        ctx.fillStyle = pc.ptype === P_BOMB ? (Math.sin(now / 90) > 0 ? '#fff' : '#ff3b3b') : '#fff';
        ctx.fillText(P_ICONS[pc.ptype], cx, cy);
        ctx.shadowBlur = 0;
      }
    }

    this.fx.render(ctx, W, H);
    ctx.restore();
  }

  drawItem(ctx, item, cx, cy, cell, alpha = 1) {
    const m = SHAPES[item.type][0];
    let minX = 9, maxX = -1, minY = 9, maxY = -1;
    m.forEach((row, y) => row.forEach((v, x) => { if (v) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); } }));
    const w = (maxX - minX + 1) * cell, h = (maxY - minY + 1) * cell;
    const tex = this.blockTexture(item.color, item.ptype);
    ctx.save(); ctx.globalAlpha = alpha; ctx.imageSmoothingEnabled = false;
    ctx.shadowColor = this.palette()[item.color]; ctx.shadowBlur = 10;
    m.forEach((row, y) => row.forEach((v, x) => { if (v) ctx.drawImage(tex, cx - w / 2 + (x - minX) * cell, cy - h / 2 + (y - minY) * cell, cell, cell); }));
    ctx.restore();
    if (item.ptype !== P_SAND) {
      ctx.font = `900 ${Math.round(cell * 0.9)}px Segoe UI Symbol, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fff'; ctx.shadowColor = '#000'; ctx.shadowBlur = 5;
      ctx.fillText(P_ICONS[item.ptype], cx, cy);
      ctx.shadowBlur = 0;
    }
  }

  renderHold(ctx, W, H) {
    ctx.clearRect(0, 0, W, H);
    if (this.holdItem) this.drawItem(ctx, this.holdItem, W / 2, H / 2, Math.min(W / 5, H / 3), this.holdUsed ? 0.3 : 1);
  }

  renderNext(ctx, W, H) {
    ctx.clearRect(0, 0, W, H);
    const list = this.peek(4), slot = H / 4.4;
    list.forEach((it, i) => {
      const big = i === 0;
      const cell = Math.min(W / 5, slot / 2.4) * (big ? 1.1 : 0.8);
      const cy = big ? slot * 0.65 : slot * 0.75 + i * slot;
      this.drawItem(ctx, it, W / 2, cy, cell, big ? 1 : 0.8);
      if (it.ptype !== P_SAND) {
        ctx.font = '700 10px Rajdhani, sans-serif'; ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        ctx.fillText(P_NAMES[it.ptype], W / 2, cy + cell * 1.45);
      }
    });
  }
}
