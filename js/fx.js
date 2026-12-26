/* ============================================================
   FX — particles, floating text, screen shake and cached
   neon block sprites shared by every game mode.
   ============================================================ */

/* Pre-rendered glowing block sprites (glow is expensive, so draw once) */
const Sprites = (() => {
  const cache = new Map();
  const PAD = 0.35; // glow padding as fraction of cell size

  function make(color, size, style) {
    const pad = Math.ceil(size * PAD);
    const c = document.createElement('canvas');
    c.width = c.height = size + pad * 2;
    const g = c.getContext('2d');
    const x = pad, y = pad, s = size, r = Math.max(2, s * 0.16);
    g.translate(0.5, 0.5);

    if (style === 'ghost') {
      g.strokeStyle = rgba(color, 0.75); g.lineWidth = Math.max(1.5, s * 0.07);
      g.shadowColor = color; g.shadowBlur = s * 0.35;
      roundRect(g, x + 2, y + 2, s - 5, s - 5, r); g.stroke();
      g.shadowBlur = 0; g.fillStyle = rgba(color, 0.08);
      roundRect(g, x + 2, y + 2, s - 5, s - 5, r); g.fill();
      return { c, pad };
    }
    if (style === 'garbage') color = '#5a5f7a';

    // outer glow
    g.shadowColor = color; g.shadowBlur = s * 0.45;
    g.fillStyle = color;
    roundRect(g, x + 1, y + 1, s - 3, s - 3, r); g.fill();
    g.shadowBlur = 0;
    // body gradient
    const grd = g.createLinearGradient(x, y, x + s, y + s);
    grd.addColorStop(0, shade(color, 0.45));
    grd.addColorStop(0.5, color);
    grd.addColorStop(1, shade(color, -0.45));
    g.fillStyle = grd; roundRect(g, x + 1, y + 1, s - 3, s - 3, r); g.fill();
    // inner bevel
    g.fillStyle = 'rgba(255,255,255,0.10)';
    roundRect(g, x + s * 0.18, y + s * 0.18, s * 0.62, s * 0.62, r * 0.7); g.fill();
    // glossy highlight
    const hl = g.createLinearGradient(x, y, x, y + s * 0.5);
    hl.addColorStop(0, 'rgba(255,255,255,0.55)'); hl.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = hl; roundRect(g, x + 3, y + 3, s - 9, s * 0.38, r * 0.7); g.fill();
    // rim
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1;
    roundRect(g, x + 1, y + 1, s - 3, s - 3, r); g.stroke();
    if (style === 'garbage') {
      g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(x + s * 0.25, y + s * 0.25); g.lineTo(x + s * 0.75, y + s * 0.75); g.stroke();
    }
    return { c, pad };
  }

  function get(color, size, style = 'solid') {
    size = Math.max(4, Math.round(size));
    const key = color + '|' + size + '|' + style;
    let s = cache.get(key);
    if (!s) { s = make(color, size, style); cache.set(key, s); }
    return s;
  }
  function draw(ctx, color, x, y, size, style, alpha = 1) {
    const s = get(color, size, style);
    if (alpha !== 1) ctx.globalAlpha = alpha;
    ctx.drawImage(s.c, Math.round(x - s.pad), Math.round(y - s.pad));
    if (alpha !== 1) ctx.globalAlpha = 1;
  }
  return { get, draw, clear: () => cache.clear() };
})();

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

class FX {
  constructor() { this.particles = []; this.texts = []; this.shakeAmt = 0; this.flash = 0; this.flashColor = '#fff'; this.rings = []; }

  get enabled() { return Storage.data.settings.particles; }
  get reduced() { return Storage.data.settings.animations === 'reduced'; }

  burst(x, y, color, n = 12, speed = 260, opts = {}) {
    if (!this.enabled) return;
    if (this.reduced) n = Math.ceil(n / 3);
    for (let i = 0; i < n; i++) {
      const a = opts.angle != null ? opts.angle + (Math.random() - 0.5) * (opts.spread || 1) : Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random() * 0.9);
      this.particles.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - (opts.up || 0),
        life: 0, max: (opts.life || 0.8) * (0.6 + Math.random() * 0.6),
        size: (opts.size || 3) * (0.6 + Math.random() * 0.8),
        color: opts.rainbow ? `hsl(${Math.random() * 360},100%,65%)` : color,
        grav: opts.grav != null ? opts.grav : 500, drag: opts.drag || 0.98, square: !!opts.square
      });
    }
    if (this.particles.length > 1800) this.particles.splice(0, this.particles.length - 1800);
  }

  ring(x, y, color, maxR = 80) { if (this.enabled && !this.reduced) this.rings.push({ x, y, color, r: 4, maxR, life: 0 }); }

  text(str, x, y, color = '#fff', size = 22, life = 1.1) {
    this.texts.push({ str, x, y, color, size, life: 0, max: life });
  }

  shake(amount) { if (Storage.data.settings.shake) this.shakeAmt = Math.min(22, this.shakeAmt + amount); }
  doFlash(a = 0.35, color = '#fff') { if (!this.reduced) { this.flash = a; this.flashColor = color; } }

  update(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.max) { this.particles.splice(i, 1); continue; }
      p.vy += p.grav * dt; p.vx *= p.drag; p.vy *= p.drag;
      p.x += p.vx * dt; p.y += p.vy * dt;
    }
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i]; t.life += dt; t.y -= 40 * dt;
      if (t.life >= t.max) this.texts.splice(i, 1);
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i]; r.life += dt; r.r += (r.maxR - r.r) * Math.min(1, dt * 8);
      if (r.life > 0.5) this.rings.splice(i, 1);
    }
    this.shakeAmt *= Math.pow(0.0015, dt);
    if (this.shakeAmt < 0.2) this.shakeAmt = 0;
    this.flash = Math.max(0, this.flash - dt * 1.6);
  }

  shakeOffset() {
    if (!this.shakeAmt) return [0, 0];
    return [(Math.random() - 0.5) * this.shakeAmt, (Math.random() - 0.5) * this.shakeAmt];
  }

  render(ctx, w, h) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.particles) {
      const a = 1 - p.life / p.max;
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      const s = p.size * (0.5 + a * 0.5);
      if (p.square) ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
      else { ctx.beginPath(); ctx.arc(p.x, p.y, s, 0, Math.PI * 2); ctx.fill(); }
    }
    for (const r of this.rings) {
      ctx.globalAlpha = 1 - r.life / 0.5;
      ctx.strokeStyle = r.color; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
    for (const t of this.texts) {
      const k = t.life / t.max;
      const pop = k < 0.15 ? 0.6 + (k / 0.15) * 0.5 : 1.1 - Math.min(0.1, (k - 0.15));
      ctx.globalAlpha = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
      ctx.font = `900 ${Math.round(t.size * pop)}px Orbitron, Segoe UI, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.shadowColor = t.color; ctx.shadowBlur = 16;
      ctx.fillStyle = '#fff';
      ctx.fillText(t.str, t.x, t.y);
      ctx.shadowBlur = 0;
    }
    ctx.globalAlpha = 1;
    if (this.flash > 0) {
      ctx.fillStyle = this.flashColor; ctx.globalAlpha = this.flash;
      ctx.fillRect(0, 0, w, h); ctx.globalAlpha = 1;
    }
    ctx.restore();
  }
}
