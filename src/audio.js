/**
 * Tiny zero-asset soundtrack + sound effects engine built on Web Audio.
 * The music is a cheerful, original 4-bar holiday loop synthesized live.
 */

const NOTES = {
  G2: 98.0, A2: 110.0, F2: 87.31, C3: 130.81, E3: 164.81, G3: 196.0, A3: 220.0,
  B3: 246.94, C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0, A4: 440.0,
  B4: 493.88, C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.0,
  B5: 987.77, C6: 1046.5, D6: 1174.66, E6: 1318.51, G6: 1567.98, B6: 1975.53, C7: 2093.0,
};

// Each bar is 8 eighth-note steps. Original melody in C major.
const MELODY = [
  'E5', 'G5', 'C6', null, 'B5', 'G5', 'E5', 'G5',
  'A4', 'C5', 'E5', null, 'D5', 'C5', 'A4', 'C5',
  'F4', 'A4', 'C5', 'A4', 'F5', null, 'E5', 'D5',
  'D5', null, 'B4', 'D5', 'G5', null, 'D5', 'B4',
];
const BASS = ['C3', 'A2', 'F2', 'G2'];
const BELL = ['C6', 'E6', 'G6', 'C7'];
const COLLECT = ['C6', 'E6', 'G6', 'B6', 'D6', 'G6'];

export class AudioEngine {
  constructor(muted = false) {
    this.ctx = null;
    this.muted = muted;
    this.musicOn = false;
    this.paused = false;
    this.timer = null;
    this.step = 0;
    this.nextNoteTime = 0;
    this.stepDur = 60 / 132 / 2;
    this.noiseBuffer = null;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.85;
      this.master.connect(this.ctx.destination);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0.3;
      this.musicGain.connect(this.master);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.5;
      this.sfxGain.connect(this.master);

      // One second of white noise, reused for sleigh bells and whooshes.
      const len = this.ctx.sampleRate;
      this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

      // Gentle feedback echo on the music bus makes it feel more spacious.
      const delay = this.ctx.createDelay(0.5);
      delay.delayTime.value = 0.27;
      const feedback = this.ctx.createGain();
      feedback.gain.value = 0.18;
      const wet = this.ctx.createGain();
      wet.gain.value = 0.16;
      this.musicGain.connect(delay);
      delay.connect(feedback);
      feedback.connect(delay);
      delay.connect(wet);
      wet.connect(this.master);
      this.delaySend = this.ctx.createGain();
      this.delaySend.gain.value = 1;
      return true;
    } catch (err) {
      console.warn('Audio unavailable:', err);
      this.ctx = null;
      return false;
    }
  }

  setMuted(muted) {
    this.muted = muted;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(muted ? 0 : 0.85, now, 0.04);
  }

  // ---------------------------------------------------------------- music

  startMusic() {
    if (!this.ensure()) return;
    this.musicOn = true;
    this.paused = false;
    this.step = 0;
    const now = this.ctx.currentTime;
    this.musicGain.gain.cancelScheduledValues(now);
    this.musicGain.gain.setTargetAtTime(0.3, now, 0.05);
    this.nextNoteTime = now + 0.09;
    if (!this.timer) {
      this.timer = window.setInterval(() => this.schedule(), 55);
    }
  }

  stopMusic() {
    this.musicOn = false;
    this.paused = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  pauseMusic() {
    if (!this.ctx || !this.musicOn) return;
    this.paused = true;
    const now = this.ctx.currentTime;
    this.musicGain.gain.cancelScheduledValues(now);
    this.musicGain.gain.setTargetAtTime(0.0001, now, 0.08);
  }

  resumeMusic() {
    if (!this.ctx || !this.musicOn) return;
    this.paused = false;
    const now = this.ctx.currentTime;
    this.musicGain.gain.cancelScheduledValues(now);
    this.musicGain.gain.setTargetAtTime(0.3, now, 0.08);
    this.nextNoteTime = now + 0.08;
    if (!this.timer) {
      this.timer = window.setInterval(() => this.schedule(), 55);
    }
  }

  schedule() {
    if (!this.ctx || !this.musicOn || this.paused) return;
    const now = this.ctx.currentTime;
    if (this.nextNoteTime < now - 0.2) this.nextNoteTime = now + 0.05;
    while (this.nextNoteTime < now + 0.18) {
      this.playStep(this.step, this.nextNoteTime);
      this.step = (this.step + 1) % 32;
      this.nextNoteTime += this.stepDur;
    }
  }

  playStep(step, t) {
    const bar = Math.floor(step / 8);
    const inBar = step % 8;

    // Lead melody: plucky triangle + a soft sine an octave up.
    const noteName = MELODY[step];
    if (noteName) {
      const freq = NOTES[noteName];
      this.tone(freq, t, this.stepDur * 1.35, 'triangle', 0.2, null, this.musicGain);
      this.tone(freq * 2, t, this.stepDur * 0.7, 'sine', 0.055, null, this.musicGain);
    }

    // Bouncy bass on each quarter note.
    if (inBar % 2 === 0) {
      const bassFreq = NOTES[BASS[bar]];
      this.tone(bassFreq, t, this.stepDur * 1.7, 'triangle', 0.26, null, this.musicGain);
      this.tone(bassFreq / 2, t, this.stepDur * 1.5, 'sine', 0.16, null, this.musicGain);
    }

    // Jingly sleigh bells on the off-beats.
    if (inBar % 2 === 1) {
      this.noise(t, 0.09, 0.075, 'highpass', 5200, 7600, 0.6, this.musicGain);
      this.tone(NOTES[BELL[bar]], t, 0.12, 'sine', 0.055, null, this.musicGain);
    }

    // Warm chord pad at the start of each bar.
    if (inBar === 0) {
      const root = NOTES[BASS[bar]];
      const chord = [root * 2, root * 2 * 1.26, root * 2 * 1.5];
      for (const f of chord) {
        this.tone(f, t, this.stepDur * 7.2, 'sine', 0.035, null, this.musicGain, 0.35);
      }
    }
  }

  // ------------------------------------------------------------- sound fx

  jump() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(250, t, 0.2, 'sine', 0.22, 640);
    this.tone(500, t + 0.03, 0.14, 'triangle', 0.08, 980);
  }

  slide() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.noise(t, 0.3, 0.22, 'bandpass', 1500, 320, 0.9);
    this.tone(150, t, 0.24, 'sine', 0.12, 75);
  }

  lane() {
    if (!this.ctx) return;
    this.noise(this.ctx.currentTime, 0.1, 0.07, 'bandpass', 900, 1900, 1.2);
  }

  collect(combo = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const idx = ((combo % COLLECT.length) + COLLECT.length) % COLLECT.length;
    const f = NOTES[COLLECT[idx]] ?? 1046.5;
    this.tone(f, t, 0.14, 'sine', 0.2, null, this.sfxGain);
    this.tone(f * 1.5, t + 0.055, 0.2, 'triangle', 0.14, null, this.sfxGain);
    this.noise(t, 0.05, 0.04, 'highpass', 6000, 8000, 0.5, this.sfxGain);
  }

  power() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const seq = ['C5', 'E5', 'G5', 'C6', 'E6', 'G6', 'C7'];
    seq.forEach((n, i) => {
      this.tone(NOTES[n], t + i * 0.065, 0.28, 'triangle', 0.2, null, this.sfxGain);
      this.tone(NOTES[n] * 2, t + i * 0.065, 0.18, 'sine', 0.07, null, this.sfxGain);
    });
    this.noise(t, 0.5, 0.08, 'highpass', 5000, 8000, 0.4, this.sfxGain);
  }

  hit() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(180, t, 0.34, 'square', 0.22, 48);
    this.tone(110, t, 0.4, 'sawtooth', 0.13, 40);
    this.noise(t, 0.25, 0.32, 'lowpass', 1800, 180, 0.8);
  }

  caught() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const seq = [
      ['G4', 0, 0.24], ['E4', 0.26, 0.24], ['C4', 0.52, 0.24], ['G3', 0.8, 0.62],
    ];
    for (const [name, offset, dur] of seq) {
      const f = NOTES[name];
      this.tone(f, t + offset, dur, 'sawtooth', 0.12, f * 0.94, this.sfxGain, 0.2);
      this.tone(f / 2, t + offset, dur, 'triangle', 0.18, (f / 2) * 0.94, this.sfxGain, 0.2);
    }
    this.noise(t + 0.8, 0.5, 0.16, 'lowpass', 1200, 100, 0.5);
  }

  click() {
    if (!this.ensure()) return;
    this.tone(660, this.ctx.currentTime, 0.07, 'triangle', 0.12, 880, this.sfxGain);
  }

  // ------------------------------------------------------------ primitives

  tone(freq, start, dur, type = 'sine', vol = 0.15, endFreq = null, dest = null, attack = 0.012) {
    if (!this.ctx) return;
    if (!Number.isFinite(freq) || !Number.isFinite(start) || !Number.isFinite(dur)) return;
    const out = dest || this.sfxGain;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), start);
    if (endFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), start + dur);
    }
    const g = this.ctx.createGain();
    const a = Math.min(attack, dur * 0.5);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), start + a);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(g);
    g.connect(out);
    osc.start(start);
    osc.stop(start + dur + 0.04);
  }

  noise(start, dur, vol, filterType = 'bandpass', f0 = 1000, f1 = 1000, q = 0.8, dest = null) {
    if (!this.ctx || !this.noiseBuffer) return;
    const out = dest || this.sfxGain;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(f0, start);
    filter.frequency.exponentialRampToValueAtTime(Math.max(30, f1), start + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), start + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(out);
    src.start(start, Math.random() * 0.5);
    src.stop(start + dur + 0.04);
  }
}
