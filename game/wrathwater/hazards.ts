/**
 * The dangers of the open sea, worst out in the Tempest Reach:
 *  - weather: clear, rain, fog, storms and hurricanes, which change every few
 *    minutes at home; in the Reach it turns every 20 seconds to a minute, is
 *    almost never calm, and adds hail, squalls and rogue waves;
 *  - sirens on rocks in the Reach: their song drags your ship toward them and
 *    lures your crew overboard until you blast them;
 *  - thirteen sea monsters, no two alike, easy to deadly (the tougher, the
 *    bigger the reward): six in the home sea, seven in the Reach. Serpents,
 *    an eel, a shark, crabs, turtles, jellyfish and a kraken; they hunt ships,
 *    surfacing to attack (some sting, grab or call lightning) and diving again;
 *  - Mount Cindermaw, the volcano, which erupts and rains fire around itself.
 */
import type { Sim, Ball } from "./sim";
import { HAVEN, HAVEN_SAFE_RADIUS, VOLCANO, hillProfile, inReach, islandAt, waveState, REACH_X, REACH_EAST, WORLD_HALF, STORMWALL } from "./world";

/** Hail and squalls only blow up out in the Tempest Reach. */
export type WeatherKind = "clear" | "rain" | "fog" | "storm" | "hurricane" | "hail" | "squall";

/** A whirlpool: drags ships in and spins them; the middle tears at the hull. */
export interface Whirlpool {
  id: number;
  x: number;
  z: number;
  radius: number;
  life: number;
}

/** A waterspout: a twisting column of water wandering across the sea, smashing what it touches. */
export interface Waterspout {
  id: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  life: number;
}

export interface Siren {
  id: number;
  x: number;
  z: number;
  hp: number;
  /** Back on her rock at this time after being driven off. */
  respawnAt: number;
  /** Singing to you right now. */
  singing: boolean;
}

export type MonsterTier = "easy" | "medium" | "hard" | "deadly";
export type MonsterKindId =
  | "snapper"
  | "bloom"
  | "razorfin"
  | "wyrm"
  | "ironclaw"
  | "mossback"
  | "gnashjaw"
  | "kraken"
  | "stormeel"
  | "matriarch"
  | "leviathan"
  | "colossus"
  | "brineking";

/** What a monster looks like (each shape has its own model). */
export type MonsterShape = "serpent" | "eel" | "shark" | "crab" | "turtle" | "jelly" | "kraken";

/**
 * What its attack does besides the damage: "tangle" stings slow your ship
 * right down, "grab" holds it still while the monster is up, "shock" calls
 * lightning down on your mast.
 */
export type MonsterSpecial = "none" | "tangle" | "grab" | "shock";

export interface MonsterKind {
  name: string;
  tier: MonsterTier;
  shape: MonsterShape;
  special: MonsterSpecial;
  /** One line about it, for the chart's list. */
  blurb: string;
  hp: number;
  lash: number;
  speed: number;
  sight: number;
  size: number;
  color: string;
  bounty: number;
  gold: number;
  xp: number;
  respawn: number;
  reach: boolean;
}

/**
 * Every sea monster: each one is unique, and the tougher it is, the more it
 * pays. The easy and medium ones live in the home sea, the hard and deadly
 * ones out in the Tempest Reach.
 */
export const MONSTER_KINDS: Record<MonsterKindId, MonsterKind> = {
  snapper: { name: "The Reef Snapper", tier: "easy", shape: "serpent", special: "none", blurb: "A young sea serpent that snaps at small boats.", hp: 500, lash: 16, speed: 85, sight: 1300, size: 0.5, color: "#3f7d5a", bounty: 5_000_000, gold: 300, xp: 120, respawn: 300, reach: false },
  bloom: { name: "The Stinging Bloom", tier: "easy", shape: "jelly", special: "tangle", blurb: "A giant jellyfish. Its stinging tendrils tangle your rudder and slow you down.", hp: 420, lash: 12, speed: 60, sight: 1100, size: 0.7, color: "#c084fc", bounty: 4_000_000, gold: 260, xp: 110, respawn: 300, reach: false },
  razorfin: { name: "Old Razorfin", tier: "easy", shape: "shark", special: "none", blurb: "A huge, scarred shark. Fast, but thin-skinned.", hp: 650, lash: 20, speed: 140, sight: 1500, size: 0.85, color: "#64748b", bounty: 7_000_000, gold: 400, xp: 150, respawn: 360, reach: false },
  wyrm: { name: "The Tidewyrm", tier: "medium", shape: "serpent", special: "none", blurb: "A long blue serpent that rides the tides.", hp: 1300, lash: 36, speed: 105, sight: 1900, size: 0.75, color: "#2a5d73", bounty: 40_000_000, gold: 1_200, xp: 320, respawn: 600, reach: false },
  ironclaw: { name: "Ironclaw", tier: "medium", shape: "crab", special: "grab", blurb: "A crab the size of a house. Its claws grab your hull and hold you still.", hp: 1700, lash: 40, speed: 70, sight: 1600, size: 0.8, color: "#b45309", bounty: 50_000_000, gold: 1_500, xp: 380, respawn: 600, reach: false },
  mossback: { name: "Mossback", tier: "medium", shape: "turtle", special: "none", blurb: "An ancient sea turtle with a shell like a reef. Slow, and very hard to sink.", hp: 2100, lash: 30, speed: 55, sight: 1500, size: 0.9, color: "#4d7c0f", bounty: 45_000_000, gold: 1_400, xp: 360, respawn: 600, reach: false },
  gnashjaw: { name: "The Gnashjaw", tier: "hard", shape: "serpent", special: "none", blurb: "The great serpent of the Reach. It hunts ships for sport.", hp: 2600, lash: 70, speed: 130, sight: 2600, size: 1, color: "#1f3b2d", bounty: 400_000_000, gold: 5_000, xp: 800, respawn: 900, reach: true },
  kraken: { name: "The Hollowdeep Kraken", tier: "hard", shape: "kraken", special: "grab", blurb: "A giant squid. Its tentacles wrap your ship and won't let go.", hp: 3200, lash: 60, speed: 110, sight: 2400, size: 1.1, color: "#7f1d1d", bounty: 500_000_000, gold: 6_000, xp: 900, respawn: 900, reach: true },
  stormeel: { name: "The Stormcaller Eel", tier: "hard", shape: "eel", special: "shock", blurb: "A glowing eel that calls lightning down on your mast.", hp: 2400, lash: 55, speed: 150, sight: 2600, size: 1, color: "#0ea5e9", bounty: 450_000_000, gold: 5_500, xp: 850, respawn: 900, reach: true },
  matriarch: { name: "The Pale Matriarch", tier: "hard", shape: "jelly", special: "tangle", blurb: "The mother of all jellyfish, big as a ship. Its stings leave you dead in the water.", hp: 2800, lash: 50, speed: 70, sight: 2200, size: 1.6, color: "#e0e7ff", bounty: 420_000_000, gold: 5_200, xp: 820, respawn: 900, reach: true },
  leviathan: { name: "The Abyssal Leviathan", tier: "deadly", shape: "serpent", special: "none", blurb: "The oldest serpent in the sea, from the deep east of the Reach.", hp: 7000, lash: 140, speed: 150, sight: 3400, size: 1.7, color: "#4a1238", bounty: 1_200_000_000, gold: 20_000, xp: 2_000, respawn: 1500, reach: true },
  colossus: { name: "The Cragshell Colossus", tier: "deadly", shape: "turtle", special: "none", blurb: "A turtle so huge that rocks and trees grow on its back. Its bite breaks keels.", hp: 9000, lash: 120, speed: 60, sight: 2800, size: 2, color: "#57534e", bounty: 1_500_000_000, gold: 24_000, xp: 2_400, respawn: 1500, reach: true },
  brineking: { name: "The Brine King", tier: "deadly", shape: "crab", special: "grab", blurb: "King of the crabs, crowned in coral. It crushes ships in its claws.", hp: 8000, lash: 150, speed: 90, sight: 3000, size: 1.6, color: "#991b1b", bounty: 1_400_000_000, gold: 22_000, xp: 2_200, respawn: 1500, reach: true },
};

export const MONSTER_KIND_IDS = Object.keys(MONSTER_KINDS) as MonsterKindId[];

export const TIER_INFO: Record<MonsterTier, { label: string; color: string }> = {
  easy: { label: "Easy", color: "#4ade80" },
  medium: { label: "Medium", color: "#facc15" },
  hard: { label: "Hard", color: "#fb923c" },
  deadly: { label: "Deadly", color: "#ef4444" },
};

export interface Monster {
  id: number;
  kind: MonsterKindId;
  x: number;
  z: number;
  heading: number;
  hp: number;
  maxHp: number;
  /** Hunting below, up and attacking, or diving away. */
  state: "hunt" | "surface" | "dive" | "dead";
  timer: number;
  /** 0 (under) .. 1 (fully up), for the picture. */
  rise: number;
  respawnAt: number;
}

const SIREN_HP = 260;
const SIREN_SONG = 750;
const SIREN_LURE = 450;
const MONSTER_REACH = 240;
const ERUPT_RANGE = 3600;

/** Open water a monster of this kind can roam: the home sea or the Reach, away from islands and the haven. */
function monsterSpot(kind: MonsterKindId, r: () => number, others: { x: number; z: number }[] = []) {
  const k = MONSTER_KINDS[kind];
  for (let i = 0; i < 400; i++) {
    // The deadly ones keep to the deep, far end of the Reach.
    const x = k.reach
      ? k.tier === "deadly"
        ? REACH_EAST - 1500 - r() * 6000
        : REACH_X + STORMWALL + 1200 + r() * (REACH_EAST - REACH_X - STORMWALL - 2400)
      : (r() * 2 - 1) * (WORLD_HALF - 1500);
    const z = (r() * 2 - 1) * (WORLD_HALF - 1500);
    if (islandAt(x, z, 500)) continue;
    if (!k.reach && Math.hypot(x - HAVEN.x, z - HAVEN.z) < HAVEN_SAFE_RADIUS + 2500) continue;
    // Spread out: each has its own stretch of sea (relaxed if there's no room).
    if (i < 300 && others.some((o) => Math.hypot(o.x - x, o.z - z) < 3200)) continue;
    return { x, z };
  }
  return { x: k.reach ? REACH_X + 6000 : 6000, z: 3000 };
}

/** Every sea monster, one of each kind (no two alike), each in its own stretch of sea. */
function placeMonsters(): Monster[] {
  const r = rng(4242);
  const out: Monster[] = [];
  MONSTER_KIND_IDS.forEach((kind, id) => {
    const at = monsterSpot(kind, r, out);
    const hp = MONSTER_KINDS[kind].hp;
    out.push({ id, kind, x: at.x, z: at.z, heading: r() * Math.PI * 2, hp, maxHp: hp, state: "hunt", timer: 0, rise: 0, respawnAt: 0 });
  });
  return out;
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Where the sirens' rocks are: open water in the Reach, clear of islands. */
function placeSirens(): Siren[] {
  const r = rng(9137);
  const out: Siren[] = [];
  for (let tries = 0; out.length < 9 && tries < 2000; tries++) {
    const x = REACH_X + STORMWALL + 1200 + r() * (REACH_EAST - REACH_X - STORMWALL - 2400);
    const z = (r() * 2 - 1) * (WORLD_HALF - 1200);
    if (islandAt(x, z, 700)) continue;
    if (out.some((s) => Math.hypot(s.x - x, s.z - z) < 2500)) continue;
    out.push({ id: out.length, x, z, hp: SIREN_HP, respawnAt: 0, singing: false });
  }
  return out;
}

export class Hazards {
  weather: WeatherKind = "clear";
  /** How strongly the weather has set in, 0..1 (it fades in and out). */
  weatherAmount = 0;
  private weatherUntil = 120;
  private nextStrike = 0;
  sirens = placeSirens();
  whirlpools: Whirlpool[] = [];
  spouts: Waterspout[] = [];
  private nextVortex = 30;
  private nextId = 1;
  /** Which way a hurricane's wind blows (it slowly turns). */
  windDir = Math.random() * Math.PI * 2;
  private nextLure = 0;
  /** Every sea monster, from Reef Snappers at home to the Leviathan in the deep Reach. */
  monsters = placeMonsters();
  /** A squall's gust shoving your ship: until this time, this way, spinning you this fast. */
  private gustUntil = 0;
  private gustDir = 0;
  private gustSpin = 0;
  private nextGust = 0;
  private nextRogue = 30;
  private nextErupt = 20;
  private warned = false;

  constructor(private sim: Sim) {}

  step(dt: number) {
    this.updateWeather(dt);
    this.updateVortices(dt);
    this.updateSirens(dt);
    for (const m of this.monsters) this.updateMonster(m, dt);
    this.updateVolcano();
  }

  // ---------------------------------------------------------------- weather

  private updateWeather(dt: number) {
    const sim = this.sim;
    const t = sim.time;
    const p = sim.player;
    const me = sim.mode === "foot" && sim.shore.hero ? sim.shore.hero : p;
    const reach = inReach(me.x);
    // Sailing home out of the Reach: its hail and squalls don't follow you.
    if (!reach && (this.weather === "hail" || this.weather === "squall")) this.weatherUntil = 0;
    if (t > this.weatherUntil) {
      const roll = Math.random();
      // The Reach is almost never calm, and its weather turns on a coin: a new sky every 20 seconds to a minute.
      const odds: [WeatherKind, number][] = reach
        ? [["hurricane", 0.2], ["storm", 0.2], ["hail", 0.16], ["squall", 0.16], ["fog", 0.1], ["rain", 0.1], ["clear", 0.08]]
        : [["hurricane", 0.02], ["storm", 0.08], ["rain", 0.2], ["fog", 0.12], ["clear", 0.58]];
      let acc = 0;
      const was = this.weather;
      this.weather = odds.find(([, o]) => roll < (acc += o))?.[0] ?? "clear";
      this.weatherUntil = t + (reach ? 20 + Math.random() * 40 : 90 + Math.random() * 120);
      // In the Reach it hits all at once.
      if (reach && this.weather !== "clear") this.weatherAmount = Math.max(this.weatherAmount, 0.6);
      if (this.weather !== "clear" && this.weather !== was) sim.events.push({ k: "weather", kind: this.weather });
    }
    const want = this.weather === "clear" ? 0 : 1;
    this.weatherAmount += Math.sign(want - this.weatherAmount) * Math.min(Math.abs(want - this.weatherAmount), dt / (reach ? 3 : 8));
    const a = this.weatherAmount;
    // Storms whip the sea up.
    waveState.scale = 1 + ({ hurricane: 1.7, squall: 1.2, storm: 0.9, hail: 0.4, rain: 0.25, fog: 0, clear: 0 }[this.weather] + (reach && this.weather !== "clear" ? 0.4 : 0)) * a;
    const afloat = sim.mode === "ship" && p.sinking < 0 && !sim.inHaven;
    // A hurricane's wind shoves your ship around, and pounds anything smaller than a Frigate (in the Reach, everything).
    if (this.weather === "hurricane" && a > 0.2 && afloat) {
      this.windDir += dt * 0.05;
      const push = reach ? 55 : 34;
      p.x += Math.cos(this.windDir) * push * a * dt;
      p.z += Math.sin(this.windDir) * push * a * dt;
      if (sim.save.shipTier < 3) sim.strikeShip(p, (reach ? 5 : 3) * a * dt, true);
      else if (reach) sim.strikeShip(p, 1.5 * a * dt, true);
    }
    // Hail: chunks of ice the size of fists hammer your deck (and you, ashore, unless you get indoors).
    if (this.weather === "hail" && a > 0.2) {
      if (afloat) sim.strikeShip(p, 3.5 * a * dt, true);
      else if (sim.mode === "foot") sim.shore.weatherHurt(2 * a * dt);
    }
    // A squall: sudden violent gusts from nowhere that slam the ship sideways and spin her round.
    if (this.weather === "squall" && a > 0.3 && afloat) {
      if (t > this.nextGust) {
        this.nextGust = t + 3 + Math.random() * 4;
        this.gustUntil = t + 1.2;
        this.gustDir = Math.random() * Math.PI * 2;
        this.gustSpin = (Math.random() - 0.5) * 1.6;
        sim.events.push({ k: "gust" });
      }
      if (t < this.gustUntil) {
        p.x += Math.cos(this.gustDir) * 150 * a * dt;
        p.z += Math.sin(this.gustDir) * 150 * a * dt;
        p.heading += this.gustSpin * dt;
        p.speed *= 1 - 0.6 * dt;
        if (sim.save.shipTier < 2) sim.strikeShip(p, 4 * dt, true);
      }
    }
    // Rogue waves: a wall of water out of the dark, in any foul Reach weather.
    if (reach && afloat && this.weather !== "clear" && this.weather !== "fog" && a > 0.5 && t > this.nextRogue) {
      this.nextRogue = t + 25 + Math.random() * 25;
      const big = sim.save.shipTier >= 4;
      sim.strikeShip(p, big ? 30 : 55);
      const side = p.heading + (Math.random() < 0.5 ? 1 : -1) * Math.PI / 2;
      p.x += Math.cos(side) * 60;
      p.z += Math.sin(side) * 60;
      p.heading += (Math.random() - 0.5) * 0.8;
      // It can wash a sailor overboard.
      const lost = Math.random() < 0.35 && sim.save.crew > 0;
      if (lost) {
        sim.save.crew--;
        sim.refreshPlayerStats();
      }
      sim.events.push({ k: "rogueWave", x: p.x, z: p.z, lost });
    }
    // Lightning, now and then, sometimes right on a ship.
    const wild = this.weather === "hurricane" || (reach && (this.weather === "squall" || this.weather === "hail"));
    if ((this.weather === "storm" || wild) && a > 0.6 && t > this.nextStrike) {
      this.nextStrike = t + (wild ? 2 + Math.random() * 3 : reach ? 3 + Math.random() * 4 : 5 + Math.random() * 8);
      const an = Math.random() * Math.PI * 2;
      const d = 150 + Math.random() * 900;
      let x = p.x + Math.cos(an) * d;
      let z = p.z + Math.sin(an) * d;
      // In the Reach the lightning seems to hunt your mast.
      const atYou = reach && afloat && Math.random() < 0.3;
      const ship = atYou ? p : Math.random() < (wild ? 0.35 : 0.2) ? sim.ships[Math.floor(Math.random() * sim.ships.length)] : null;
      if (ship && ship.sinking < 0 && Math.hypot(ship.x - p.x, ship.z - p.z) < 1500) {
        x = ship.x;
        z = ship.z;
        sim.strikeShip(ship, reach ? 60 : 45);
      }
      sim.events.push({ k: "lightning", x, z });
    }
  }

  /** Fog and storms hide you from far-off Marines. */
  get sightScale() {
    if (this.weather === "hurricane" || this.weather === "squall") return 1 - 0.6 * this.weatherAmount;
    return this.weather === "fog" || this.weather === "storm" || this.weather === "hail" ? 1 - 0.45 * this.weatherAmount : 1;
  }

  // ---------------------------------------------------------------- whirlpools and waterspouts

  private updateVortices(dt: number) {
    const sim = this.sim;
    const p = sim.player;
    const t = sim.time;
    const rough = (this.weather === "storm" || this.weather === "hurricane" || this.weather === "squall") && this.weatherAmount > 0.5;
    const reach = inReach(p.x);
    // They open up ahead of you in bad weather (and now and then anywhere in the Reach).
    if (t > this.nextVortex && sim.mode === "ship" && (rough || reach) && !sim.inHaven) {
      this.nextVortex = t + (reach ? (rough ? 10 : 20) : this.weather === "hurricane" ? 18 : 45) + Math.random() * 20;
      const f = { x: Math.cos(p.heading), z: Math.sin(p.heading) };
      const ahead = 700 + Math.random() * 600;
      const side = (Math.random() - 0.5) * 900;
      const x = p.x + f.x * ahead - f.z * side;
      const z = p.z + f.z * ahead + f.x * side;
      if (!islandAt(x, z, 200)) {
        if (Math.random() < 0.5) {
          this.whirlpools.push({ id: this.nextId++, x, z, radius: 220 + Math.random() * 120, life: 45 });
          sim.events.push({ k: "vortex", what: "whirlpool", x, z });
        } else {
          const a = Math.random() * Math.PI * 2;
          this.spouts.push({ id: this.nextId++, x, z, vx: Math.cos(a) * 45, vz: Math.sin(a) * 45, life: 50 });
          sim.events.push({ k: "vortex", what: "waterspout", x, z });
        }
      }
    }
    for (const w of this.whirlpools) {
      w.life -= dt;
      for (const s of sim.ships) {
        if (s.sinking >= 0) continue;
        const dx = w.x - s.x;
        const dz = w.z - s.z;
        const d = Math.hypot(dx, dz);
        if (d > w.radius || d < 1) continue;
        // Pulled in, and spun round.
        const k = 1 - d / w.radius;
        s.x += (dx / d) * 70 * k * dt - (dz / d) * 60 * k * dt;
        s.z += (dz / d) * 70 * k * dt + (dx / d) * 60 * k * dt;
        s.heading += 0.6 * k * dt;
        if (d < w.radius * 0.25) sim.strikeShip(s, 28 * dt, true);
      }
    }
    this.whirlpools = this.whirlpools.filter((w) => w.life > 0);
    for (const sp of this.spouts) {
      sp.life -= dt;
      // Wanders, drifting toward you.
      sp.vx += ((p.x - sp.x) / 4000) * dt * 20 + (Math.random() - 0.5) * 30 * dt;
      sp.vz += ((p.z - sp.z) / 4000) * dt * 20 + (Math.random() - 0.5) * 30 * dt;
      const sp2 = Math.hypot(sp.vx, sp.vz);
      if (sp2 > 70) {
        sp.vx *= 70 / sp2;
        sp.vz *= 70 / sp2;
      }
      sp.x += sp.vx * dt;
      sp.z += sp.vz * dt;
      for (const s of sim.ships) {
        if (s.sinking >= 0 || Math.hypot(s.x - sp.x, s.z - sp.z) > 70 + s.cls.beam * 0.5) continue;
        sim.strikeShip(s, 45 * dt, true);
        s.heading += 2.5 * dt;
        s.speed *= 1 - 0.8 * dt;
      }
    }
    this.spouts = this.spouts.filter((s) => s.life > 0);
  }

  // ---------------------------------------------------------------- sirens

  private updateSirens(dt: number) {
    const sim = this.sim;
    const p = sim.player;
    const t = sim.time;
    let pull: Siren | null = null;
    for (const s of this.sirens) {
      if (s.hp <= 0) {
        if (t > s.respawnAt) s.hp = SIREN_HP;
        s.singing = false;
        continue;
      }
      const d = Math.hypot(s.x - p.x, s.z - p.z);
      const singing = sim.mode === "ship" && p.sinking < 0 && d < SIREN_SONG;
      if (singing && !s.singing) sim.events.push({ k: "sirenSong", x: s.x, z: s.z });
      s.singing = singing;
      if (singing && (!pull || d < Math.hypot(pull.x - p.x, pull.z - p.z))) pull = s;
    }
    if (!pull) return;
    const d = Math.hypot(pull.x - p.x, pull.z - p.z);
    // Her song drags you in: your ship drifts toward the rock.
    const strength = (1 - d / SIREN_SONG) * 55;
    p.x += ((pull.x - p.x) / d) * strength * dt;
    p.z += ((pull.z - p.z) / d) * strength * dt;
    // Close in, she lures your crew over the side one by one.
    if (d < SIREN_LURE && t > this.nextLure && sim.save.crew > 0) {
      this.nextLure = t + 6;
      sim.save.crew--;
      sim.refreshPlayerStats();
      sim.events.push({ k: "lured" });
    }
    // Run onto her rock and it tears the hull.
    if (d < 70) sim.strikeShip(p, 18 * dt, true);
  }

  // ---------------------------------------------------------------- the Gnashjaw

  /** Can a monster of this kind swim here: its own sea (home or Reach), not under an island or into the haven. */
  private monsterWater(kind: MonsterKindId, x: number, z: number) {
    const k = MONSTER_KINDS[kind];
    if (inReach(x) !== k.reach || Math.abs(z) > WORLD_HALF - 800) return false;
    if (!k.reach && (x < -WORLD_HALF + 800 || x > REACH_X - STORMWALL - 400)) return false;
    if (islandAt(x, z, 150)) return false;
    return Math.hypot(x - HAVEN.x, z - HAVEN.z) > HAVEN_SAFE_RADIUS + 600;
  }

  private updateMonster(m: Monster, dt: number) {
    const sim = this.sim;
    const k = MONSTER_KINDS[m.kind];
    const p = sim.player;
    const t = sim.time;
    if (m.state === "dead") {
      m.rise = Math.max(0, m.rise - dt);
      if (t > m.respawnAt) {
        const at = monsterSpot(m.kind, Math.random, this.monsters.filter((o) => o !== m && o.state !== "dead"));
        Object.assign(m, { state: "hunt", hp: k.hp, x: at.x, z: at.z });
      }
      return;
    }
    const d = Math.hypot(p.x - m.x, p.z - m.z);
    const prey = sim.mode === "ship" && p.sinking < 0 && !sim.inHaven && inReach(p.x) === k.reach && d < k.sight;
    m.timer -= dt;
    if (m.state === "hunt") {
      m.rise = Math.max(0, m.rise - dt);
      if (prey) {
        // Swims fast under the water, straight for you.
        m.heading = Math.atan2(p.z - m.z, p.x - m.x);
        const step = Math.min(d - 160 * k.size, k.speed * dt);
        if (step > 0) {
          const nx = m.x + Math.cos(m.heading) * step;
          const nz = m.z + Math.sin(m.heading) * step;
          // Islands are in its way (and it won't follow you into Blackwater Cove).
          if (!islandAt(nx, nz, 60) && Math.hypot(nx - HAVEN.x, nz - HAVEN.z) > HAVEN_SAFE_RADIUS) {
            m.x = nx;
            m.z = nz;
          }
        }
        if (d < 320 * Math.max(1, k.size)) {
          m.state = "surface";
          m.timer = 7;
          sim.events.push({ k: "monster", what: "surface", x: m.x, z: m.z, kind: m.kind });
        }
      } else {
        // Wanders the deep, turning away from islands and the edge of its sea.
        m.heading += (Math.random() - 0.5) * dt;
        const nx = m.x + Math.cos(m.heading) * 40 * dt;
        const nz = m.z + Math.sin(m.heading) * 40 * dt;
        if (this.monsterWater(m.kind, nx, nz)) {
          m.x = nx;
          m.z = nz;
        } else m.heading += Math.PI * (0.5 + Math.random() * 0.5);
      }
      return;
    }
    if (m.state === "surface") {
      m.rise = Math.min(1, m.rise + dt * 1.5);
      m.heading = Math.atan2(p.z - m.z, p.x - m.x);
      // Claws and tentacles: held fast while it's up beside you.
      if (k.special === "grab" && prey && m.rise > 0.6 && d < 400 * Math.max(1, k.size)) p.speed *= 1 - Math.min(1, 4 * dt);
      // Every couple of seconds, a lash of its tail.
      if (m.rise >= 1 && Math.floor((m.timer + dt) / 2) !== Math.floor(m.timer / 2) && prey && d < MONSTER_REACH * Math.max(0.7, k.size) + p.cls.length * 0.4) {
        sim.strikeShip(p, k.lash);
        sim.events.push({ k: "monster", what: "lash", x: p.x, z: p.z, kind: m.kind });
        // Stings tangle the rudder; lightning answers the eel's call.
        if (k.special === "tangle") p.speed *= 0.3;
        if (k.special === "shock") {
          sim.strikeShip(p, k.lash * 0.5, true);
          sim.events.push({ k: "lightning", x: p.x, z: p.z });
        }
      }
      if (m.timer <= 0) {
        m.state = "dive";
        m.timer = 4;
      }
      return;
    }
    // Diving: down, then hunting again somewhere else.
    m.rise = Math.max(0, m.rise - dt * 0.8);
    const nx = m.x + Math.cos(m.heading + Math.PI) * 80 * dt;
    const nz = m.z + Math.sin(m.heading + Math.PI) * 80 * dt;
    if (!islandAt(nx, nz, 60)) {
      m.x = nx;
      m.z = nz;
    }
    if (m.timer <= 0) m.state = "hunt";
  }

  // ---------------------------------------------------------------- Mount Cindermaw

  private updateVolcano() {
    const sim = this.sim;
    const t = sim.time;
    const me = sim.mode === "foot" && sim.shore.hero ? sim.shore.hero : sim.player;
    const d = Math.hypot(me.x - VOLCANO.x, me.z - VOLCANO.z);
    if (d > ERUPT_RANGE) {
      this.warned = false;
      return;
    }
    // A rumble first, then fire.
    if (!this.warned && t > this.nextErupt - 3) {
      this.warned = true;
      sim.events.push({ k: "rumble" });
    }
    if (t < this.nextErupt) return;
    this.nextErupt = t + 22 + Math.random() * 14;
    this.warned = false;
    const top = hillProfile(VOLCANO.hill.h, VOLCANO.hill.r, 0);
    sim.events.push({ k: "eruption", x: VOLCANO.x, z: VOLCANO.z });
    for (let i = 0; i < 9; i++) {
      const a = Math.random() * Math.PI * 2;
      // Some land near you, the rest all around the island.
      const near = i < 3;
      const tx = near ? me.x + (Math.random() - 0.5) * 220 : VOLCANO.x + Math.cos(a) * (VOLCANO.radius * 0.4 + Math.random() * (VOLCANO.radius + 700));
      const tz = near ? me.z + (Math.random() - 0.5) * 220 : VOLCANO.z + Math.sin(a) * (VOLCANO.radius * 0.4 + Math.random() * (VOLCANO.radius + 700));
      sim.lobFire(VOLCANO.hill.x, top + 10, VOLCANO.hill.z, tx, tz);
    }
  }

  // ---------------------------------------------------------------- your shots

  /** Your cannonball hitting a siren or the serpent. Returns true if it hit. */
  hitByBall(b: Ball) {
    const sim = this.sim;
    for (const s of this.sirens) {
      if (b.y > 60 || s.hp <= 0 || Math.hypot(b.x - s.x, b.z - s.z) > 34) continue;
      s.hp -= b.damage;
      sim.events.push({ k: "hit", x: b.x, y: b.y, z: b.z, onPlayer: false, byPlayer: true, damage: b.damage });
      if (s.hp <= 0) {
        s.respawnAt = sim.time + 600;
        sim.addBounty(5_000_000, 150, 0);
        sim.events.push({ k: "sirenSilenced", x: s.x, z: s.z });
      }
      return true;
    }
    for (const m of this.monsters) {
      if (m.state === "dead" || m.rise <= 0.5) continue;
      const k = MONSTER_KINDS[m.kind];
      if (b.y > 60 * Math.max(1, k.size)) continue;
      // Crabs, turtles, jellyfish, sharks and the kraken: one round body.
      if (k.shape !== "serpent" && k.shape !== "eel") {
        if (Math.hypot(b.x - m.x, b.z - m.z) > 60 * k.size + 15) continue;
        m.hp -= b.damage;
        sim.events.push({ k: "hit", x: b.x, y: b.y, z: b.z, onPlayer: false, byPlayer: true, damage: b.damage });
        if (m.hp <= 0) {
          m.state = "dead";
          m.respawnAt = sim.time + k.respawn;
          sim.addBounty(k.bounty, k.gold, 0);
          sim.events.push({ k: "monster", what: "slain", x: m.x, z: m.z, kind: m.kind });
        }
        return true;
      }
      // Its body arcs behind the head: count a hit anywhere along it.
      for (let i = 0; i < 6; i++) {
        const bx = m.x - Math.cos(m.heading) * i * 50 * k.size;
        const bz = m.z - Math.sin(m.heading) * i * 50 * k.size;
        if (Math.hypot(b.x - bx, b.z - bz) > 50 * Math.max(0.7, k.size)) continue;
        m.hp -= b.damage;
        sim.events.push({ k: "hit", x: b.x, y: b.y, z: b.z, onPlayer: false, byPlayer: true, damage: b.damage });
        if (m.hp <= 0) {
          m.state = "dead";
          m.respawnAt = sim.time + k.respawn;
          // Harder monsters pay more.
          sim.addBounty(k.bounty, k.gold, 0);
          sim.events.push({ k: "monster", what: "slain", x: m.x, z: m.z, kind: m.kind });
        }
        return true;
      }
    }
    return false;
  }
}
