// Original chiptune-meets-music-box score and sound effects, synthesised live.
'use strict';
const Snd = {
  ctx: null, music: true, sfx: true, song: null, step: 0, next: 0,
  init() {
    if (this.ctx) { this.ctx.resume(); return; } const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const c = this.ctx = new C(), comp = c.createDynamicsCompressor(); comp.connect(c.destination);
    this.mBus = c.createGain(); this.mBus.gain.value = this.music ? .5 : 0; this.sBus = c.createGain(); this.sBus.gain.value = this.sfx ? .6 : 0; this.mBus.connect(comp); this.sBus.connect(comp);
    const d = c.createDelay(1), fb = c.createGain(), lp = c.createBiquadFilter(), wet = c.createGain(); d.delayTime.value = .31; fb.gain.value = .36; lp.type = 'lowpass'; lp.frequency.value = 2200; wet.gain.value = .5; this.echo = c.createGain(); this.echo.connect(d); d.connect(lp); lp.connect(fb); fb.connect(d); lp.connect(wet); wet.connect(this.mBus);
    const n = this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate), a = n.getChannelData(0); for (let i = 0; i < a.length; i++) a[i] = Math.random() * 2 - 1;
    const s = c.createBufferSource(); s.buffer = n; s.loop = true; const f = this.fireF = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 700; f.Q.value = .5; this.fireG = c.createGain(); this.fireG.gain.value = 0; s.connect(f); f.connect(this.fireG); this.fireG.connect(this.sBus); s.start();
    const w = c.createBufferSource(); w.buffer = n; w.loop = true; const wf = this.windF = c.createBiquadFilter(); wf.type = 'lowpass'; wf.frequency.value = 400; this.windG = c.createGain(); this.windG.gain.value = 0; w.connect(wf); wf.connect(this.windG); this.windG.connect(this.sBus); w.start();
    c.resume();
  },
  setMusic(v) { this.music = v; if (this.ctx) this.mBus.gain.value = v ? .5 : 0; }, setSfx(v) { this.sfx = v; if (this.ctx) this.sBus.gain.value = v ? .6 : 0; },
  loops(fire, wind) { if (!this.ctx) return; const t = this.ctx.currentTime; this.fireG.gain.setTargetAtTime(fire ? .5 : 0, t, .04); this.fireF.frequency.value = 600 + Math.random() * 300; this.windG.gain.setTargetAtTime(wind * .35, t, .15); this.windF.frequency.setTargetAtTime(250 + wind * 900, t, .2); },
  tone(f, t, d, type, v, bus, o = {}) { const c = this.ctx, os = c.createOscillator(), g = c.createGain(); os.type = type; os.frequency.setValueAtTime(f, t); if (o.to) os.frequency.exponentialRampToValueAtTime(o.to, t + d); if (o.vib) { const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = 5.5; lg.gain.value = f * .008; l.connect(lg); lg.connect(os.frequency); l.start(t); l.stop(t + d + .1); } g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + (o.a || .006)); g.gain.exponentialRampToValueAtTime(.0008, t + d); os.connect(g); g.connect(bus); if (o.echo) g.connect(this.echo); os.start(t); os.stop(t + d + .05); },
  hiss(t, d, v, f, q, type, bus) { const c = this.ctx, s = c.createBufferSource(), g = c.createGain(), b = c.createBiquadFilter(); s.buffer = this.noise; b.type = type || 'bandpass'; b.frequency.value = f; b.Q.value = q || 1; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0008, t + d); s.connect(b); b.connect(g); g.connect(bus); s.start(t, Math.random() * .5); s.stop(t + d + .02); },
  play(n, k = 0) {
    if (!this.ctx || !this.sfx) return; const t = this.ctx.currentTime, B = this.sBus, T = (f, d, ty, v, o, dl = 0) => this.tone(f, t + dl, d, ty, v, B, o), H = (d, v, f, q, ty, dl = 0) => this.hiss(t + dl, d, v, f, q, ty, B);
    switch (n) {
      case 'jump': T(300, .16, 'triangle', .28, { to: 620 }); break;
      case 'flap': H(.18, .5, 500, 1); T(240, .15, 'sine', .2, { to: 420 }); break;
      case 'land': H(.07, .25, 260, 1, 'lowpass'); break;
      case 'seed': { const s = [0, 2, 4, 7, 9, 12, 14, 16][k % 8]; T(880 * 2 ** (s / 12), .16, 'sine', .22); T(1760 * 2 ** (s / 12), .1, 'triangle', .1, {}, .03); break; }
      case 'page': [0, 4, 7, 12, 16].forEach((s, i) => T(523 * 2 ** (s / 12), .5, 'triangle', .2, {}, i * .08)); break;
      case 'light': H(.4, .5, 500, .6); [0, 7, 12].forEach((s, i) => T(330 * 2 ** (s / 12), .5, 'sine', .2, {}, i * .07)); break;
      case 'foe': H(.3, .5, 2400, .7); T(420, .25, 'square', .1, { to: 90 }); break;
      case 'clang': T(510, .3, 'square', .09); T(1287, .35, 'triangle', .16); T(823, .25, 'sine', .15); break;
      case 'smash': H(.22, .7, 1400, .5); H(.12, .5, 300, .7, 'lowpass'); T(150, .14, 'triangle', .35, { to: 60 }); break;
      case 'slam': T(130, .3, 'sine', .7, { to: 38 }); H(.2, .5, 300, .7, 'lowpass'); break;
      case 'roll': H(.16, .3, 700, 1.2); T(190, .14, 'triangle', .22, { to: 320 }); break;
      case 'hurt': T(440, .28, 'square', .14, { to: 130 }); T(300, .3, 'triangle', .25, { to: 90 }); break;
      case 'splash': H(.5, .6, 900, .5); T(500, .3, 'sine', .2, { to: 120 }); break;
      case 'spit': T(520, .14, 'sine', .22, { to: 220 }); break;
      case 'heal': [0, 5, 9].forEach((s, i) => T(587 * 2 ** (s / 12), .3, 'sine', .2, {}, i * .07)); break;
      case 'check': [0, 7].forEach((s, i) => T(440 * 2 ** (s / 12), .6, 'triangle', .22, {}, i * .12)); break;
      case 'rumble': H(1.2, .6, 130, .7, 'lowpass'); T(60, 1.1, 'triangle', .35, { to: 84 }); break;
      case 'hoop': [0, 4, 9].forEach((s, i) => T(740 * 2 ** ((s + k) / 12), .25, 'triangle', .2, {}, i * .05)); break;
      case 'bell': [1, 2.76, 5.4, .5].forEach((m, i) => T(147 * m, 1.8 - i * .3, 'sine', .3 / (i + 1))); break;
      case 'tick': T(900, .05, 'square', .06); break;
      case 'ui': T(660, .08, 'triangle', .18); break;
      case 'fly': [0, 4, 7, 11, 14].forEach((s, i) => T(392 * 2 ** (s / 12), .5, 'sine', .18, {}, i * .06)); H(.5, .4, 900, .5); break;
      case 'win': [[0, 0], [4, .14], [7, .28], [12, .42], [9, .62], [12, .76], [16, .9], [19, 1.1]].forEach(([s, d]) => { T(392 * 2 ** (s / 12), .7, 'triangle', .24, {}, d); T(196 * 2 ** (s / 12), .6, 'square', .05, {}, d); }); break;
    }
  },
  // ---- songs: lead tokens are scale degrees per eighth note; '.' rest, '-' hold; capital letter octaves via +7
  SONGS: {
    home: { bpm: 96, root: 62, sc: [0, 2, 4, 5, 7, 9, 11], ch: [0, 3, 5, 4, 0, 3, 1, 4], lead: '4 - 2 4 7 - 6 - | 5 - 3 5 9 - 8 - | 7 - 5 4 2 - 4 - | 6 - - 4 1 - . . | 4 - 2 4 7 - 9 - | 10 - 9 7 5 - 7 - | 8 - 5 3 1 3 5 8 | 6 - - - . . . .', kit: 0, arp: 1 },
    shore: { bpm: 122, root: 60, sc: [0, 2, 4, 6, 7, 9, 11], ch: [0, 1, 0, 1, 5, 2, 1, 4], lead: '7 . 4 . 2 4 - 5 | 6 . 3 . 1 3 - . | 7 . 9 . 11 - 9 7 | 8 - 6 - 3 - . . | 5 . 7 9 - 7 5 4 | 6 . 8 9 - 8 6 4 | 5 - 3 5 8 - 10 - | 8 - 6 4 6 - . .', kit: 1, arp: 0 },
    snow: { bpm: 104, root: 57, sc: [0, 2, 3, 5, 7, 9, 10], ch: [0, 3, 6, 2, 0, 3, 4, 4], lead: '7 - - 4 2 - 4 - | 5 - - 3 7 - - . | 8 - - 6 3 - 6 - | 4 - 2 - . . 4 6 | 7 - 9 - 11 - 9 7 | 10 - - 7 5 - 7 - | 8 - 6 - 4 - 6 8 | 11 - - - . . . .', kit: 2, arp: 2 },
    gear: { bpm: 132, root: 64, sc: [0, 2, 4, 5, 7, 9, 10], ch: [0, 6, 3, 0, 0, 6, 1, 4], lead: '4 4 . 5 4 . 2 . | 6 6 . 8 6 . 3 . | 5 . 7 . 10 - 9 7 | 7 - 4 - . . 2 3 | 4 4 . 5 7 . 9 . | 8 . 6 . 10 - 8 6 | 5 7 8 10 - 8 5 3 | 4 - 6 - 8 - . .', kit: 1, arp: 3 },
    sky: { bpm: 140, root: 65, sc: [0, 2, 4, 5, 7, 9, 11], ch: [0, 4, 5, 3, 0, 4, 3, 4], lead: '7 - - - 9 - 11 - | 8 - - - 6 - 4 - | 9 - - 7 9 - 12 - | 10 - - - 7 - 5 - | 7 - 9 - 11 - 14 - | 13 - - 11 8 - 6 - | 7 - 5 - 10 - 12 - | 11 - 8 - 6 - 8 -', kit: 1, arp: 0 },
    boss: { bpm: 138, root: 50, sc: [0, 2, 3, 5, 7, 8, 11], ch: [0, 0, 5, 4, 0, 3, 5, 4], lead: '7 . 7 8 7 . 4 . | 7 . 9 8 7 . 6 . | 5 . 7 9 12 - 9 . | 8 - 6 - 4 . . . | 7 . 7 8 9 . 11 . | 10 . 7 5 3 . 5 . | 9 - 7 - 5 - 9 - | 8 . 6 . 4 . 6 .', kit: 3, arp: 3 },
  },
  setSong(n) { if (this.songName === n) return; this.songName = n; const s = this.SONGS[n]; if (!s) { this.song = null; return; } this.song = { ...s, notes: s.lead.replace(/\|/g, ' ').trim().split(/\s+/) }; this.step = 0; this.next = 0; },
  tick() { // schedules 16th notes a little ahead
    const c = this.ctx, s = this.song; if (!c || !s || c.state !== 'running') return; const sp = 60 / s.bpm / 4; if (this.next < c.currentTime) this.next = c.currentTime + .05;
    while (this.next < c.currentTime + .22) {
      if (this.music) this.sched(s, this.step, this.next, sp); this.step++; this.next += sp;
    }
  },
  hz(s, deg, oct = 0) { const n = s.sc.length, o = Math.floor(deg / n); return 440 * 2 ** ((s.root + s.sc[(deg % n + n) % n] + 12 * (o + oct) - 69) / 12); },
  sched(s, st, t, sp) {
    const M = this.mBus, i = st % 128, bar = i >> 4, q = i & 15, ch = s.ch[bar], rep = Math.floor(st / 128) % 4, mel = rep !== 2;
    if (i % 2 === 0 && mel) { const k = i / 2, n = s.notes[k]; if (n !== '.' && n !== '-') { let l = 1; while (s.notes[k + l] === '-') l++; const f = this.hz(s, +n), d = l * sp * 2; this.tone(f, t, Math.max(.16, d * 1.05), rep === 3 ? 'square' : 'triangle', rep === 3 ? .09 : .2, M, { vib: l > 2, echo: 1, a: .012 }); this.tone(f * 2, t, .22, 'sine', .07, M, { echo: 1 }); } }
    const A = [[0, 2, 4, 7, 4, 2, 4, 2], [0, 4, 7, 9, 7, 4, 2, 4], [7, 4, 2, 4, 9, 4, 2, 4], [0, 0, 4, 2, 7, 4, 2, 4]][s.arp]; if (i % 2 === 0) { const f = this.hz(s, ch + A[(q / 2) % 8], 0); this.tone(f, t, .24, 'sine', rep === 2 ? .15 : .085, M, { echo: 1 }); this.tone(f * 4, t, .06, 'sine', .03, M); }
    if (q === 0) for (const d of [0, 2, 4]) this.tone(this.hz(s, ch + d, -1), t, sp * 15, 'sawtooth', .016, M, { a: .18 });
    const bp = s.kit === 0 ? [0, 8] : s.kit === 2 ? [0, 6, 10] : s.kit === 3 ? [0, 2, 4, 6, 8, 10, 12, 14] : [0, 3, 6, 8, 11, 14]; if (bp.includes(q)) this.tone(this.hz(s, ch + (q === 6 || q === 14 ? 4 : 0), -2 + (s.root < 55 ? 1 : 0)), t, .26, 'triangle', .3, M);
    if (s.kit) { if (q % 8 === 0 || (s.kit === 1 && q === 10)) this.tone(125, t, .14, 'sine', .45, M, { to: 42 }); if (q % 8 === 4) { this.hiss(t, .12, .2, 1900, .7, 'bandpass', M); } if (q % 2 === 0) this.hiss(t, q % 4 === 2 ? .06 : .025, .07, 8000, .7, 'highpass', M); }
  }
};
