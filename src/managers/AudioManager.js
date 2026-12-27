/**
 * Cinematic procedural Web Audio engine. Every sound effect and the dynamic synthwave
 * soundtrack are synthesised at runtime (zero external audio files).
 *
 * Graph:
 *   sfx   ─┬─> compressor -> master -> destination
 *   music ─┤
 *   space ─┘ (feedback echo send for pads, pulses, chimes & atmospheric depth)
 */

/** Pure helper (unit-tested): final gain values for the three buses. */
export function computeGains(settings) {
  return {
    master: settings.muted ? 0 : settings.masterVolume,
    music: settings.musicVolume * 0.52,
    sfx: settings.sfxVolume,
  };
}

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

// Dark synthwave progression (F#m -> D -> A -> E feels huge & cinematic)
const BARS = [
  { root: 42, chord: [0, 3, 7, 12], arp: [0, 3, 7, 12, 15, 12, 7, 3] }, // F#m
  { root: 38, chord: [0, 4, 7, 12], arp: [0, 4, 7, 11, 14, 11, 7, 4] }, // Dmaj7
  { root: 45, chord: [0, 4, 7, 12], arp: [0, 4, 7, 12, 16, 12, 7, 4] }, // A
  { root: 40, chord: [0, 4, 7, 12], arp: [0, 4, 7, 12, 14, 12, 7, 4] }, // E
];

export class AudioManager {
  constructor(settings) {
    this.settings = settings;
    this.ctx = null;
    this.master = null;
    this.comp = null;
    this.musicBus = null;
    this.sfxBus = null;
    this.delaySend = null;
    this.noiseBuffer = null;
    this.mode = 'off'; // 'menu' | 'game' | 'off'
    this.intensity = 0;
    this.paused = false;
    this.timer = null;
    this.step = 0;
    this.nextTime = 0;
    this._lastPlayed = new Map();
  }

  /** Must be called from a user gesture. Safe to call repeatedly. */
  unlock() {
    const Ctor = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Ctor) return;
    if (!this.ctx) {
      try {
        this.ctx = new Ctor();
      } catch {
        return;
      }
      this.master = this.ctx.createGain();
      this.comp = this.ctx.createDynamicsCompressor();
      this.comp.threshold.value = -14;
      this.comp.knee.value = 18;
      this.comp.ratio.value = 4;
      this.comp.attack.value = 0.005;
      this.comp.release.value = 0.14;

      this.musicBus = this.ctx.createGain();
      this.sfxBus = this.ctx.createGain();

      // Subtle atmospheric delay send (creates a spacious sci-fi hall feel without heavy convolution)
      this.delaySend = this.ctx.createGain();
      this.delaySend.gain.value = 0.28;
      const delay = this.ctx.createDelay(1.0);
      delay.delayTime.value = 0.28;
      const fb = this.ctx.createGain();
      fb.gain.value = 0.34;
      const damp = this.ctx.createBiquadFilter();
      damp.type = 'lowpass';
      damp.frequency.value = 2600;
      const wet = this.ctx.createGain();
      wet.gain.value = 0.38;

      this.delaySend.connect(delay);
      delay.connect(damp);
      damp.connect(fb);
      fb.connect(delay);
      damp.connect(wet);
      wet.connect(this.comp);

      this.musicBus.connect(this.comp);
      this.sfxBus.connect(this.comp);
      this.comp.connect(this.master);
      this.master.connect(this.ctx.destination);

      const len = this.ctx.sampleRate;
      this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

      this.applySettings(this.settings);
      this._syncMusic();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  applySettings(settings) {
    this.settings = settings;
    if (!this.ctx) return;
    const g = computeGains(settings);
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(g.master, t, 0.02);
    this.musicBus.gain.setTargetAtTime(g.music * (this.paused ? 0.28 : 1), t, 0.06);
    this.sfxBus.gain.setTargetAtTime(g.sfx, t, 0.02);
  }

  suspend() {
    if (this.ctx && this.ctx.state === 'running') this.ctx.suspend().catch(() => {});
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  setPaused(paused) {
    this.paused = paused;
    this.applySettings(this.settings);
  }

  setMusic(mode) {
    this.mode = mode;
    this._syncMusic();
  }

  setIntensity(value) {
    this.intensity = Math.max(0, Math.min(1, value));
  }

  _syncMusic() {
    if (!this.ctx) return;
    if (this.mode === 'off') {
      if (this.timer) { clearInterval(this.timer); this.timer = null; }
      return;
    }
    if (!this.timer) {
      this.step = 0;
      this.nextTime = this.ctx.currentTime + 0.1;
      this.timer = setInterval(() => this._schedule(), 36);
    }
  }

  _schedule() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const game = this.mode === 'game';
    const bpm = game ? 116 + this.intensity * 26 : 84;
    const stepDur = 60 / bpm / 4;
    if (this.nextTime < this.ctx.currentTime - 0.5) this.nextTime = this.ctx.currentTime + 0.05;
    while (this.nextTime < this.ctx.currentTime + 0.14) {
      this._playStep(this.step, this.nextTime, stepDur, game);
      this.nextTime += stepDur;
      this.step = (this.step + 1) % 64;
    }
  }

  _playStep(step, t, stepDur, game) {
    const bar = BARS[Math.floor(step / 16) % BARS.length];
    const s = step % 16;
    const inten = this.intensity;

    // Warm detuned analog pad chord at the start of every bar
    if (s === 0) {
      const padVol = game ? 0.036 : 0.044;
      const cutoff = game ? 550 + inten * 900 : 750;
      for (const iv of [0, 7, 12]) {
        const freq = mtof(bar.root + 12 + iv);
        this._voice('sawtooth', freq * 0.996, t, stepDur * 16.5, padVol, this.musicBus, 0.45, cutoff, 0.35);
        this._voice('triangle', freq * 1.004, t, stepDur * 16.5, padVol * 0.8, this.musicBus, 0.45, cutoff * 1.1, 0.25);
      }
    }

    if (game) {
      // Four-on-the-floor punchy synthwave kick
      if (s % 4 === 0) this._kick(t, 0.42);
      // Gated snare/clap on beats 2 & 4
      if (s === 4 || s === 12) this._snare(t, 0.14 + inten * 0.1);
      // Driving 8th-note filtered bassline (sidechain-like duck on kick steps)
      if (s % 2 === 0) {
        const duck = s % 4 === 0 ? 0.52 : 1;
        const octave = s % 8 === 6 && inten > 0.35 ? 12 : 0;
        const cutoff = 260 + inten * 520;
        this._bass(mtof(bar.root + octave), t, stepDur * 1.75, 0.13 * duck, cutoff);
      }
      // Hi-hats scale with tension
      if (s % 2 === 1 && inten > 0.08) this._hat(t, 0.035 + inten * 0.03, 0.04);
      if (s === 14 && inten > 0.45) this._hat(t, 0.055, 0.14);
      // Shimmering synthwave arpeggio
      const arpNote = bar.arp[s % bar.arp.length];
      if (inten > 0.12 || s % 2 === 0) {
        const arpCut = 1100 + inten * 2400;
        this._voice(
          'sawtooth',
          mtof(bar.root + 24 + arpNote),
          t,
          stepDur * (inten > 0.5 ? 0.95 : 1.15),
          0.022 + inten * 0.015,
          this.musicBus,
          0.004,
          arpCut,
          0.42,
        );
      }
    } else {
      // Atmospheric menu pulse & crystalline chimes
      if (s === 0) this._kick(t, 0.16);
      if (s % 4 === 0) {
        const note = bar.arp[(s / 4) % bar.arp.length];
        this._voice('sine', mtof(bar.root + 24 + note), t, stepDur * 3.8, 0.045, this.musicBus, 0.02, 0, 0.55);
      }
    }
  }

  // ---------- low-level synthesis ----------

  _voice(type, freq, t, dur, vol, dest, attack = 0.005, lowpass = 0, send = 0) {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = o;
    if (lowpass) {
      const f = this.ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(lowpass, t);
      f.Q.value = 1.4;
      o.connect(f);
      node = f;
    }
    node.connect(g);
    g.connect(dest);
    if (send > 0 && this.delaySend) {
      const sg = this.ctx.createGain();
      sg.gain.value = send;
      g.connect(sg);
      sg.connect(this.delaySend);
    }
    o.start(t);
    o.stop(t + dur + 0.06);
  }

  _bass(freq, t, dur, vol, cutoff) {
    const o = this.ctx.createOscillator();
    const sub = this.ctx.createOscillator();
    const flt = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(freq, t);
    sub.type = 'sine';
    sub.frequency.setValueAtTime(freq * 0.5, t);
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(cutoff * 2.2, t);
    flt.frequency.exponentialRampToValueAtTime(Math.max(120, cutoff * 0.6), t + dur);
    flt.Q.value = 2.5;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(flt);
    sub.connect(flt);
    flt.connect(g);
    g.connect(this.musicBus);
    o.start(t); sub.start(t);
    o.stop(t + dur + 0.03); sub.stop(t + dur + 0.03);
  }

  _kick(t, vol = 0.36) {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(165, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.14);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    o.connect(g);
    g.connect(this.musicBus);
    o.start(t);
    o.stop(t + 0.24);
  }

  _snare(t, vol = 0.18) {
    this._noise(t, 0.16, vol, 'bandpass', 1800, 900, this.musicBus);
    this._voice('triangle', 195, t, 0.1, vol * 0.7, this.musicBus, 0.003);
  }

  _hat(t, vol, dur = 0.04) {
    this._noise(t, dur, vol, 'highpass', 7800, 7200, this.musicBus);
  }

  _tone({ f, f2 = 0, type = 'sine', dur = 0.15, vol = 0.25, delay = 0, attack = 0.004, send = 0 }) {
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(this.sfxBus);
    if (send > 0 && this.delaySend) {
      const sg = this.ctx.createGain();
      sg.gain.value = send;
      g.connect(sg);
      sg.connect(this.delaySend);
    }
    o.start(t);
    o.stop(t + dur + 0.04);
  }

  _noise(t, dur, vol, filter, f1, f2, dest = this.sfxBus) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const flt = this.ctx.createBiquadFilter();
    flt.type = filter;
    flt.frequency.setValueAtTime(f1, t);
    if (f2 !== f1) flt.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(flt);
    flt.connect(g);
    g.connect(dest);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.03);
  }

  /**
   * Play a named effect. Optional `param` adds combo pitch escalation or intensity variation.
   */
  play(name, param = 0) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const gap = name === 'bolt' ? 0.095 : name === 'kill' ? 0.04 : name === 'graze' ? 0.06 : 0.02;
    if (now - (this._lastPlayed.get(name) ?? -1) < gap) return;
    this._lastPlayed.set(name, now);
    const t = now;
    const pitchBoost = Math.pow(1.03, Math.min(20, Math.max(0, param)));

    switch (name) {
      case 'hover':
        this._tone({ f: 980, f2: 1120, type: 'sine', dur: 0.03, vol: 0.035 });
        break;
      case 'click':
        this._tone({ f: 740, f2: 1080, type: 'triangle', dur: 0.055, vol: 0.1 });
        break;
      case 'back':
        this._tone({ f: 520, f2: 310, type: 'triangle', dur: 0.075, vol: 0.1 });
        break;
      case 'start':
        [370, 466, 554, 740].forEach((f, i) => this._tone({ f, type: 'triangle', dur: 0.22, vol: 0.14, delay: i * 0.065, send: 0.35 }));
        this._tone({ f: 185, f2: 92, type: 'sawtooth', dur: 0.38, vol: 0.12 });
        break;
      case 'orb':
        this._tone({ f: 740 * pitchBoost, f2: 1108 * pitchBoost, type: 'sine', dur: 0.11, vol: 0.15, send: 0.3 });
        this._tone({ f: 1480 * pitchBoost, dur: 0.16, vol: 0.07, delay: 0.04, send: 0.4 });
        break;
      case 'graze':
        this._noise(t, 0.14, 0.22, 'bandpass', 2400, 6200);
        this._tone({ f: 1100 * pitchBoost, f2: 1900 * pitchBoost, type: 'triangle', dur: 0.1, vol: 0.12, send: 0.25 });
        break;
      case 'repair':
        this._tone({ f: 523, f2: 659, type: 'triangle', dur: 0.18, vol: 0.18, send: 0.35 });
        this._tone({ f: 784, f2: 1046, type: 'sine', dur: 0.24, vol: 0.18, delay: 0.09, send: 0.45 });
        break;
      case 'shard':
        this._tone({ f: 1046, f2: 1318, type: 'triangle', dur: 0.12, vol: 0.14, send: 0.4 });
        this._tone({ f: 1568, dur: 0.22, vol: 0.12, delay: 0.06, send: 0.45 });
        break;
      case 'hit':
        this._noise(t, 0.36, 0.55, 'lowpass', 2400, 120);
        this._noise(t, 0.12, 0.32, 'highpass', 3200, 1800);
        this._tone({ f: 160, f2: 34, type: 'sawtooth', dur: 0.34, vol: 0.35 });
        this._tone({ f: 95, f2: 28, type: 'sine', dur: 0.4, vol: 0.38 });
        break;
      case 'kill':
        this._noise(t, 0.16, 0.26, 'bandpass', 1800 + Math.random() * 800, 320);
        this._tone({ f: (220 + Math.random() * 60) * pitchBoost, f2: 62, type: 'triangle', dur: 0.14, vol: 0.16 });
        this._tone({ f: 92, f2: 36, type: 'sine', dur: 0.12, vol: 0.18 });
        break;
      case 'dash':
        this._noise(t, 0.22, 0.26, 'bandpass', 400, 3800);
        this._tone({ f: 220, f2: 880, type: 'triangle', dur: 0.18, vol: 0.16, send: 0.28 });
        this._tone({ f: 110, f2: 45, type: 'sine', dur: 0.2, vol: 0.2 });
        break;
      case 'dasher_lock':
        this._tone({ f: 440, f2: 1480, type: 'sawtooth', dur: 0.22, vol: 0.075 });
        break;
      case 'dasher_dash':
        this._noise(t, 0.18, 0.22, 'bandpass', 1400, 350);
        this._tone({ f: 260, f2: 70, type: 'triangle', dur: 0.16, vol: 0.14 });
        break;
      case 'pulse':
        this._tone({ f: 190, f2: 32, type: 'sine', dur: 0.72, vol: 0.58 });
        this._tone({ f: 340, f2: 52, type: 'sawtooth', dur: 0.48, vol: 0.2 });
        this._noise(t, 0.48, 0.36, 'lowpass', 3600, 120);
        this._tone({ f: 520, f2: 1760, type: 'triangle', dur: 0.36, vol: 0.12, send: 0.5 });
        break;
      case 'shield':
        this._tone({ f: 260, f2: 580, type: 'triangle', dur: 0.4, vol: 0.2, send: 0.4 });
        this._tone({ f: 266, f2: 590, type: 'sine', dur: 0.44, vol: 0.18, send: 0.45 });
        break;
      case 'denied':
        this._tone({ f: 160, type: 'sawtooth', dur: 0.06, vol: 0.07 });
        this._tone({ f: 120, type: 'sawtooth', dur: 0.08, vol: 0.07, delay: 0.065 });
        break;
      case 'surge':
        [185, 277, 185].forEach((f, i) => this._tone({ f, f2: f * 0.92, type: 'sawtooth', dur: 0.14, vol: 0.13, delay: i * 0.16, send: 0.35 }));
        break;
      case 'heartbeat':
        this._tone({ f: 74, f2: 38, type: 'sine', dur: 0.12, vol: 0.2 });
        this._tone({ f: 68, f2: 34, type: 'sine', dur: 0.14, vol: 0.16, delay: 0.17 });
        break;
      case 'tick':
        this._tone({ f: 1120, type: 'triangle', dur: 0.045, vol: 0.11, send: 0.2 });
        break;
      case 'levelup':
        [440, 554, 659, 880, 1108].forEach((f, i) => this._tone({ f, type: 'triangle', dur: 0.32, vol: 0.18, delay: i * 0.08, send: 0.45 }));
        break;
      case 'achievement':
        [740, 932, 1108, 1480].forEach((f, i) => this._tone({ f, type: 'sine', dur: 0.38, vol: 0.17, delay: i * 0.095, send: 0.5 }));
        break;
      case 'gameover':
        this._tone({ f: 340, f2: 46, type: 'sawtooth', dur: 1.15, vol: 0.24, send: 0.4 });
        this._tone({ f: 120, f2: 28, type: 'sine', dur: 1.0, vol: 0.32 });
        this._noise(t, 0.85, 0.32, 'lowpass', 2200, 90);
        break;
      case 'bolt':
        this._tone({ f: 920 + Math.random() * 140, f2: 380, type: 'triangle', dur: 0.06, vol: 0.05 });
        break;
      case 'powerup':
        [523, 659, 784, 1047].forEach((f, i) => this._tone({ f, type: 'triangle', dur: 0.16, vol: 0.15, delay: i * 0.045, send: 0.35 }));
        break;
      case 'overdrive':
        [440, 554, 659, 880, 1108].forEach((f, i) => this._tone({ f, type: 'sawtooth', dur: 0.24, vol: 0.1, delay: i * 0.04, send: 0.4 }));
        this._tone({ f: 140, f2: 520, type: 'sine', dur: 0.45, vol: 0.18 });
        break;
      case 'boss_warning':
        [98, 92, 98].forEach((f, i) => this._tone({ f, f2: f * 0.94, type: 'sawtooth', dur: 0.42, vol: 0.2, delay: i * 0.48, send: 0.45 }));
        break;
      case 'boss_hit':
        this._tone({ f: 180 + Math.random() * 50, f2: 75, type: 'triangle', dur: 0.08, vol: 0.09 });
        break;
      case 'boss_die':
        this._tone({ f: 220, f2: 28, type: 'sawtooth', dur: 1.2, vol: 0.32, send: 0.55 });
        this._tone({ f: 110, f2: 24, type: 'sine', dur: 1.1, vol: 0.4 });
        this._noise(t, 0.95, 0.42, 'lowpass', 3200, 80);
        [523, 659, 784, 1047].forEach((f, i) => this._tone({ f, type: 'triangle', dur: 0.36, vol: 0.16, delay: 0.25 + i * 0.09, send: 0.5 }));
        break;
      default: break;
    }
  }

  dispose() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.ctx) this.ctx.close().catch(() => {});
    this.ctx = null;
  }
}
