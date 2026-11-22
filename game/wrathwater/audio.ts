/** Music moods: what's going on decides what plays. */
export type MusicMood = "calm" | "night" | "ashore" | "battle" | "reach" | "boss";

interface MoodDef {
  bpm: number;
  /** MIDI note of the key's root. */
  root: number;
  scale: number[];
  /** Each bar's chord: semitones above the root, and whether it's minor. */
  chords: [number, boolean][];
  lead: OscillatorType;
  /** How busy the tune is, 0..1. */
  notes: number;
  drums: "none" | "light" | "heavy";
  volume: number;
}

/**
 * The music: shanty-flavoured tunes made up as they play, from a key, a chord
 * progression, a lead instrument and drums for each mood.
 */
const MOODS: Record<MusicMood, MoodDef> = {
  calm: { bpm: 100, root: 50, scale: [0, 2, 3, 5, 7, 9, 10], chords: [[0, true], [10, false], [8, false], [7, true]], lead: "triangle", notes: 0.55, drums: "light", volume: 0.9 },
  night: { bpm: 72, root: 45, scale: [0, 3, 5, 7, 10], chords: [[0, true], [5, true], [3, false], [7, true]], lead: "sine", notes: 0.35, drums: "none", volume: 0.8 },
  ashore: { bpm: 116, root: 55, scale: [0, 2, 4, 5, 7, 9, 11], chords: [[0, false], [5, false], [7, false], [0, false]], lead: "square", notes: 0.6, drums: "light", volume: 0.6 },
  battle: { bpm: 140, root: 45, scale: [0, 2, 3, 5, 7, 8, 10], chords: [[0, true], [8, false], [10, false], [7, true]], lead: "sawtooth", notes: 0.7, drums: "heavy", volume: 0.65 },
  reach: { bpm: 86, root: 41, scale: [0, 1, 3, 5, 7, 8, 10], chords: [[0, true], [1, false], [0, true], [10, false]], lead: "triangle", notes: 0.4, drums: "light", volume: 0.85 },
  boss: { bpm: 152, root: 40, scale: [0, 2, 3, 5, 7, 8, 11], chords: [[0, true], [8, false], [5, true], [7, false]], lead: "sawtooth", notes: 0.8, drums: "heavy", volume: 0.7 },
};

const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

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
    src.connect(f).connect(g).connect(this.sfx ?? this.master);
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
    o.connect(g).connect(this.sfx ?? this.master);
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
  private mood: MusicMood = "calm";
  private musicTimer: ReturnType<typeof setInterval> | null = null;
  private nextNote = 0;
  private musicStep = 0;
  /** Where the tune is in its scale. */
  private melody = 7;

  private startMusic() {
    const ctx = this.ctx!;
    this.music = ctx.createGain();
    this.music.gain.value = this.musicLevel * 0.5;
    this.music.connect(this.master!);
    this.nextNote = ctx.currentTime + 0.3;
    // Schedule a little ahead, every tenth of a second.
    this.musicTimer = setInterval(() => this.scheduleMusic(), 100);
  }

  /** Change what's playing (it picks up at the next bar). */
  setMood(mood: MusicMood) {
    this.mood = mood;
  }

  setMusicVolume(v: number) {
    this.musicLevel = v;
    if (this.music && this.ctx) this.music.gain.setTargetAtTime(v * 0.5 * MOODS[this.mood].volume, this.ctx.currentTime, 0.3);
  }

  private scheduleMusic() {
    const ctx = this.ctx;
    if (!ctx || !this.music || ctx.state !== "running") return;
    while (this.nextNote < ctx.currentTime + 0.25) {
      const m = MOODS[this.mood];
      const step8 = this.musicStep % 8;
      const bar = Math.floor(this.musicStep / 8);
      const [chord, minor] = m.chords[bar % m.chords.length];
      const t = this.nextNote;
      const beat = 60 / m.bpm / 2;
      if (step8 === 0) this.music.gain.setTargetAtTime(this.musicLevel * 0.5 * m.volume, t, 0.5);
      // Bass on the downbeats.
      if (step8 === 0 || step8 === 4) this.note(midi(m.root - 12 + chord), t, beat * 3.5, "triangle", 0.32);
      // Chord stabs on the off-beats.
      if (step8 === 2 || step8 === 6) {
        for (const iv of [0, minor ? 3 : 4, 7]) this.note(midi(m.root + chord + iv), t, beat * 1.4, "triangle", 0.07);
      }
      // A tune that wanders the scale, resting now and then.
      if (Math.random() < m.notes) {
        this.melody = Math.max(0, Math.min(m.scale.length * 2, this.melody + Math.round((Math.random() - 0.5) * 3.2)));
        const deg = this.melody % m.scale.length;
        const oct = Math.floor(this.melody / m.scale.length);
        const n = m.root + 12 + oct * 12 + m.scale[deg];
        this.note(midi(n), t, beat * (Math.random() < 0.3 ? 2 : 1) * 0.9, m.lead, m.lead === "sawtooth" || m.lead === "square" ? 0.05 : 0.12);
      }
      // Drums.
      if (m.drums !== "none") {
        const heavy = m.drums === "heavy";
        if (step8 === 0 || (heavy && (step8 === 3 || step8 === 4))) this.kick(t, heavy ? 0.5 : 0.3);
        if ((step8 === 2 || step8 === 6) && heavy) this.snare(t, 0.22);
        if (heavy || step8 % 2 === 1) this.hat(t, heavy ? 0.05 : 0.03);
      }
      this.nextNote += beat;
      this.musicStep++;
    }
  }

  private note(freq: number, t: number, dur: number, type: OscillatorType, vol: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = type === "sawtooth" || type === "square" ? 1800 : 4000;
    o.connect(f).connect(g).connect(this.music!);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private kick(t: number, vol: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(40, t + 0.15);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    o.connect(g).connect(this.music!);
    o.start(t);
    o.stop(t + 0.25);
  }

  private noiseHit(t: number, vol: number, freq: number, dur: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.music!);
    src.start(t, Math.random());
    src.stop(t + dur + 0.02);
  }

  private snare(t: number, vol: number) {
    this.noiseHit(t, vol, 1800, 0.16);
  }

  private hat(t: number, vol: number) {
    this.noiseHit(t, vol, 8000, 0.05);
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
