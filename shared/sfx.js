/* Kevarcade sound effects: little arcade noises, all made in the browser with Web Audio (no sound files).
 *   KGSfx.play(name)   'coin', 'select', 'blip', 'best', 'champ', or a jingle name (see JINGLES)
 *   KGSfx.jingle()     a random start-up jingle
 *   KGSfx.tick(level)  a tiny click (level 0..1 raises the pitch)
 *   KGSfx.rev(rpm)     a motor hum that follows rpm; KGSfx.rev(0) stops it
 *   KGSfx.muted / KGSfx.setMuted(bool)   remembered in localStorage 'kg-sound' ('off' = muted)
 * Browsers only allow sound after the first tap, click or key press, so the page's start-up jingle
 * plays then (see onFirstGesture). All tunes here are original.
 */
(function () {
  let ctx = null, master = null, muted = false;
  try { muted = localStorage.getItem('kg-sound') === 'off'; } catch (e) { }

  function ac() {
    if (muted) return null;
    if (!ctx) {
      const C = window.AudioContext || window.webkitAudioContext; if (!C) return null;
      try { ctx = new C(); } catch (e) { return null; }
      master = ctx.createGain(); master.gain.value = 0.2; master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  const N = m => 440 * Math.pow(2, (m - 69) / 12);          // MIDI note → Hz
  function tone(f, t, d, type, vol, f2) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'square'; o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol || 0.5, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + d + 0.03);
  }
  let noiseBuf = null;
  function noise(t, d, vol, f1, f2) {
    if (!noiseBuf) { noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const a = noiseBuf.getChannelData(0); for (let i = 0; i < a.length; i++) a[i] = Math.random() * 2 - 1; }
    const s = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; bp.type = 'bandpass'; bp.Q.value = 0.8;
    bp.frequency.setValueAtTime(f1, t); bp.frequency.exponentialRampToValueAtTime(f2 || f1, t + d);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    s.connect(bp); bp.connect(g); g.connect(master); s.start(t); s.stop(t + d + 0.03);
  }
  // notes: MIDI numbers (null = rest), step: seconds per note, last note held `hold` times longer
  function seq(notes, step, type, vol, hold) {
    const t0 = ctx.currentTime + 0.03;
    notes.forEach((n, i) => { if (n != null) tone(N(n), t0 + i * step, step * (i === notes.length - 1 ? (hold || 1) : 0.92), type, vol); });
    return t0;
  }
  const bass = (notes, step, t0) => notes.forEach((n, i) => { if (n != null) tone(N(n), t0 + i * step, step * 0.95, 'triangle', 0.55); });

  const JINGLES = {
    coinup() { seq([79, 86, 91], 0.055, 'square', 0.45, 3); },
    powerup() { seq([60, 64, 67, 72, 65, 69, 72, 77, 67, 71, 74, 79, 84], 0.042, 'square', 0.35, 5); },
    fanfare() { const t = seq([67, 72, 76, null, 74, 79], 0.1, 'square', 0.42, 4); bass([48, null, 55, null, 43, 48], 0.1, t); },
    zapboom() { const t = ctx.currentTime + 0.03; tone(1900, t, 0.32, 'sawtooth', 0.32, 110); tone(1500, t + 0.05, 0.3, 'square', 0.18, 90); noise(t + 0.3, 0.55, 0.9, 900, 80); },
    warp() { const t = ctx.currentTime + 0.03; for (let i = 0; i < 6; i++) tone(220 * Math.pow(1.45, i), t + i * 0.06, 0.12, 'sine', 0.5, 330 * Math.pow(1.45, i)); tone(N(84), t + 0.4, 0.35, 'triangle', 0.5); },
    ready() { const t = seq([72, null, 72, null, 74, 76, 79, null, 84], 0.075, 'square', 0.38, 4); bass([48, null, 48, null, 50, 52, 55, null, 48], 0.075, t); },
    tumble() { seq([88, 84, 79, 76, 72, 67, 64, 60, null, 72, 76], 0.045, 'square', 0.36, 5); },
    chirps() { const t = ctx.currentTime + 0.03; [0, 0.11, 0.22].forEach((d, i) => tone(600 + i * 250, t + d, 0.09, 'square', 0.35, 1400 + i * 400)); tone(N(91), t + 0.36, 0.3, 'triangle', 0.45); },
  };
  const FX = {
    coin() { seq([84, 91], 0.06, 'square', 0.35, 3); },
    blip() { tone(N(96), ctx.currentTime + 0.005, 0.035, 'square', 0.12); },
    select() { const t = ctx.currentTime + 0.01; tone(N(76), t, 0.05, 'square', 0.3); tone(N(88), t + 0.05, 0.12, 'square', 0.3); },
    best() { seq([72, 76, 79, 84, 79, 84, 88], 0.07, 'square', 0.4, 5); },
    coindrop() { const t = ctx.currentTime + 0.01; [0, 0.16, 0.27, 0.34].forEach((d, i) => tone(N(93 - i), t + d, 0.06, 'square', 0.3 - i * 0.05)); seq([null, null, null, null, null, null, 84, 91], 0.06, 'square', 0.35, 4); },
    rumble() { const t = ctx.currentTime + 0.01; noise(t, 0.9, 1.2, 120, 60); tone(55, t, 0.9, 'sawtooth', 0.35, 35); },
    gameover() { seq([72, 71, 70, 69, null, 64, 63, 60], 0.16, 'triangle', 0.55, 4); },
    slot() { tone(N(84 + Math.floor(Math.random() * 5)), ctx.currentTime + 0.002, 0.03, 'square', 0.16); },
    jackpot() { const t = seq([72, 76, 79, 84, 76, 79, 84, 88, 79, 84, 88, 91, 96], 0.05, 'square', 0.36, 6); noise(t, 0.5, 0.15, 6000, 9000); },
    swoosh() { const t = ctx.currentTime + 0.01; noise(t, 0.45, 0.7, 400, 4000); tone(300, t, 0.45, 'sine', 0.3, 1200); },
    boing() { const t = ctx.currentTime + 0.01; tone(150, t, 0.4, 'triangle', 0.6, 600); tone(600, t + 0.12, 0.3, 'sine', 0.3, 200); },
    zap() { const t = ctx.currentTime + 0.005; tone(1800, t, 0.14, 'square', 0.25, 200); noise(t + 0.08, 0.18, 0.4, 2500, 300); },
    tape() { const t = ctx.currentTime + 0.01; for (let i = 0; i < 14; i++) tone(i % 2 ? 1250 : 820, t + i * 0.06, 0.05, 'square', 0.12); noise(t + 0.85, 0.7, 0.35, 3000, 3000); for (let i = 0; i < 10; i++) tone(i % 2 ? 2400 : 1600, t + 0.85 + i * 0.07, 0.04, 'square', 0.08); },
    march(i) { tone(N([43, 41, 39, 41][(i || 0) % 4]), ctx.currentTime + 0.005, 0.12, 'square', 0.35); },
    tada() { const t = seq([79, 84, null, 84, 88], 0.09, 'square', 0.4, 5); bass([48, 52, null, 55, 60], 0.09, t); },
    champ() { const t = seq([67, 67, 72, null, 76, 74, 76, 79, null, 84], 0.085, 'square', 0.42, 6); bass([43, 43, 48, null, 52, 50, 52, 55, null, 48], 0.085, t); },
  };

  function play(name, arg) {
    if (!ac()) return;
    try { (FX[name] || JINGLES[name] || (() => { }))(arg); } catch (e) { }
  }
  let lastJ = '';
  function jingle() {
    const k = Object.keys(JINGLES).filter(x => x !== lastJ);
    lastJ = k[Math.floor(Math.random() * k.length)]; play(lastJ);
  }
  let lastTick = 0;
  function tick(level) {
    if (!ac()) return; const t = ctx.currentTime; if (t - lastTick < 0.02) return; lastTick = t;
    tone(500 + 900 * Math.min(1, level || 0), t + 0.002, 0.03, 'square', 0.13);
  }
  // Motor hum for the joystick: a sawtooth through a low-pass filter, pitch and brightness follow rpm
  let motor = null;
  function rev(rpm) {
    if (!rpm || muted) {
      if (motor) { const m = motor; motor = null; const t = ctx.currentTime; m.g.gain.cancelScheduledValues(t); m.g.gain.setTargetAtTime(0.0001, t, 0.06); setTimeout(() => { try { m.o.stop(); m.o2.stop(); } catch (e) { } }, 400); }
      return;
    }
    if (!ac()) return;
    const t = ctx.currentTime, x = Math.min(1, rpm / 500);
    if (!motor) {
      const o = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      o.type = 'sawtooth'; o2.type = 'square'; f.type = 'lowpass'; f.Q.value = 6; g.gain.value = 0.0001;
      o.connect(f); o2.connect(f); f.connect(g); g.connect(master); o.start(); o2.start();
      motor = { o, o2, f, g };
    }
    motor.o.frequency.setTargetAtTime(45 + 190 * x, t, 0.05);
    motor.o2.frequency.setTargetAtTime((45 + 190 * x) * 1.01 / 2, t, 0.05);
    motor.f.frequency.setTargetAtTime(300 + 2600 * x, t, 0.05);
    motor.g.gain.setTargetAtTime(0.08 + 0.22 * x, t, 0.05);
  }
  function setMuted(m) {
    muted = !!m; try { localStorage.setItem('kg-sound', muted ? 'off' : 'on'); } catch (e) { }
    if (muted) { rev(0); if (ctx) ctx.suspend(); } else if (ctx) ctx.resume();
    window.KGSfx.muted = muted;
  }
  // The start-up jingle waits for the first tap, click or key press (browsers block sound before that).
  function onFirstGesture(fn) {
    const types = ['pointerdown', 'keydown', 'touchstart'];
    const go = () => { types.forEach(t => window.removeEventListener(t, go, true)); fn(); };
    types.forEach(t => window.addEventListener(t, go, true));
  }
  window.KGSfx = { play, jingle, tick, rev, setMuted, onFirstGesture, muted, JINGLES: Object.keys(JINGLES) };
})();
