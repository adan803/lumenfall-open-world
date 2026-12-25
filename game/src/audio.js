// All sound is synthesised with WebAudio: a generative music-box score,
// birdsong by day, crickets by night, footsteps, sword, stars and fanfares.
export class GameAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.nextNote = 0;
    this.step = 0;
  }

  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
    // A soft echo makes the music box feel like it rings across the valley.
    this.echo = this.ctx.createDelay(1);
    this.echo.delayTime.value = 0.34;
    const fb = this.ctx.createGain(); fb.gain.value = 0.32;
    const wet = this.ctx.createGain(); wet.gain.value = 0.24;
    this.echo.connect(fb).connect(this.echo);
    this.echo.connect(wet).connect(this.master);
    this.nextNote = this.ctx.currentTime + 0.2;
  }

  tone(freq, { type = 'sine', dur = 0.5, vol = 0.2, at = 0, slide = 0, echo = false } = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + at;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(this.master);
    if (echo) gain.connect(this.echo);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  noise({ dur = 0.2, vol = 0.15, freq = 900, at = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + at;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource(); src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass'; filter.frequency.value = freq; filter.Q.value = 0.8;
    const gain = this.ctx.createGain(); gain.gain.value = vol;
    src.connect(filter).connect(gain).connect(this.master);
    src.start(t0);
  }

  // A slow pentatonic music-box melody over a warm pad, generated forever.
  updateMusic(isNight) {
    if (!this.ctx || this.muted) return;
    const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.7];
    const chords = [[261.6, 329.6, 392], [220, 261.6, 329.6], [174.6, 220, 261.6], [196, 246.9, 392]];
    while (this.nextNote < this.ctx.currentTime + 0.6) {
      const at = this.nextNote - this.ctx.currentTime;
      if (this.step % 8 === 0) {
        for (const f of chords[(this.step / 8 | 0) % 4]) {
          this.tone(f, { type: 'triangle', dur: 3.6, vol: 0.045, at });
        }
      }
      if (Math.random() < 0.82) {
        const note = scale[Math.floor(Math.random() * scale.length)] * (isNight ? 0.5 : 1);
        this.tone(note, { dur: 1.5, vol: 0.11, at, echo: true });
      }
      this.step++;
      this.nextNote += isNight ? 0.62 : 0.46;
    }
  }

  bird() {
    const base = 2400 + Math.random() * 1400;
    for (let i = 0; i < 3; i++) {
      this.tone(base + Math.random() * 500, { dur: 0.14, vol: 0.035, at: i * 0.16, slide: 700 });
    }
  }

  cricket() {
    for (let i = 0; i < 5; i++) this.tone(4300, { dur: 0.05, vol: 0.016, at: i * 0.09 });
  }

  footstep(running) { this.noise({ dur: 0.09, vol: running ? 0.1 : 0.06, freq: 420 }); }
  gallop() { this.noise({ dur: 0.08, vol: 0.13, freq: 300 }); this.noise({ dur: 0.08, vol: 0.1, freq: 260, at: 0.13 }); }
  splash() { this.noise({ dur: 0.3, vol: 0.12, freq: 1400 }); }
  sword() { this.noise({ dur: 0.22, vol: 0.16, freq: 2600 }); this.tone(1500, { dur: 0.18, vol: 0.04, slide: -900 }); }
  hit() { this.tone(190, { type: 'square', dur: 0.16, vol: 0.12, slide: -90 }); this.noise({ dur: 0.14, vol: 0.14, freq: 700 }); }
  hurt() { this.tone(320, { type: 'sawtooth', dur: 0.25, vol: 0.1, slide: -170 }); }
  star() {
    [1318.5, 1568, 2093, 2637].forEach((f, i) =>
      this.tone(f, { dur: 0.9, vol: 0.13, at: i * 0.09, echo: true }));
  }
  fanfare() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
      this.tone(f, { type: 'triangle', dur: 1.1, vol: 0.16, at: i * 0.14, echo: true }));
    this.tone(1318.5, { dur: 1.8, vol: 0.14, at: 0.58, echo: true });
  }
  talk() { this.tone(740 + Math.random() * 220, { type: 'triangle', dur: 0.09, vol: 0.05 }); }
  beacon() {
    [392, 523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) =>
      this.tone(f, { dur: 2.2, vol: 0.13, at: i * 0.22, echo: true }));
  }
}
