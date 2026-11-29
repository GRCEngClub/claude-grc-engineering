// The soundtrack for the README video, synthesized from scratch: no samples, no dependencies.
//
// synth(cues, duration) takes the sound cues index.html exposes (window.cues()) and returns a
// stereo 16-bit WAV. Music and effects are both written here; their timing comes from the cues,
// so moving something in the picture moves its sound with it.

const SR = 44100;
const TAU = Math.PI * 2;
const hz = midi => 440 * Math.pow(2, (midi - 69) / 12);

const WAVE = {
  sin: p => Math.sin(TAU * p),
  tri: p => 1 - 4 * Math.abs(p - 0.5),
  sq: p => (p < 0.5 ? 1 : -1),
  pulse: p => (p < 0.25 ? 1 : -1),
  saw: p => 2 * p - 1,
};

export function synth(cues, duration) {
  const N = Math.ceil(duration * SR), L = new Float32Array(N), R = new Float32Array(N);
  let seed = 20261129;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

  // One note or noise burst. f, lp and env may be numbers or functions of progress (0 to 1).
  function voice({ t, dur, f = 440, wave = 'sin', vol = 0.1, att = 0.004, curve = 3, lp = 0, hp = 0, pan = 0, env }) {
    const n0 = Math.round(t * SR), n = Math.round(dur * SR);
    const gl = vol * Math.cos((pan + 1) * Math.PI / 4) * Math.SQRT2, gr = vol * Math.sin((pan + 1) * Math.PI / 4) * Math.SQRT2;
    let ph = 0, lo = 0, hi = 0;
    for (let i = 0; i < n; i++) {
      const k = n0 + i;
      if (k < 0) continue;
      if (k >= N) break;
      const u = i / n;
      ph += (typeof f === 'function' ? f(u) : f) / SR;
      let s = wave === 'noise' ? rnd() * 2 - 1 : WAVE[wave](ph - Math.floor(ph));
      if (lp) { const c = typeof lp === 'function' ? lp(u) : lp; lo += (1 - Math.exp(-TAU * c / SR)) * (s - lo); s = lo; }
      if (hp) { hi += (1 - Math.exp(-TAU * hp / SR)) * (s - hi); s -= hi; }
      const e = (env ? env(u) : Math.pow(1 - u, curve)) * Math.min(1, i / (att * SR)) * Math.min(1, (n - i) / (0.004 * SR));
      L[k] += s * e * gl; R[k] += s * e * gr;
    }
  }
  const note = (t, midi, o = {}) => voice({ t, f: hz(midi), wave: 'pulse', lp: 2600, dur: 0.22, vol: 0.06, curve: 2.5, ...o });
  const click = (t, vol = 0.05, tone = 3000) => voice({ t, dur: 0.012, wave: 'noise', lp: tone, hp: 900, vol, curve: 2 });
  const whoosh = (t, dur, from, to, vol = 0.05) => voice({ t, dur, wave: 'noise', lp: u => from * Math.pow(to / from, u), hp: 200, vol, att: dur * 0.3, env: u => Math.sin(Math.PI * u) });
  const first = k => cues.find(c => c.k === k)?.t;

  /* ── effects ── */
  for (const c of cues) {
    const t = c.t;
    switch (c.k) {
      case 'click': click(t - 0.02, 0.2, 2200); click(t + 0.06, 0.13, 3200); break;             // mouse down, up
      case 'key': click(t, 0.05 + rnd() * 0.03, 2400 + rnd() * 2400); break;
      case 'send': note(t, 72, { vol: 0.05, dur: 0.09 }); note(t + 0.07, 79, { vol: 0.05, dur: 0.16 }); break;
      case 'close': whoosh(t, 0.5, 3000, 250, 0.07); break;
      case 'open': whoosh(t, 0.6, 300, 4000, 0.06); break;
      case 'spawn': [72, 76, 79, 84].forEach((m, i) => note(t + i * 0.06, m, { vol: 0.07, dur: 0.14 })); break;
      case 'hop': {
        const big = Math.min(1, c.h / 240);
        voice({ t, dur: 0.1 + 0.08 * big, wave: 'sq', f: u => (300 + 80 * big) * Math.pow(2, u * (0.7 + 0.5 * big)), lp: 3200, vol: 0.05 + 0.03 * big, curve: 1.5 });
        break;
      }
      case 'land': voice({ t, dur: 0.09, wave: 'sin', f: u => 130 * Math.pow(0.45, u), vol: 0.16, curve: 2 }); voice({ t, dur: 0.05, wave: 'noise', lp: 700, vol: 0.06, curve: 2 }); break;
      case 'walk': for (let i = 0; i < 9; i++) { const s = t + (i + 0.5) / 9 * c.d; voice({ t: s, dur: 0.05, wave: 'sin', f: i % 2 ? 190 : 150, vol: 0.09, curve: 2 }); click(s, 0.03, 1500); }
        voice({ t, dur: c.d, wave: 'noise', lp: u => 900 + 2600 * u, hp: 500, vol: 0.035, env: u => Math.min(1, u * 8) * Math.min(1, (1 - u) * 12) });   // the line being drawn
        break;
      case 'find': if (c.crit) { note(t, 69, { vol: 0.09, dur: 0.1, wave: 'sq' }); note(t + 0.09, 63, { vol: 0.09, dur: 0.22, wave: 'sq' }); }
        else { note(t, 76, { vol: 0.07, dur: 0.08 }); note(t + 0.07, 72, { vol: 0.07, dur: 0.16 }); }
        break;
      case 'fix': [72, 76, 79, 84].forEach((m, i) => note(t + i * 0.045, m, { vol: 0.075, dur: i === 3 ? 0.45 : 0.1, wave: 'tri', lp: 0 })); break;
      case 'scan': voice({ t, dur: 1.0, wave: 'sin', f: u => 500 + 900 * u, vol: 0.022, env: u => Math.sin(Math.PI * u) }); break;
      case 'meter': voice({ t, dur: 0.65, wave: 'tri', f: u => (c.up ? 520 : 330) * Math.pow(c.up ? 1.5 : 1.33, u), vol: 0.04, env: u => Math.sin(Math.PI * Math.min(1, u * 1.1)) });
        if (c.up) { note(t + 0.7, 84, { vol: 0.07, dur: 0.5, wave: 'tri', lp: 0 }); note(t + 0.7, 91, { vol: 0.04, dur: 0.5, wave: 'tri', lp: 0 }); }
        break;
      case 'bubble': voice({ t, dur: 0.07, wave: 'sin', f: u => 500 + 500 * u, vol: 0.09, curve: 1 }); break;
      case 'card': click(t, 0.05, 1800); break;
      case 'map': { const m = [76, 79, 84][c.i]; note(t, m, { vol: 0.09, dur: 0.4, wave: 'tri', lp: 0 }); note(t + 0.22, m + 7, { vol: 0.05, dur: 0.18 }); note(t + 0.32, m + 12, { vol: 0.05, dur: 0.25 }); break; }
      case 'tab': click(t, 0.06, 1500); voice({ t, dur: 0.05, wave: 'sin', f: 660, vol: 0.04, curve: 2 }); break;
      case 'strike': whoosh(t, 0.4, 600, 3500, 0.05); break;
      case 'cap': note(t, 79, { vol: 0.05, dur: 0.3, wave: 'tri', lp: 0 }); break;
      case 'line': voice({ t, dur: 0.014, wave: 'sq', f: 1250 + rnd() * 500, lp: 3000, vol: 0.011, curve: 1.5 }); break;
    }
  }

  /* ── the spreadsheet: a clock, and nothing else ── */
  const open = first('open'), close = first('close');
  for (let i = 0, t = 0.3; t < close; t += 0.5, i++) { click(t, 0.11, i % 2 ? 1300 : 1900); voice({ t, dur: 0.03, wave: 'sin', f: i % 2 ? 900 : 1150, vol: 0.07, curve: 2 }); }

  /* ── music: A minor, F, C, G at 120 bpm, adding a part with each chapter ── */
  const end = first('end'), m0 = open + 0.1, step = 0.25, bar = 2;
  const CHORDS = [[57, 60, 64], [53, 57, 60], [60, 64, 67], [55, 59, 62]];     // root, third, fifth
  const chapter = i => { const c = cues.find(x => x.k === 'chapter' && x.i === i); return c ? m0 + Math.ceil((c.t - m0) / bar) * bar : Infinity; };   // on the next bar line
  const ARP = [0, 2, 3, 2, 1, 2, 3, 2];
  for (let n = 0; m0 + n * step < end - 0.05; n++) {
    const t = m0 + n * step, ch = CHORDS[Math.floor(n / 16) % 4], eighth = n % 8, beat = Math.floor(n / 2) % 4;
    const tones = [ch[0], ch[1], ch[2], ch[0] + 12];
    const lift = Math.min(1, (t - m0) / 3);                                    // the arpeggio fades in
    note(t, tones[ARP[eighth]] + 12, { vol: 0.05 * lift, pan: n % 2 ? 0.35 : -0.35 });
    if (t >= chapter(0) && (n % 8 === 0 || n % 8 === 6)) voice({ t, f: hz(ch[0] - 24), wave: 'tri', dur: n % 8 ? 0.4 : 1.1, vol: 0.075, curve: 1.2, lp: 900 });
    if (t >= chapter(1)) {
      if (n % 2 === 0 && beat % 2 === 0) voice({ t, dur: 0.14, wave: 'sin', f: u => 125 * Math.pow(0.38, u), vol: 0.11, curve: 2 });   // kick
      if (n % 2 === 1) voice({ t, dur: 0.03, wave: 'noise', hp: 5000, vol: 0.02, curve: 2 });                                        // hat
    }
    if (t >= chapter(2) && n % 2 === 0 && beat % 2 === 1) voice({ t, dur: 0.1, wave: 'noise', lp: 3500, hp: 900, vol: 0.05, curve: 2.5 });   // snare
    if (t >= chapter(3) && n % 16 === 0) for (const m of tones) voice({ t, f: hz(m + 12), wave: 'sin', dur: 4.2, vol: 0.02, att: 0.6, env: u => Math.sin(Math.PI * u) });   // pad
  }

  /* ── the ending: hold, resolve, then the club's chord ── */
  const resolve = first('resolve'), morph = first('morph'), brand = first('brand');
  whoosh(end, 0.6, 3500, 300, 0.06);
  for (const m of [55, 60, 62]) voice({ t: end + 0.3, f: hz(m), wave: 'sin', dur: resolve - end, vol: 0.03, att: 0.5, env: u => Math.sin(Math.PI * u) });   // Gsus, waiting
  [60, 64, 67, 72].forEach((m, i) => note(resolve + i * 0.03, m, { vol: 0.06, dur: 1.4, wave: 'tri', lp: 0, curve: 2 }));
  voice({ t: morph, dur: brand - morph, wave: 'noise', lp: u => 300 * Math.pow(20, u), hp: 150, vol: 0.06, env: u => u * u });
  voice({ t: morph, dur: brand - morph, wave: 'saw', f: u => 110 * Math.pow(2, u), lp: 1800, vol: 0.035, env: u => u });
  voice({ t: brand, dur: 0.2, wave: 'sin', f: u => 140 * Math.pow(0.35, u), vol: 0.17, curve: 2 });
  voice({ t: brand, f: hz(36), wave: 'tri', dur: 3.4, vol: 0.1, curve: 1.3, lp: 700 });
  for (const m of [48, 55, 60, 64, 67, 74]) voice({ t: brand, f: hz(m), wave: 'saw', lp: 2400, dur: 3.4, vol: 0.024, curve: 1.6, pan: (m % 5 - 2) / 4 });
  [72, 76, 79, 84, 88, 91].forEach((m, i) => note(brand + 0.08 + i * 0.07, m, { vol: 0.055, dur: i === 5 ? 1.2 : 0.3, wave: 'tri', lp: 0, pan: i % 2 ? 0.4 : -0.4 }));

  /* ── master: peak-normalize, fade the tail, write the WAV ── */
  let peak = 0;
  for (let i = 0; i < N; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  const drive = 1.7 / (peak || 1), tail = 0.5 * SR, soft = x => Math.tanh(x) * 0.93;   // lift everything, round off the few loudest hits
  const wav = Buffer.alloc(44 + N * 4);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + N * 4, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); wav.writeUInt16LE(2, 22); wav.writeUInt32LE(SR, 24); wav.writeUInt32LE(SR * 4, 28);
  wav.writeUInt16LE(4, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(N * 4, 40);
  for (let i = 0; i < N; i++) {
    const fade = Math.min(1, (N - i) / tail);
    wav.writeInt16LE(Math.round(soft(L[i] * drive) * fade * 32767), 44 + i * 4);
    wav.writeInt16LE(Math.round(soft(R[i] * drive) * fade * 32767), 46 + i * 4);
  }
  return wav;
}
