import { ShantyBand, type MusicMood } from "./music";

export type { MusicMood };

/** Synthesized sounds for Wrathwater (no audio files): cannons, hits, splashes, coins, and the sea. */
export class SeaAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private ambience: GainNode | null = null;
  /** Everything but the sea goes through this, for the effects volume. */
  private sfx: GainNode | null = null;
  private volumes = { master: 1, sfx: 1, ambience: 1 };
  private ambienceLevel = 1;

  /** Must be called from a click or key press before sound can play. */
  unlock() {
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
      } catch {
        return;
      }
      const ctx = this.ctx;
      this.master = ctx.createGain();
      this.master.gain.value = 0.55 * this.volumes.master;
      this.master.connect(ctx.destination);
      this.sfx = ctx.createGain();
      this.sfx.gain.value = this.volumes.sfx;
      this.sfx.connect(this.master);
      const len = ctx.sampleRate * 2;
      this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.startAmbience();
      this.startMusic();
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }

  dispose() {
    if (this.musicTimer) clearInterval(this.musicTimer);
    void this.ctx?.close();
    this.ctx = null;
  }

  /** Rolling waves: low-passed noise that swells slowly. */
  private startAmbience() {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 420;
    const gain = ctx.createGain();
    gain.gain.value = 0.12;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.12;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.06;
    lfo.connect(lfoGain).connect(gain.gain);
    src.connect(lp).connect(gain).connect(this.master!);
    src.start();
    lfo.start();
    this.ambience = gain;
  }

  setAmbience(volume: number) {
    this.ambienceLevel = volume;
    if (this.ambience && this.ctx) this.ambience.gain.setTargetAtTime(volume * 0.12 * this.volumes.ambience, this.ctx.currentTime, 0.5);
  }

  /** Overall, effects and sea volumes (0..1 each), from Settings. */
  setVolumes(master: number, sfx: number, ambience: number) {
    this.volumes = { master, sfx, ambience };
    if (!this.ctx) return;
    this.master?.gain.setTargetAtTime(0.55 * master, this.ctx.currentTime, 0.05);
    this.sfx?.gain.setTargetAtTime(sfx, this.ctx.currentTime, 0.05);
    this.setAmbience(this.ambienceLevel);
  }

  /** Where the sounds being played right now come from: -1 hard left .. 1 hard right (the engine sets it around each one). */
  private pan = 0;

  setPan(p: number) {
    this.pan = Math.max(-1, Math.min(1, p));
  }

  /** Where a sound goes: through a stereo panner when it comes from one side. */
  private dest(): AudioNode {
    const base = this.sfx ?? this.master!;
    const ctx = this.ctx;
    if (!ctx || Math.abs(this.pan) < 0.05 || !ctx.createStereoPanner) return base;
    const p = ctx.createStereoPanner();
    p.pan.value = this.pan;
    p.connect(base);
    return p;
  }

  private burst(volume: number, freq: number, q: number, duration: number, delay = 0) {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noise || volume < 0.01) return;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);
    src.connect(f).connect(g).connect(this.dest());
    src.start(t, Math.random(), duration + 0.05);
  }

  private tone(volume: number, from: number, to: number, duration: number, type: OscillatorType = "sine", delay = 0) {
    const ctx = this.ctx;
    if (!ctx || !this.master || volume < 0.01) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + duration);
    const g = ctx.createGain();
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);
    o.connect(g).connect(this.dest());
    o.start(t);
    o.stop(t + duration + 0.02);
  }

  /** A broadside: one boom per cannon, slightly staggered. */
  cannon(volume: number, count: number) {
    for (let i = 0; i < Math.min(count, 8); i++) {
      const d = i * 0.07 + Math.random() * 0.03;
      this.burst(volume * 0.9, 900, 0.7, 0.55, d);
      this.tone(volume * 0.8, 120, 38, 0.45, "sine", d);
    }
  }

  hit(volume: number) {
    this.burst(volume * 0.7, 2600, 1.5, 0.18);
    this.tone(volume * 0.35, 300, 90, 0.15, "triangle");
  }

  splash(volume: number) {
    this.burst(volume * 0.35, 1400, 0.6, 0.35);
  }

  sink(volume: number) {
    this.burst(volume, 500, 0.5, 2.2);
    this.tone(volume * 0.6, 90, 30, 2, "sine");
  }

  coin() {
    this.tone(0.18, 1320, 1320, 0.09, "square");
    this.tone(0.18, 1760, 1760, 0.16, "square", 0.08);
  }

  fanfare() {
    [523, 659, 784, 1047].forEach((f, i) => this.tone(0.16, f, f, 0.28, "triangle", i * 0.14));
  }

  step() {
    this.burst(0.12, 600, 0.5, 0.06);
  }

  swing(volume: number) {
    this.burst(volume * 0.35, 3200, 0.4, 0.14);
  }

  gun(volume: number, heavy: boolean) {
    this.burst(volume * (heavy ? 1 : 0.8), heavy ? 1800 : 2600, 0.6, heavy ? 0.4 : 0.22);
    this.tone(volume * 0.4, heavy ? 160 : 220, 50, 0.18, "sine");
  }

  thud(volume: number) {
    this.tone(volume * 0.5, 140, 60, 0.12, "sine");
    this.burst(volume * 0.25, 900, 0.5, 0.08);
  }

  /** The sound of each Devil Fruit power. */
  power(fruit: string) {
    switch (fruit) {
      case "mera":
        this.burst(0.6, 1200, 0.3, 0.7);
        this.tone(0.2, 200, 80, 0.6, "sawtooth");
        break;
      case "goro":
        this.burst(0.9, 5000, 0.2, 0.25);
        this.burst(0.8, 300, 0.5, 1.6, 0.12);
        break;
      case "gomu":
        this.tone(0.3, 180, 900, 0.18, "triangle");
        this.tone(0.3, 900, 120, 0.2, "triangle", 0.18);
        break;
      case "moku":
        this.burst(0.5, 700, 0.3, 1.2);
        break;
      case "gura":
        this.tone(0.7, 50, 25, 1.6, "sine");
        this.burst(0.8, 220, 0.5, 1.8);
        break;
      case "gale":
        this.burst(0.5, 1800, 0.4, 0.9);
        break;
      case "iron":
        this.tone(0.4, 300, 120, 0.3, "square");
        this.burst(0.5, 3000, 0.1, 0.2);
        break;
      case "venom":
        this.burst(0.4, 500, 0.3, 0.8);
        this.tone(0.15, 140, 90, 0.5, "sawtooth");
        break;
    }
  }

  // ---------------------------------------------------------------- music

  private music: GainNode | null = null;
  private musicLevel = 0.6;
  private band: ShantyBand | null = null;
  private musicTimer: ReturnType<typeof setInterval> | null = null;
  private wantMood: MusicMood = "calm";

  private startMusic() {
    const ctx = this.ctx!;
    this.music = ctx.createGain();
    this.music.gain.value = this.musicLevel * 0.5;
    this.music.connect(this.master!);
    this.band = new ShantyBand(ctx, this.music, this.noise!, () => this.musicLevel);
    this.band.setMood(this.wantMood);
    // Schedule a little ahead, every tenth of a second.
    this.musicTimer = setInterval(() => this.band?.tick(), 100);
  }

  /** Change what's playing (it picks up at the next bar, or right away for a fight). */
  setMood(mood: MusicMood) {
    this.wantMood = mood;
    this.band?.setMood(mood);
  }

  setMusicVolume(v: number) {
    this.musicLevel = v;
    if (this.music && this.ctx && this.band) this.music.gain.setTargetAtTime(v * 0.5 * this.band.volume, this.ctx.currentTime, 0.3);
  }

  /** Thunder: a crack, then a long rumble. */
  thunder(volume: number) {
    this.burst(volume, 2400, 0.3, 0.2);
    this.burst(volume, 90, 0.4, 2.6, 0.1);
  }

  /** A siren's song: a high, wavering, lovely and wrong melody. */
  siren() {
    const notes = [660, 784, 740, 988, 880];
    notes.forEach((f, i) => this.tone(0.12, f, f * 1.01, 0.5, "sine", i * 0.42));
  }

  /** The sea serpent's roar. */
  roar(volume: number) {
    this.tone(volume, 120, 50, 1.4, "sawtooth");
    this.burst(volume * 0.7, 300, 0.5, 1.2);
  }

  alarm() {
    this.tone(0.14, 880, 660, 0.25, "sawtooth");
    this.tone(0.14, 880, 660, 0.25, "sawtooth", 0.3);
  }
}
