/* ============================================================
   Animated background: synthwave perspective grid, drifting
   neon tetrominoes and twinkling stars.
   ============================================================ */
const Background = (() => {
  let cv, ctx, W, H, dpr, t = 0;
  const shapes = [], stars = [];

  function init() {
    cv = document.getElementById('bg-canvas');
    ctx = cv.getContext('2d');
    resize();
    window.addEventListener('resize', resize);
    for (let i = 0; i < 120; i++) stars.push({ x: Math.random(), y: Math.random() * 0.65, s: Math.random() * 1.6 + 0.3, p: Math.random() * 6 });
    for (let i = 0; i < 14; i++) shapes.push(newShape(true));
  }

  function newShape(initial) {
    const type = PIECE_TYPES[Math.floor(Math.random() * 7)];
    const z = 0.3 + Math.random() * 0.9;
    return {
      type, z, x: Math.random() * W, y: initial ? Math.random() * H : -120,
      vy: 14 + z * 30, rot: Math.random() * Math.PI * 2, vr: (Math.random() - 0.5) * 0.4,
      size: 10 + z * 22
    };
  }

  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function drawGrid() {
    const horizon = H * 0.62;
    const a1 = Theme.current.a1, a2 = Theme.current.a2;
    // sun
    const sunR = Math.min(W, H) * 0.16;
    const sg = ctx.createLinearGradient(0, horizon - sunR * 2, 0, horizon);
    sg.addColorStop(0, rgba(Theme.current.a3, 0.55)); sg.addColorStop(1, rgba(a2, 0.25));
    ctx.save();
    ctx.beginPath(); ctx.arc(W / 2, horizon, sunR * 1.3, Math.PI, 0); ctx.closePath(); ctx.clip();
    ctx.fillStyle = sg; ctx.fillRect(W / 2 - sunR * 1.4, horizon - sunR * 1.4, sunR * 2.8, sunR * 1.4);
    ctx.fillStyle = Theme.current.bg;
    for (let i = 0; i < 6; i++) { const yy = horizon - i * sunR * 0.18 - ((t * 10) % (sunR * 0.18)); ctx.fillRect(W / 2 - sunR * 1.4, yy, sunR * 2.8, 2 + i * 0.6); }
    ctx.restore();

    // floor
    const fg = ctx.createLinearGradient(0, horizon, 0, H);
    fg.addColorStop(0, rgba(a2, 0.10)); fg.addColorStop(1, rgba(a1, 0.04));
    ctx.fillStyle = fg; ctx.fillRect(0, horizon, W, H - horizon);
    ctx.strokeStyle = rgba(a1, 0.22); ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = -20; i <= 20; i++) {
      ctx.moveTo(W / 2 + i * 30, horizon);
      ctx.lineTo(W / 2 + i * W * 0.16, H);
    }
    const speed = (t * 0.35) % 1;
    for (let i = 0; i < 14; i++) {
      const k = (i + speed) / 14;
      const y = horizon + (H - horizon) * k * k;
      ctx.moveTo(0, y); ctx.lineTo(W, y);
    }
    ctx.stroke();
    // horizon glow
    const hg = ctx.createLinearGradient(0, horizon - 40, 0, horizon + 40);
    hg.addColorStop(0, 'rgba(0,0,0,0)'); hg.addColorStop(0.5, rgba(a2, 0.35)); hg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = hg; ctx.fillRect(0, horizon - 40, W, 80);
  }

  function drawShape(s) {
    const m = SHAPES[s.type][0], n = m.length;
    const col = Theme.current.pieces[s.type];
    ctx.save();
    ctx.translate(s.x, s.y); ctx.rotate(s.rot);
    ctx.globalAlpha = 0.18 + s.z * 0.25;
    ctx.strokeStyle = col; ctx.lineWidth = 1.5;
    ctx.shadowColor = col; ctx.shadowBlur = 12;
    ctx.fillStyle = rgba(col, 0.08);
    m.forEach((row, y) => row.forEach((v, x) => {
      if (!v) return;
      const px = (x - n / 2) * s.size, py = (y - n / 2) * s.size;
      ctx.fillRect(px, py, s.size - 2, s.size - 2);
      ctx.strokeRect(px, py, s.size - 2, s.size - 2);
    }));
    ctx.restore();
  }

  function frame(dt) {
    t += dt;
    ctx.clearRect(0, 0, W, H);
    // stars
    ctx.fillStyle = '#fff';
    for (const s of stars) {
      ctx.globalAlpha = 0.25 + 0.5 * Math.abs(Math.sin(t * 0.8 + s.p));
      ctx.fillRect(s.x * W, s.y * H, s.s, s.s);
    }
    ctx.globalAlpha = 1;
    drawGrid();
    for (let i = 0; i < shapes.length; i++) {
      const s = shapes[i];
      s.y += s.vy * dt; s.rot += s.vr * dt;
      if (s.y > H + 120) shapes[i] = newShape(false);
      drawShape(s);
    }
  }

  return { init, frame };
})();
