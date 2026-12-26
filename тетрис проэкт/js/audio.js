/* ============================================================
   AudioFX — all sound is synthesised with the Web Audio API
   (no audio files needed). Includes an original procedural
   synthwave music loop with a look-ahead scheduler.
   ============================================================ */
const AudioFX = (() => {
  let ctx = null, sfxBus, musicBus, comp;
  let sfxVol = 0.7, musicVol = 0.45, musicOn = true;
  let musicPlaying = false, nextNoteTime = 0, step = 0, timerId = null;
  let intensity = 0; // 0..1, raises tempo/drums with game level
  let noiseBuf = null;

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    comp.connect(ctx.destination);
    sfxBus = ctx.createGain(); sfxBus.connect(comp);
    musicBus = ctx.createGain(); musicBus.connect(comp);
    // white noise buffer for percussion / explosions
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 1.5, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    applyVolumes();
  }

  function applyVolumes() {
    if (!ctx) return;
    sfxBus.gain.value = sfxVol * 0.9;
    musicBus.gain.setTargetAtTime(musicOn ? musicVol * 0.55 : 0, ctx.currentTime, 0.1);
  }

  function setVolumes(sfx, music, on) {
    sfxVol = sfx; musicVol = music; musicOn = on;
    applyVolumes();
    if (ctx) { if (on && !musicPlaying) startMusic(); }
  }

  /* ---- primitive voices ---- */
  function tone({ type = 'square', f = 440, f2 = null, dur = 0.1, vol = 0.2, at = 0, attack = 0.004, bus = sfxBus, filter = null, detune = 0 }) {
    if (!ctx) return;
    const t = ctx.currentTime + at;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = detune;
    if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = o;
    if (filter) {
      const bq = ctx.createBiquadFilter(); bq.type = 'lowpass'; bq.frequency.value = filter;
      o.connect(bq); node = bq;
    }
    node.connect(g); g.connect(bus);
    o.start(t); o.stop(t + dur + 0.05);
  }

  function noise({ dur = 0.2, vol = 0.3, at = 0, freq = 2000, type = 'lowpass', bus = sfxBus, sweep = null }) {
    if (!ctx) return;
    const t = ctx.currentTime + at;
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const bq = ctx.createBiquadFilter(); bq.type = type; bq.frequency.setValueAtTime(freq, t);
    if (sweep) bq.frequency.exponentialRampToValueAtTime(sweep, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(bq); bq.connect(g); g.connect(bus);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  }

  /* ---- sound effects ---- */
  const SFX = {
    move()    { tone({ type: 'square', f: 220, dur: 0.04, vol: 0.05, filter: 1800 }); },
    rotate()  { tone({ type: 'triangle', f: 520, f2: 780, dur: 0.07, vol: 0.12 }); },
    soft()    { tone({ type: 'sine', f: 160, dur: 0.03, vol: 0.05 }); },
    hold()    { tone({ type: 'sine', f: 660, f2: 330, dur: 0.12, vol: 0.12 }); tone({ type: 'sine', f: 990, f2: 495, dur: 0.12, vol: 0.06, at: 0.03 }); },
    lock()    { tone({ type: 'triangle', f: 140, f2: 70, dur: 0.1, vol: 0.18 }); },
    hard()    {
      tone({ type: 'sawtooth', f: 900, f2: 60, dur: 0.16, vol: 0.12, filter: 2400 });
      noise({ dur: 0.18, vol: 0.25, freq: 1200, sweep: 120 });
      tone({ type: 'sine', f: 90, f2: 40, dur: 0.22, vol: 0.35 });
    },
    clear(n) {
      const base = [0, 523, 587, 659, 784][Math.min(n, 4)] || 523;
      for (let i = 0; i < n + 2; i++) tone({ type: 'square', f: base * Math.pow(1.26, i), dur: 0.12, vol: 0.09, at: i * 0.045, filter: 4000 });
      noise({ dur: 0.35, vol: 0.12, freq: 6000, type: 'highpass' });
    },
    tetris() {
      [523, 659, 784, 1046, 1318].forEach((f, i) => {
        tone({ type: 'sawtooth', f, dur: 0.3, vol: 0.08, at: i * 0.06, filter: 5000 });
        tone({ type: 'square', f: f * 2, dur: 0.18, vol: 0.04, at: i * 0.06 + 0.02 });
      });
      noise({ dur: 0.6, vol: 0.18, freq: 8000, type: 'highpass', sweep: 1500 });
    },
    combo(n) {
      const f = 440 * Math.pow(2, Math.min(n, 12) / 12);
      tone({ type: 'triangle', f, f2: f * 2, dur: 0.18, vol: 0.14 });
      tone({ type: 'sine', f: f * 1.5, dur: 0.2, vol: 0.08, at: 0.05 });
    },
    levelup() {
      [392, 523, 659, 784, 1046].forEach((f, i) => tone({ type: 'square', f, dur: 0.16, vol: 0.09, at: i * 0.08, filter: 3500 }));
      tone({ type: 'sawtooth', f: 1046, dur: 0.6, vol: 0.06, at: 0.4, filter: 3000 });
    },
    gameover() {
      [392, 349, 311, 262, 196].forEach((f, i) => tone({ type: 'sawtooth', f, f2: f * 0.97, dur: 0.35, vol: 0.1, at: i * 0.18, filter: 1600 }));
      noise({ dur: 1.2, vol: 0.15, freq: 800, sweep: 60, at: 0.6 });
    },
    explode() {
      noise({ dur: 0.9, vol: 0.55, freq: 3000, sweep: 60 });
      tone({ type: 'sine', f: 120, f2: 30, dur: 0.6, vol: 0.5 });
    },
    sandClear() {
      noise({ dur: 0.7, vol: 0.25, freq: 9000, type: 'highpass', sweep: 2000 });
      [659, 880, 1174].forEach((f, i) => tone({ type: 'triangle', f, dur: 0.3, vol: 0.1, at: i * 0.07 }));
    },
    sandLand() { noise({ dur: 0.25, vol: 0.12, freq: 4000, type: 'bandpass', sweep: 800 }); },
    achievement() {
      [784, 988, 1175, 1568].forEach((f, i) => tone({ type: 'triangle', f, dur: 0.25, vol: 0.12, at: i * 0.09 }));
    },
    count(go) { tone({ type: 'square', f: go ? 880 : 440, dur: go ? 0.35 : 0.15, vol: 0.12, filter: 3000 }); },
    click() { tone({ type: 'triangle', f: 700, f2: 1100, dur: 0.05, vol: 0.08 }); },
    hover() { tone({ type: 'sine', f: 1200, dur: 0.03, vol: 0.025 }); },
    timeBonus() { tone({ type: 'sine', f: 1318, f2: 1760, dur: 0.15, vol: 0.1 }); },
    warn() { tone({ type: 'square', f: 880, dur: 0.08, vol: 0.06 }); },
    garbage() { tone({ type: 'sawtooth', f: 110, f2: 80, dur: 0.2, vol: 0.12, filter: 900 }); }
  };

  function play(name, arg) {
    if (!ctx || sfxVol <= 0) return;
    try { SFX[name] && SFX[name](arg); } catch (e) { /* ignore audio glitches */ }
  }

  /* ---- procedural music ----
     i–VI–III–VII progression in A minor, 16 steps per bar. */
  const PROG = [
    { root: 45, chord: [57, 60, 64] }, // Am
    { root: 41, chord: [53, 57, 60] }, // F
    { root: 48, chord: [55, 60, 64] }, // C
    { root: 43, chord: [55, 59, 62] }  // G
  ];
  const LEAD = [ // scale degrees in semitones over A, -1 = rest (an original motif)
    12, -1, 15, 19, 17, -1, 15, 12, 10, -1, 12, -1, 7, -1, 10, 12,
    12, -1, 15, 19, 22, -1, 19, 17, 15, -1, 17, 15, 12, -1, -1, -1
  ];
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

  function scheduleStep(s, t) {
    const bar = Math.floor(s / 16) % PROG.length;
    const i = s % 16;
    const { root, chord } = PROG[bar];
    const v = (o) => Object.assign({ bus: musicBus }, o);
    const atT = (o) => { o.at = t - ctx.currentTime; return o; };

    // bass — driving eighths with octave pops
    if (i % 2 === 0) tone(atT(v({ type: 'sawtooth', f: mtof(root + (i % 8 === 6 ? 12 : 0)), dur: 0.2, vol: 0.13, filter: 500 + intensity * 900 })));
    // arpeggio
    const arpNote = chord[i % 3] + 12 + (i % 6 >= 3 ? 12 : 0);
    tone(atT(v({ type: 'square', f: mtof(arpNote), dur: 0.09, vol: 0.035, filter: 2200 + intensity * 2000 })));
    // pad on bar start
    if (i === 0) chord.forEach((n, k) => tone(atT(v({ type: 'sawtooth', f: mtof(n), dur: 1.9, vol: 0.025, attack: 0.4, filter: 1200, detune: k * 7 - 7 }))));
    // lead (every other cycle of the progression)
    const cycle = Math.floor(s / 64) % 2;
    if (cycle === 1) {
      const li = s % 32, d = LEAD[li];
      if (d >= 0) tone(atT(v({ type: 'triangle', f: mtof(57 + d), dur: 0.22, vol: 0.06 })));
    }
    // drums
    if (i % 4 === 0) tone(atT(v({ type: 'sine', f: 140, f2: 40, dur: 0.18, vol: 0.32 })));
    if (i % 8 === 4) noise(atT(v({ dur: 0.14, vol: 0.12 + intensity * 0.08, freq: 1800, type: 'bandpass' })));
    if (i % 2 === 1 || intensity > 0.5) noise(atT(v({ dur: 0.04, vol: 0.04, freq: 8000, type: 'highpass' })));
  }

  function scheduler() {
    const bpm = 112 + intensity * 28;
    const stepDur = 60 / bpm / 4;
    while (nextNoteTime < ctx.currentTime + 0.12) {
      scheduleStep(step, nextNoteTime);
      nextNoteTime += stepDur; step++;
    }
  }

  function startMusic() {
    if (!ctx || musicPlaying) return;
    musicPlaying = true;
    nextNoteTime = ctx.currentTime + 0.05; step = 0;
    timerId = setInterval(scheduler, 25);
  }
  function stopMusic() {
    musicPlaying = false;
    clearInterval(timerId); timerId = null;
  }
  function setIntensity(x) { intensity = Math.max(0, Math.min(1, x)); }
  function duck(on) { if (ctx) musicBus.gain.setTargetAtTime(on ? musicVol * 0.15 : (musicOn ? musicVol * 0.55 : 0), ctx.currentTime, 0.15); }

  return { init, play, setVolumes, startMusic, stopMusic, setIntensity, duck, get ready() { return !!ctx; } };
})();
