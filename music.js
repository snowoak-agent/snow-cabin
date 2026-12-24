// The First Noel（傳統聖誕頌歌，旋律屬公共領域），本頁自編的鋼琴版。
// buildScore() 只算出音符；NoelPiano 負責用鋼琴取樣把它彈出來。
{
const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const midi = n => 12 * (+n.at(-1) + 1) + PC[n[0]] + (n[1] === '#' ? 1 : 0);

// 旋律：音名:拍數，每小節三拍。主歌與副歌前都有「F# E」的弱起。
const PICKUP = 'F#4:.5 E4:.5';
const VERSE = ['D4:1.5 E4:.5 F#4:.5 G4:.5', 'A4:2 B4:.5 C#5:.5', 'D5:1 C#5:1 B4:1', 'A4:2 B4:.5 C#5:.5',
               'D5:1 C#5:1 B4:1', 'A4:1 B4:1 C#5:1', 'D5:1 A4:1 G4:1', 'F#4:2'];
const REFRAIN = ['D4:1.5 E4:.5 F#4:.5 G4:.5', 'A4:2 D5:.5 C#5:.5', 'B4:2 B4:1', 'A4:3',
                 'D5:1 C#5:1 B4:1', 'A4:1 B4:1 C#5:1', 'D5:1 A4:1 G4:1', 'F#4:2'];
// 左手：每小節六個八分音符，斜線是換踏板（換和弦）的地方。
const L_VERSE = ['D2 A2 D3 F#3 / B2 F#3', 'F#2 C#3 A3 C#4 / A2 E3', 'D3 A3 / A2 E3 / G2 D3', 'F#2 D3 F#3 A3 / A2 G3',
                 'B2 F#3 / F#2 C#3 / G2 D3', 'F#2 D3 / G2 E3 / A2 G3', 'B2 F#3 / A2 D3 / A2 C#3', 'D2 A2 D3 F#3 A3 F#3'];
const L_REFRAIN = ['D2 A2 D3 F#3 / B2 F#3', 'F#2 C#3 A3 C#4 / B2 F#3', 'G2 D3 G3 B3 D3 G3', 'F#2 D3 A3 D4 A3 D3',
                   'B2 F#3 / F#2 C#3 / G2 D3', 'F#2 D3 / G2 E3 / A2 G3', 'B2 F#3 / A2 D3 / A2 C#3', 'D2 A2 D3 F#3 A3 F#3'];
// 右手內聲部：小節 -> [拍, 音]
const IN_VERSE = { 2: [[0, 'F#4'], [1, 'E4'], [2, 'D4']], 4: [[0, 'B4'], [1, 'A4'], [2, 'G4']], 6: [[0, 'F#4'], [2, 'E4']] };
const IN_REFRAIN = { 1: [[0, 'C#4'], [2, 'F#4']], 2: [[0, 'G4'], [2, 'D4']], 3: [[0, 'F#4']], 4: [[0, 'B4'], [1, 'A4'], [2, 'G4']], 5: [[0, 'D4'], [1, 'E4'], [2, 'G4']], 6: [[0, 'F#4'], [2, 'E4']] };
const INTRO = ['D2 A2 D3 F#3 A3 D4', 'D2 B2 D3 G3 B3 D4', 'D2 A2 D3 F#3 A3 D4', 'A2 E3 G3 A3'];

function buildScore() {
  const ev = [], bars = [];
  const melody = (bar, str, up, vel, start = 0, line = 'melody') => {
    let b = start;
    for (const tok of str.split(' ')) {
      const [n, d] = tok.split(':');
      ev.push({ bar, beat: b, beats: +d, m: midi(n) + up, vel: vel * (b === 0 ? 1.06 : b % 1 ? .88 : .97), line });
      b += +d;
    }
  };
  const left = (bar, str, vel, up = 0) => {
    const groups = str.split('/').map(g => g.trim().split(' '));
    let i = 0;
    for (const g of groups) {
      const end = (i + g.length) / 2;
      g.forEach((n, k) => {
        const m = midi(n), lift = up && !(k === 0) ? 12 : up && m < 45 ? 12 : 0;
        ev.push({ bar, beat: (i + k) / 2, beats: end - (i + k) / 2, m: m + lift, vel: vel * (k === 0 ? 1.12 : .74 + .05 * k), line: 'left' });
      });
      i += g.length;
    }
  };
  const inner = (bar, list, up, vel) => list?.forEach(([b, n]) =>
    ev.push({ bar, beat: b, beats: 1, m: midi(n) + up, vel: vel * .55, line: 'inner' }));
  const section = (at, mel, lh, inn, o) => {
    for (let i = 0; i < 8; i++) {
      const swell = 1 + .13 * Math.sin(Math.PI * (i + .5) / 8);
      melody(at + i, mel[i], o.up || 0, o.vel * swell);
      if (o.octave) melody(at + i, mel[i], (o.up || 0) + 12, o.vel * .42 * swell, 0, 'double');
      left(at + i, lh[i], o.left * swell, o.lift);
      if (o.inner) inner(at + i, inn[i], o.up || 0, o.vel);
    }
  };
  const pickup = (bar, up, vel) => melody(bar, PICKUP, up, vel, 2);
  let at = 0;
  INTRO.forEach((s, i) => left(i, s, .4 + .03 * i));
  pickup(3, 0, .56); at = 4;
  section(at, VERSE, L_VERSE, IN_VERSE, { vel: .62, left: .4 }); pickup(at + 7, 0, .58); at += 8;
  section(at, VERSE, L_VERSE, IN_VERSE, { vel: .66, left: .43, inner: 1 }); pickup(at + 7, 0, .64); at += 8;
  section(at, REFRAIN, L_REFRAIN, IN_REFRAIN, { vel: .74, left: .48, inner: 1 }); at += 8;
  left(at, 'D2 B2 D3 G3 B3 D4', .4); left(at + 1, 'D2 A2 D3 F#3', .36); pickup(at + 1, 12, .44); at += 2;
  section(at, VERSE, L_VERSE, IN_VERSE, { vel: .5, left: .32, up: 12, lift: 1 }); pickup(at + 7, 0, .6); at += 8;
  section(at, VERSE, L_VERSE, IN_VERSE, { vel: .68, left: .45, inner: 1 }); pickup(at + 7, 0, .7); at += 8;
  section(at, REFRAIN, L_REFRAIN, IN_REFRAIN, { vel: .78, left: .52, inner: 1, octave: 1 }); at += 8;
  left(at, 'D2 B2 D3 G3 B3 D4', .4); melody(at, 'B4:3', 0, .4);
  left(at + 1, 'D2 A2 D3 F#3 A3 D4', .36); melody(at + 1, 'A4:3', 0, .4);
  left(at + 2, 'D2 B2 D3 G3 B3 D4', .3); melody(at + 2, 'G5:3', 0, .3);
  left(at + 3, 'D2 A2 D3 F#3 A3 D4', .28); melody(at + 3, 'F#5:3', 0, .3);
  at += 4;

  // 速度：每個樂句結尾稍微放慢，像呼吸
  const Q = 60 / 71, phraseEnd = new Set([11, 19, 27, 37, 45, 53]), soft = new Set([7, 15, 23, 33, 41, 49]);
  const beatAt = []; let t = 0;
  for (let b = 0; b < at; b++) for (let k = 0; k < 3; k++) {
    beatAt.push(t);
    let s = 1;
    if (phraseEnd.has(b)) s = [1.04, 1.1, 1.14][k];
    else if (phraseEnd.has(b + 1)) s = [1, 1.02, 1.05][k];
    else if (soft.has(b)) s = [1, 1.02, 1.06][k];
    if (b >= at - 4) s = 1.05 + .045 * ((b - at + 4) * 3 + k);
    t += Q * s;
  }
  beatAt.push(t);
  const time = x => { const i = Math.min(Math.floor(x), beatAt.length - 2); return beatAt[i] + (x - i) * (beatAt[i + 1] - beatAt[i]); };
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - .5;
  for (const e of ev) {
    const s = e.bar * 3 + e.beat;
    e.score = s;
    e.t = time(s) + rnd() * .014 + (e.line === 'left' ? 0 : .012) + (e.line === 'inner' ? .01 : 0);
    e.end = time(s + e.beats) + (e.line === 'left' ? .12 : .16);
    if (e.bar === at - 1) e.end = t + 3;
    e.t = Math.max(0, e.t); e.vel *= 1 + rnd() * .08;
  }
  ev.sort((a, b) => a.t - b.t);
  return { events: ev, length: t + 5, bars: at };
}

const SAMPLES = ['C2', 'Ds2', 'Fs2', 'A2', 'C3', 'Ds3', 'Fs3', 'A3', 'C4', 'Ds4', 'Fs4', 'A4', 'C5', 'Ds5', 'Fs5', 'A5', 'C6', 'Ds6'];
const LEVEL = { A2: .0743, A3: .0313, A4: .0411, A5: .0263, C2: .0608, C3: .0602, C4: .0671, C5: .0236, C6: .0184, Ds2: .0858, Ds3: .0836, Ds4: .047, Ds5: .0321, Ds6: .0286, Fs2: .0859, Fs3: .0409, Fs4: .056, Fs5: .0419 };
const sampleMidi = n => midi(n.replace('s', '#'));

class NoelPiano {
  constructor() { this.files = null; this.on = false; this.vol = .8; }
  get level() { return 1.2 * this.vol ** 1.7; } // 滑桿 0–1 換成聽感較平均的音量
  setVolume(v) { this.vol = v; if (this.on && this.master && this.playing) this.fade(this.level, .12); }
  preload() { // 先下載，不解碼；沒抓到的音改用合成音代替
    this.files ||= Promise.all(SAMPLES.map(n => fetch('piano/' + n + '.mp3').then(r => r.ok ? r.arrayBuffer() : null).catch(() => null)));
    return this.files;
  }
  async setup(ctx) {
    this.ctx = ctx;
    const out = this.master = ctx.createGain(); out.gain.value = 0;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 2.5; comp.attack.value = .02; comp.release.value = .3;
    this.bus = ctx.createGain(); this.bus.gain.value = 2.4;
    const wet = ctx.createGain(); wet.gain.value = .5;
    const rev = ctx.createConvolver(); rev.buffer = this.room(ctx);
    this.bus.connect(comp); this.bus.connect(rev); rev.connect(wet); wet.connect(comp); comp.connect(out); out.connect(ctx.destination);
    const files = await this.preload();
    this.buf = {};
    await Promise.all(SAMPLES.map(async (n, i) => {
      let b = null;
      if (files[i]) try { b = await ctx.decodeAudioData(files[i].slice(0)); } catch { }
      this.buf[n] = b || this.synth(ctx, sampleMidi(n), LEVEL[n]);
    }));
    this.score = buildScore();
  }
  room(ctx) { // 小木屋裡的柔和殘響
    const sr = ctx.sampleRate, n = sr * 2.8 | 0, b = ctx.createBuffer(2, n, sr);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c); let lp = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr, k = .5 * Math.exp(-t * 1.6) + .06;
        lp += k * ((Math.random() * 2 - 1) - lp);
        d[i] = lp * Math.exp(-t * 2.3) * Math.min(1, t / .012);
      }
    }
    return b;
  }
  synth(ctx, m, level) {
    const sr = ctx.sampleRate, n = sr * 5 | 0, b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0), f = 440 * 2 ** ((m - 69) / 12);
    for (let p = 1; p < 14; p++) {
      const fp = f * p * Math.sqrt(1 + .0004 * p * p); if (fp > 9000) break;
      const a = Math.exp(-.42 * p) , w = 2 * Math.PI * fp / sr, r = Math.exp(-(.5 + f / 900 + p * .35) / sr);
      let y1 = 0, y2 = -Math.sin(w) * a, k = 2 * Math.cos(w) * r;
      for (let i = 0; i < n; i++) { const y = k * y1 - r * r * y2; y2 = y1; y1 = y; d[i] += y * Math.min(1, i / 90); }
    }
    let e = 0; for (let i = 0; i < sr; i++) e += d[i] * d[i];
    const g = level / Math.sqrt(e / sr); for (let i = 0; i < n; i++) d[i] *= g;
    return b;
  }
  note(e, at) {
    const ctx = this.ctx, n = SAMPLES.reduce((a, b) => Math.abs(sampleMidi(b) - e.m) < Math.abs(sampleMidi(a) - e.m) ? b : a);
    const src = ctx.createBufferSource(), g = ctx.createGain(), lp = ctx.createBiquadFilter(), pan = ctx.createStereoPanner?.();
    src.buffer = this.buf[n]; src.playbackRate.value = 2 ** ((e.m - sampleMidi(n)) / 12);
    const v = e.vel ** 1.5 * (.045 / LEVEL[n]) ** .55, off = Math.max(at + .1, at + e.end - e.t);
    g.gain.setValueAtTime(v, at); g.gain.setValueAtTime(v, off); g.gain.setTargetAtTime(0, off, e.line === 'left' ? .16 : .2);
    lp.type = 'lowpass'; lp.frequency.value = 1100 + 7500 * e.vel * e.vel + (e.m > 72 ? 1400 : 0); lp.Q.value = .3;
    src.connect(g); g.connect(lp);
    if (pan) { pan.pan.value = Math.max(-.35, Math.min(.35, (e.m - 62) / 60)); lp.connect(pan); pan.connect(this.bus); } else lp.connect(this.bus);
    src.start(at); src.stop(off + 1.6);
  }
  hiss(at, len, type, freq, q, vol, attack = .003) { // 一小段濾過的雜訊
    const ctx = this.ctx, n = Math.max(64, ctx.sampleRate * len | 0), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.min(1, i / (attack * ctx.sampleRate)) * (1 - i / n) ** 2.5;
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = b; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = vol;
    s.connect(f); f.connect(g); g.connect(this.bus); s.start(at);
  }
  thud(at, freq, vol, len) {
    const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(freq * 1.5, at); o.frequency.exponentialRampToValueAtTime(freq, at + .05);
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + .006); g.gain.exponentialRampToValueAtTime(.0004, at + len); o.connect(g); g.connect(this.bus); o.start(at); o.stop(at + len + .05);
  }
  effect(kind, open) { // 場景互動的輕聲響；琴聲關著時不出聲
    if (!this.on || !this.playing) return;
    const t = this.ctx.currentTime + .02, r = Math.random;
    if (kind === 'tree') { this.hiss(t + .05, .5, 'lowpass', 900, .3, .10, .06); this.hiss(t + .75, .55, 'lowpass', 420, .4, .16, .03); }
    if (kind === 'snow') this.hiss(t, .32, 'lowpass', 620, .3, .07, .05);
    if (kind === 'fire') { this.thud(t, 95, .07, .16); for (let i = 0; i < 16; i++) this.hiss(t + .1 + r() * r() * 3.4, .006 + r() * .02, 'bandpass', 1400 + r() * 3200, 1.2, .04 + r() * .11, .0005); }
    if (kind === 'door') { this.hiss(t, .03, 'bandpass', 1900, 2, .10, .001); const e = open ? t + .06 : t + 1.4; this.thud(e, open ? 130 : 82, open ? .05 : .15, .22); if (!open) this.hiss(e + .03, .03, 'bandpass', 1500, 2, .10, .001); }
  }
  tick() {
    const ev = this.score.events, now = this.ctx.currentTime;
    while (this.base + ev[this.i].t < now + 2.5) {
      const at = this.base + ev[this.i].t;
      if (at > now - .25) this.note(ev[this.i], Math.max(now + .01, at)); // 太晚的音就略過，不擠在一起
      if (++this.i === ev.length) { this.i = 0; this.base += this.score.length; }
    }
  }
  async play() { // 必須由點擊觸發
    this.on = true;
    if (!this.ready) {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      ctx.resume();
      this.ready = this.setup(ctx).then(() => { this.i = 0; this.base = ctx.currentTime + .5; });
      this.ready.catch(() => { this.ready = null; });
    }
    this.ctx?.resume(); clearTimeout(this.sleep);
    await this.ready;
    if (!this.on) return;
    await this.ctx.resume();
    if (!this.i) this.base = this.ctx.currentTime + .5;
    clearInterval(this.timer); this.timer = setInterval(() => this.tick(), 200); this.tick();
    this.playing = true; this.fade(this.level, 1.2);
  }
  pause() {
    this.on = this.playing = false;
    if (!this.master) return;
    this.fade(0, .5);
    this.sleep = setTimeout(() => { if (!this.on) { clearInterval(this.timer); this.ctx.suspend(); } }, 900);
  }
  fade(v, s) { const g = this.master.gain, t = this.ctx.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(v, t + s); }
}
const root = typeof window === 'undefined' ? globalThis : window;
root.NoelPiano = NoelPiano; root.buildNoel = buildScore;
}
