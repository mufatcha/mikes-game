/**
 * Wrathwater's music: original tunes in a sea-shanty style, played live by a
 * little synthesized band (fiddle, accordion, tin whistle, frame drum, and for
 * boss fights brass, low strings, timpani and a choir). Everything is in 6/8,
 * the lilt of a shanty or a jig. Each mood has its own written tune (an A and
 * a B strain) that repeats with variations: ornaments, octave changes,
 * harmony.
 */

export type MusicMood = "calm" | "night" | "ashore" | "battle" | "reach" | "boss";

type Voice = "fiddle" | "accordion" | "whistle" | "brass";
/** A note: semitones above the key's root (or null for a rest), and its length in eighths. */
type N = [number | null, number];
/** A bar's chord: semitones above the root, and whether it's minor. */
type Chord = [number, boolean];

interface Tune {
  /** Seconds per eighth note. */
  eighth: number;
  /** MIDI note of the melody's root. */
  root: number;
  lead: Voice;
  /** The second time through, a different instrument takes the tune (or the same one an octave up). */
  lead2: Voice;
  /** Eight bars each: the A strain, then the B strain. */
  melody: N[][];
  chords: Chord[];
  /** How the accompaniment goes: oom-pah-pah, held, a galloping ostinato, or a bare drone. */
  accomp: "oompah" | "held" | "gallop" | "drone";
  drums: "none" | "bodhran" | "battle" | "boss";
  /** Play a harmony a third under the tune. */
  harmony: boolean;
  volume: number;
}

/** The tunes. All original. */
const TUNES: Record<MusicMood, Tune> = {
  // A rolling sea shanty in D dorian, for sailing in fair weather.
  calm: {
    eighth: 0.2,
    root: 62,
    lead: "accordion",
    lead2: "fiddle",
    melody: [
      [[0, 2], [2, 1], [3, 2], [5, 1]],
      [[7, 3], [5, 2], [3, 1]],
      [[2, 2], [0, 1], [2, 2], [3, 1]],
      [[0, 4], [null, 2]],
      [[7, 2], [10, 1], [12, 2], [10, 1]],
      [[7, 3], [5, 3]],
      [[3, 2], [5, 1], [7, 2], [3, 1]],
      [[2, 3], [0, 3]],
    ],
    chords: [[0, true], [0, true], [10, false], [0, true], [3, false], [10, false], [3, false], [0, true]],
    accomp: "oompah",
    drums: "bodhran",
    harmony: false,
    volume: 0.9,
  },
  // A tavern jig in G, for ashore.
  ashore: {
    eighth: 0.16,
    root: 67,
    lead: "fiddle",
    lead2: "whistle",
    melody: [
      [[0, 2], [4, 1], [7, 2], [4, 1]],
      [[5, 2], [7, 1], [9, 2], [7, 1]],
      [[7, 1], [9, 1], [7, 1], [5, 1], [4, 1], [2, 1]],
      [[0, 3], [-5, 3]],
      [[12, 2], [11, 1], [9, 2], [7, 1]],
      [[9, 2], [7, 1], [5, 2], [4, 1]],
      [[2, 1], [4, 1], [5, 1], [7, 1], [9, 1], [11, 1]],
      [[12, 3], [0, 3]],
    ],
    chords: [[0, false], [5, false], [0, false], [7, false], [0, false], [5, false], [7, false], [0, false]],
    accomp: "oompah",
    drums: "bodhran",
    harmony: false,
    volume: 0.65,
  },
  // A slow air on the tin whistle, in A minor, for nights at sea.
  night: {
    eighth: 0.3,
    root: 69,
    lead: "whistle",
    lead2: "whistle",
    melody: [
      [[0, 3], [3, 3]],
      [[7, 4], [5, 2]],
      [[3, 3], [2, 3]],
      [[0, 6]],
      [[5, 3], [7, 3]],
      [[8, 4], [7, 2]],
      [[5, 3], [3, 2], [2, 1]],
      [[0, 6]],
    ],
    chords: [[0, true], [0, true], [5, true], [7, false], [5, true], [8, false], [5, true], [0, true]],
    accomp: "held",
    drums: "none",
    harmony: false,
    volume: 0.85,
  },
  // Something old and wrong out in the Tempest Reach: D phrygian over a drone.
  reach: {
    eighth: 0.22,
    root: 62,
    lead: "whistle",
    lead2: "fiddle",
    melody: [
      [[0, 3], [1, 3]],
      [[3, 2], [1, 1], [0, 3]],
      [[7, 3], [8, 2], [7, 1]],
      [[5, 3], [1, 3]],
      [[8, 2], [7, 1], [5, 3]],
      [[3, 2], [5, 1], [7, 3]],
      [[8, 1], [7, 1], [5, 1], [3, 1], [1, 2]],
      [[0, 6]],
    ],
    chords: [[0, true], [1, false], [0, true], [10, true], [8, false], [10, true], [1, false], [0, true]],
    accomp: "drone",
    drums: "bodhran",
    harmony: false,
    volume: 0.85,
  },
  // A fast fighting reel in D minor: cannons out.
  battle: {
    eighth: 0.13,
    root: 62,
    lead: "fiddle",
    lead2: "fiddle",
    melody: [
      [[0, 1], [2, 1], [3, 1], [5, 1], [7, 1], [5, 1]],
      [[3, 1], [2, 1], [0, 1], [2, 3]],
      [[3, 1], [5, 1], [7, 1], [10, 1], [7, 1], [5, 1]],
      [[7, 3], [0, 3]],
      [[12, 2], [10, 1], [8, 2], [7, 1]],
      [[5, 2], [7, 1], [8, 3]],
      [[7, 1], [5, 1], [3, 1], [2, 1], [3, 1], [5, 1]],
      [[2, 3], [0, 3]],
    ],
    chords: [[0, true], [0, true], [5, true], [7, false], [8, false], [5, true], [0, true], [7, false]],
    accomp: "gallop",
    drums: "battle",
    harmony: true,
    volume: 0.7,
  },
  // The big one: a galloping pirate battle anthem for bosses. Brass over driving low strings, timpani and a choir.
  boss: {
    eighth: 0.12,
    root: 62,
    lead: "brass",
    lead2: "brass",
    melody: [
      [[0, 3], [7, 3]],
      [[5, 2], [3, 1], [2, 3]],
      [[0, 2], [2, 1], [3, 2], [5, 1]],
      [[7, 6]],
      [[10, 3], [8, 3]],
      [[7, 2], [5, 1], [3, 3]],
      [[2, 2], [3, 1], [5, 2], [2, 1]],
      [[0, 6]],
    ],
    chords: [[0, true], [8, false], [5, true], [7, false], [0, true], [8, false], [5, true], [7, false]],
    accomp: "gallop",
    drums: "boss",
    harmony: true,
    volume: 0.8,
  },
};

const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

/** The band: schedules notes a little ahead of time on an AudioContext. */
export class ShantyBand {
  private mood: MusicMood = "calm";
  private playing: MusicMood = "calm";
  private bar = 0;
  /** Eighth within the bar (0..5). */
  private step = 0;
  /** How many times through the tune (for the variations). */
  private pass = 0;
  private next = 0;
  /** Notes of the current bar's melody, by the eighth they start on. */
  private barNotes = new Map<number, [number | null, number]>();

  constructor(
    private ctx: AudioContext,
    private out: GainNode,
    private noise: AudioBuffer,
    private level: () => number,
  ) {
    this.next = ctx.currentTime + 0.3;
    this.loadBar();
  }

  setMood(m: MusicMood) {
    this.mood = m;
  }

  get volume() {
    return TUNES[this.playing].volume;
  }

  /** Schedule whatever falls in the next quarter of a second. */
  tick() {
    const ctx = this.ctx;
    if (ctx.state !== "running") return;
    // Fell behind (the tab was hidden): pick up from now.
    if (this.next < ctx.currentTime - 0.5) this.next = ctx.currentTime + 0.05;
    while (this.next < ctx.currentTime + 0.25) {
      // A new mood starts at the top of the next bar (or right away for a fight).
      if (this.step === 0 && this.mood !== this.playing) {
        this.playing = this.mood;
        this.bar = 0;
        this.pass = 0;
        this.loadBar();
      } else if (this.mood !== this.playing && (this.mood === "boss" || this.mood === "battle") && this.step % 3 === 0) {
        this.playing = this.mood;
        this.bar = 0;
        this.step = 0;
        this.pass = 0;
        this.loadBar();
      }
      this.playStep(this.next);
      this.next += TUNES[this.playing].eighth;
      if (++this.step >= 6) {
        this.step = 0;
        this.bar++;
        if (this.bar >= TUNES[this.playing].melody.length) {
          this.bar = 0;
          this.pass++;
        }
        this.loadBar();
      }
    }
  }

  private loadBar() {
    const tune = TUNES[this.playing];
    this.barNotes.clear();
    let at = 0;
    for (const n of tune.melody[this.bar]) {
      this.barNotes.set(at, n);
      at += n[1];
    }
    if (this.step === 0 && this.bar === 0) this.out.gain.setTargetAtTime(this.level() * 0.5 * tune.volume, this.ctx.currentTime, 0.4);
  }

  private playStep(t: number) {
    const tune = TUNES[this.playing];
    const e = tune.eighth;
    const [croot, minor] = tune.chords[this.bar];
    const s = this.step;
    const second = this.pass % 2 === 1;
    const third = minor ? 3 : 4;
    const bassNote = tune.root - 24 + croot;

    // ---- the tune
    const n = this.barNotes.get(s);
    if (n && n[0] !== null) {
      // Every other time through: another instrument, and in the slower tunes up an octave.
      const voice = second ? tune.lead2 : tune.lead;
      const up = second && tune.lead2 === tune.lead && tune.eighth >= 0.2 ? 12 : 0;
      const note = tune.root + n[0] + up;
      const len = n[1] * e;
      // A grace note now and then, as a fiddler would.
      if (second && Math.random() < 0.25 && len > e * 1.5) this.voice(voice, midi(note + 2), t, e * 0.25, 0.6);
      this.voice(voice, midi(note), t + (second && Math.random() < 0.25 ? e * 0.12 : 0), len * 0.95, 1);
      if (tune.harmony) this.voice(voice === "brass" ? "brass" : "accordion", midi(note - (minor ? 3 : 4)), t, len * 0.9, 0.45);
    }

    // ---- the accompaniment
    switch (tune.accomp) {
      case "oompah":
        // Bass on 1 and 4, chord on the eighths between.
        if (s === 0 || s === 3) this.bass(midi(bassNote + (s === 3 ? 7 : 0)), t, e * 1.6, 0.3);
        else this.chord(croot, third, tune.root - 12, t, e * 0.8, 0.045);
        break;
      case "held":
        if (s === 0) {
          this.bass(midi(bassNote), t, e * 5.8, 0.2);
          this.pad(croot, third, tune.root - 12, t, e * 6, 0.05);
        }
        break;
      case "drone":
        if (s === 0) {
          this.bass(midi(tune.root - 24), t, e * 6, 0.22);
          this.bass(midi(tune.root - 17), t, e * 6, 0.1);
          if (this.bar % 2 === 0) this.pad(croot, third, tune.root - 12, t, e * 12, 0.035);
        }
        break;
      case "gallop":
        // Low strings: dum-da-da dum-da-da, accent on the beats.
        this.strings(midi(bassNote + 12), t, e * 0.8, s % 3 === 0 ? 0.16 : 0.08);
        if (s === 0) this.bass(midi(bassNote), t, e * 3, 0.3);
        if (s === 3) this.bass(midi(bassNote + 7), t, e * 3, 0.24);
        if (tune.drums === "boss" && s === 0) this.choir(croot, third, tune.root - 12, t, e * 6, 0.05);
        break;
    }

    // ---- the drums
    switch (tune.drums) {
      case "bodhran":
        // The frame drum's lilt: a deep hit on 1 and 4, light taps between.
        if (s === 0 || s === 3) this.drum(t, 0.38, 120);
        else if (s === 2 || s === 5 || Math.random() < 0.3) this.drum(t, 0.12, 260);
        break;
      case "battle":
        if (s === 0 || s === 3) this.kick(t, 0.45);
        if (s === 3) this.snare(t, 0.2);
        this.hat(t, s % 3 === 0 ? 0.05 : 0.025);
        break;
      case "boss":
        if (s === 0) this.timpani(midi(bassNote), t, 0.6);
        if (s === 3) this.timpani(midi(bassNote + 7), t, 0.45);
        if (s === 0 || s === 3) this.kick(t, 0.5);
        if (s === 3 || (this.bar % 4 === 3 && s >= 3)) this.snare(t, s === 3 ? 0.26 : 0.16);
        this.hat(t, 0.035);
        // A crash at the top of each strain.
        if (s === 0 && this.bar % 4 === 0) this.noiseHit(t, 0.12, 5000, 1.2);
        break;
    }
  }

  // ---------------------------------------------------------------- instruments

  private env(t: number, attack: number, dur: number, vol: number) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + attack);
    g.gain.setValueAtTime(Math.max(0.0002, vol), t + Math.max(attack, dur * 0.7));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(this.out);
    return g;
  }

  private osc(type: OscillatorType, freq: number, t: number, dur: number, to: AudioNode, detune = 0) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    o.detune.value = detune;
    o.connect(to);
    o.start(t);
    o.stop(t + dur + 0.05);
    return o;
  }

  /** Vibrato that eases in, like a player leaning into a long note. */
  private vibrato(o: OscillatorNode, t: number, dur: number, cents: number, rate: number) {
    if (dur < 0.25) return;
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = rate;
    const depth = this.ctx.createGain();
    depth.gain.setValueAtTime(0, t);
    depth.gain.linearRampToValueAtTime(cents, t + Math.min(0.3, dur * 0.5));
    lfo.connect(depth).connect(o.detune);
    lfo.start(t);
    lfo.stop(t + dur + 0.05);
  }

  private voice(v: Voice, freq: number, t: number, dur: number, gain: number) {
    const ctx = this.ctx;
    switch (v) {
      case "fiddle": {
        // A bowed string: bright sawtooth, warmed and given a body resonance.
        const g = this.env(t, 0.04, dur, 0.06 * gain);
        const body = ctx.createBiquadFilter();
        body.type = "peaking";
        body.frequency.value = 1200;
        body.gain.value = 6;
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = 3200;
        body.connect(lp).connect(g);
        const o = this.osc("sawtooth", freq, t, dur, body);
        this.vibrato(o, t, dur, 14, 5.6);
        break;
      }
      case "accordion": {
        // Reeds: two squares a few cents apart (that's the accordion's shimmer).
        const g = this.env(t, 0.02, dur, 0.035 * gain);
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = 1900;
        lp.connect(g);
        this.osc("square", freq, t, dur, lp, -7);
        this.osc("square", freq, t, dur, lp, 7);
        this.osc("sawtooth", freq / 2, t, dur, lp);
        break;
      }
      case "whistle": {
        // A tin whistle: nearly pure, with breath at the start of each note.
        const g = this.env(t, 0.05, dur, 0.11 * gain);
        const o = this.osc("sine", freq, t, dur, g);
        this.osc("triangle", freq * 2, t, dur, this.env(t, 0.05, dur, 0.015 * gain));
        this.vibrato(o, t, dur, 18, 5);
        this.noiseHit(t, 0.02 * gain, freq * 2, 0.06);
        break;
      }
      case "brass": {
        // A horn section: the filter opens as the note speaks.
        const g = this.env(t, 0.05, dur, 0.05 * gain);
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.Q.value = 2;
        lp.frequency.setValueAtTime(500, t);
        lp.frequency.exponentialRampToValueAtTime(2600, t + 0.08);
        lp.frequency.exponentialRampToValueAtTime(1500, t + Math.max(0.1, dur));
        lp.connect(g);
        this.osc("sawtooth", freq, t, dur, lp, -5);
        this.osc("sawtooth", freq, t, dur, lp, 5);
        this.osc("sawtooth", freq / 2, t, dur, lp);
        break;
      }
    }
  }

  private bass(freq: number, t: number, dur: number, vol: number) {
    const g = this.env(t, 0.01, dur, vol * 0.5);
    const lp = this.ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 600;
    lp.connect(g);
    this.osc("triangle", freq, t, dur, lp);
    this.osc("sawtooth", freq, t, dur, this.env(t, 0.01, dur * 0.4, vol * 0.05));
  }

  private chord(root: number, third: number, base: number, t: number, dur: number, vol: number) {
    for (const iv of [0, third, 7]) this.voice("accordion", midi(base + root + iv), t, dur, vol / 0.035);
  }

  private pad(root: number, third: number, base: number, t: number, dur: number, vol: number) {
    const g = this.env(t, dur * 0.3, dur, vol);
    const lp = this.ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 1100;
    lp.connect(g);
    for (const iv of [0, third, 7]) this.osc("sawtooth", midi(base + root + iv), t, dur, lp, (iv - 3) * 2);
  }

  /** A choir: "aah", from sawtooths through a vowel-shaped filter. */
  private choir(root: number, third: number, base: number, t: number, dur: number, vol: number) {
    const g = this.env(t, 0.25, dur, vol);
    const f1 = this.ctx.createBiquadFilter();
    f1.type = "bandpass";
    f1.frequency.value = 800;
    f1.Q.value = 3;
    const f2 = this.ctx.createBiquadFilter();
    f2.type = "bandpass";
    f2.frequency.value = 1150;
    f2.Q.value = 4;
    f1.connect(g);
    f2.connect(g);
    for (const iv of [0, third, 7, 12]) {
      for (const d of [-9, 9]) {
        this.osc("sawtooth", midi(base + root + iv), t, dur, f1, d);
        this.osc("sawtooth", midi(base + root + iv), t, dur, f2, -d);
      }
    }
  }

  private strings(freq: number, t: number, dur: number, vol: number) {
    const g = this.env(t, 0.01, dur, vol * 0.25);
    const lp = this.ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 1100;
    lp.connect(g);
    this.osc("sawtooth", freq, t, dur, lp, -6);
    this.osc("sawtooth", freq, t, dur, lp, 6);
  }

  private timpani(freq: number, t: number, vol: number) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(freq * 1.6, t);
    o.frequency.exponentialRampToValueAtTime(freq, t + 0.08);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + 1);
    this.noiseHit(t, vol * 0.3, 200, 0.2);
  }

  /** A frame drum (bodhrán): a thump with the skin's ring. */
  private drum(t: number, vol: number, freq: number) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(freq * 0.5, t + 0.12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + 0.2);
    this.noiseHit(t, vol * 0.25, 400, 0.06);
  }

  private kick(t: number, vol: number) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(40, t + 0.15);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + 0.25);
  }

  private noiseHit(t: number, vol: number, freq: number, dur: number) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.0001, vol), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.out);
    src.start(t, Math.random());
    src.stop(t + dur + 0.02);
  }

  private snare(t: number, vol: number) {
    this.noiseHit(t, vol, 1800, 0.16);
  }

  private hat(t: number, vol: number) {
    this.noiseHit(t, vol, 8000, 0.05);
  }
}
