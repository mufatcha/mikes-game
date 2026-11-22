/**
 * Odds and ends of the pirate's life:
 *  - potions: short boosts (Strength, Swiftness, Ironhide, Sea Breath);
 *  - mutations: permanent changes from eating a glowing mutagen;
 *  - sunken ships: wrecks on the sea floor, marked by a mast sticking out of
 *    the water; stop beside one and dive for what's left aboard;
 *  - monkeys: on the wild and tribal islands they snatch your gold and run
 *    (hit one to get it back), or feed one fresh fruit and it's your pet;
 *  - hiding spots: bushes and hay bales to duck into when guards are after you;
 *  - the Port Sterling railway: a little steam train that loops the town.
 */
import type { Sim } from "./sim";
import { ISLANDS, REACH_X, REACH_EAST, STORMWALL, WORLD_HALF, groundHeight, islandAt, type Island } from "./world";

// ---------------------------------------------------------------- potions

export type PotionId = "strength" | "swiftness" | "ironhide" | "seabreath";
export const POTIONS: Record<PotionId, { id: PotionId; name: string; effect: string; seconds: number; price: number; color: string }> = {
  strength: { id: "strength", name: "Potion of Strength", effect: "Blades and fists hit 50% harder", seconds: 60, price: 120, color: "#ef4444" },
  swiftness: { id: "swiftness", name: "Potion of Swiftness", effect: "Run 40% faster", seconds: 60, price: 100, color: "#38bdf8" },
  ironhide: { id: "ironhide", name: "Ironhide Draught", effect: "Take half damage", seconds: 45, price: 150, color: "#a1a1aa" },
  seabreath: { id: "seabreath", name: "Sea Breath Elixir", effect: "Breathe underwater: dive as long as you like", seconds: 180, price: 90, color: "#2dd4bf" },
};
export const POTION_IDS = Object.keys(POTIONS) as PotionId[];

// ---------------------------------------------------------------- mutations

export type MutationId = "gills" | "scales" | "nighteyes" | "longarms" | "thickhide";
export const MUTATIONS: Record<MutationId, { id: MutationId; name: string; effect: string }> = {
  gills: { id: "gills", name: "Gills", effect: "Hold your breath three times as long underwater, and swim 50% faster" },
  scales: { id: "scales", name: "Scales", effect: "Green scales: take 12% less damage" },
  nighteyes: { id: "nighteyes", name: "Night Eyes", effect: "Glowing eyes: the night is bright as dusk to you" },
  longarms: { id: "longarms", name: "Long Arms", effect: "Your blades and fists reach 35% farther" },
  thickhide: { id: "thickhide", name: "Thick Hide", effect: "+40 health" },
};
export const MUTATION_IDS = Object.keys(MUTATIONS) as MutationId[];

/** What your mutations and active potions do, as multipliers. */
export function boostFx(sim: Sim) {
  const m = sim.save.mutations;
  const on = (p: PotionId) => (sim.buffs[p] ?? 0) > sim.time;
  return {
    melee: on("strength") ? 1.5 : 1,
    speed: on("swiftness") ? 1.4 : 1,
    armor: (on("ironhide") ? 0.5 : 1) * (m.includes("scales") ? 0.88 : 1),
    reach: m.includes("longarms") ? 1.35 : 1,
    health: m.includes("thickhide") ? 40 : 0,
    swim: m.includes("gills") ? 1.5 : 1,
    breath: m.includes("gills") ? 3 : 1,
    seaBreath: on("seabreath"),
    nightEyes: m.includes("nighteyes"),
  };
}

// ---------------------------------------------------------------- sunken ships

export interface Wreck {
  id: number;
  name: string;
  x: number;
  z: number;
  /** Tilt of the broken mast, for the picture. */
  lean: number;
}

const WRECK_NAMES = ["the Gilded Gull", "the Red Widow", "the Merrow's Kiss", "the Sea Lantern", "the Old Admiral", "the Drowned Crown", "the Salt Hound", "the Silver Mare", "the Black Tern", "the Lost Promise", "the Iron Saint", "the Weeping Bell"];

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Wrecks on the sea floor: seven in the old sea, five out in the Reach, away from islands. */
export const WRECKS: Wreck[] = (() => {
  const r = rng(55511);
  const out: Wreck[] = [];
  for (let tries = 0; out.length < 12 && tries < 4000; tries++) {
    const reach = out.length >= 7;
    const x = reach ? REACH_X + STORMWALL + 1200 + r() * (REACH_EAST - REACH_X - STORMWALL - 2400) : (r() * 2 - 1) * (WORLD_HALF - 1200);
    const z = (r() * 2 - 1) * (WORLD_HALF - 1200);
    if (islandAt(x, z, 600) || Math.hypot(x, z) < 1500) continue;
    if (out.some((w) => Math.hypot(w.x - x, w.z - z) < 3000)) continue;
    out.push({ id: out.length, name: WRECK_NAMES[out.length], x, z, lean: (r() - 0.5) * 0.9 });
  }
  return out;
})();

/** How long a dive takes to search a wreck (seconds of breath needed). */
export const DIVE_TIME = 16;
/** Your breath, holding it. */
export const BASE_BREATH = 12;
export const WRECK_RESPAWN = 1200;
/** A mutagen bought off the black market. */
export const MUTAGEN_PRICE = 2500;

// ---------------------------------------------------------------- the railway

/** The town the railway runs round: the biggest one. */
export const TRAIN_ISLAND: Island = ISLANDS.find((i) => i.name === "Port Sterling") ?? ISLANDS.filter((i) => i.kind === "town").sort((a, b) => b.radius - a.radius)[0];
/** The loop of track, just inside the beach. */
export const TRAIN_RADIUS = TRAIN_ISLAND.radius * 0.9;
const TRAIN_SPEED = 45;

// ---------------------------------------------------------------- monkeys

export interface Monkey {
  id: number;
  island: number;
  x: number;
  z: number;
  home: { x: number; z: number };
  state: "idle" | "steal" | "flee";
  /** What it's running off with. */
  carry: { gold: number; item: string | null } | null;
  timer: number;
  heading: number;
}

/**
 * The extras that live with you ashore: monkeys, hiding, the train, your pet
 * monkey, and your potion buffs and dives (kept on the sim).
 */
export class Extras {
  monkeys: Monkey[] = [];
  /** The hiding spot you're crouched in, if any. */
  hiding: { x: number; z: number } | null = null;
  /** Where the train is round its loop (radians), and whether you're riding it. */
  trainAngle = 0;
  riding = false;
  /** Your pet monkey's position (ashore with you). */
  pet: { x: number; z: number; heading: number } | null = null;
  private nextPetFind = 60;
  private nextId = 1;
  private loadedMonkeys = new Set<number>();

  constructor(private sim: Sim) {}

  /** Where the train's carriages are: the engine first. */
  carriages() {
    const I = TRAIN_ISLAND;
    return [0, 1, 2].map((i) => {
      const a = this.trainAngle - i * (34 / TRAIN_RADIUS);
      return { x: I.x + Math.cos(a) * TRAIN_RADIUS, z: I.z + Math.sin(a) * TRAIN_RADIUS, heading: a + Math.PI / 2 };
    });
  }

  step(dt: number) {
    const sim = this.sim;
    const h = sim.shore.hero;
    // The train runs whether anyone's aboard or not.
    this.trainAngle += (TRAIN_SPEED / TRAIN_RADIUS) * dt;
    if (!h || h.dead >= 0) {
      this.monkeys = [];
      this.loadedMonkeys.clear();
      this.hiding = null;
      this.riding = false;
      this.pet = null;
      return;
    }
    if (this.riding) {
      const c = this.carriages()[1];
      h.x = c.x;
      h.z = c.z;
      // Sat in the open car, behind the engine.
      h.y = (groundHeight(c.x, c.z) ?? h.y) + 8;
      h.moving = false;
    }
    this.updateMonkeys(h, dt);
    this.updatePet(h, dt);
  }

  // ---------------------------------------------------------------- monkeys

  private updateMonkeys(h: { x: number; z: number; island: number }, dt: number) {
    const sim = this.sim;
    const isl = ISLANDS[h.island];
    // Monkeys come down from the palms when you land on their island.
    if (isl && !this.loadedMonkeys.has(isl.index)) {
      this.loadedMonkeys.add(isl.index);
      for (const m of isl.monkeys) {
        this.monkeys.push({ id: this.nextId++, island: isl.index, x: m.x + 6, z: m.z, home: { ...m }, state: "idle", carry: null, timer: 10 + Math.random() * 20, heading: 0 });
      }
    }
    for (const m of this.monkeys) {
      m.timer -= dt;
      const dx = h.x - m.x;
      const dz = h.z - m.z;
      const d = Math.hypot(dx, dz);
      let tx = m.home.x + Math.cos(sim.time + m.id) * 14;
      let tz = m.home.z + Math.sin(sim.time + m.id) * 14;
      let speed = 30;
      if (m.state === "idle") {
        // Every so often, a monkey with its eye on your purse comes for it.
        if (m.island === h.island && d < 160 && m.timer <= 0 && !this.hiding) {
          if (Math.random() < 0.5) m.state = "steal";
          m.timer = 12 + Math.random() * 15;
        }
      } else if (m.state === "steal") {
        tx = h.x;
        tz = h.z;
        speed = 95;
        if (d < 9) {
          const s = sim.save;
          const gold = Math.min(150, Math.floor(s.gold * 0.08));
          let item: string | null = null;
          if (gold < 10) {
            const have = (["bomb", "tonic", "smoke"] as const).filter((k) => s.items[k] > 0);
            if (have.length) {
              item = have[Math.floor(Math.random() * have.length)];
              s.items[item as "bomb"]--;
            }
          }
          s.gold -= gold;
          m.carry = { gold, item };
          m.state = "flee";
          m.timer = 15;
          sim.events.push({ k: "monkey", what: "stole", gold, item });
        } else if (m.timer <= 0) m.state = "idle";
      } else {
        // Off with the loot, away from you; gone for good if it gets away.
        tx = m.x - dx;
        tz = m.z - dz;
        speed = 85;
        if (m.timer <= 0) {
          m.carry = null;
          m.state = "idle";
          m.x = m.home.x;
          m.z = m.home.z;
          m.timer = 40;
          sim.events.push({ k: "monkey", what: "escaped", gold: 0, item: null });
          continue;
        }
      }
      const gx = tx - m.x;
      const gz = tz - m.z;
      const gd = Math.hypot(gx, gz);
      if (gd > 2) {
        const step = Math.min(gd, speed * dt);
        const nx = m.x + (gx / gd) * step;
        const nz = m.z + (gz / gd) * step;
        if (groundHeight(nx, nz) !== null) {
          m.x = nx;
          m.z = nz;
        }
        m.heading = Math.atan2(gz, gx);
      }
    }
  }

  /** A blow landing near a monkey: if it's carrying your loot, you get it back (and then some). */
  hitMonkeys(x: number, z: number, reach: number) {
    for (const m of this.monkeys) {
      if (m.state === "idle" || Math.hypot(m.x - x, m.z - z) > reach) continue;
      const s = this.sim.save;
      const bonus = 10 + Math.floor(Math.random() * 25);
      if (m.carry) {
        s.gold += m.carry.gold + bonus;
        if (m.carry.item) s.items[m.carry.item as "bomb"]++;
      }
      this.sim.events.push({ k: "monkey", what: "caught", gold: (m.carry?.gold ?? 0) + bonus, item: m.carry?.item ?? null });
      m.carry = null;
      m.state = "idle";
      m.x = m.home.x;
      m.z = m.home.z;
      m.timer = 40;
      return true;
    }
    return false;
  }

  /** A calm monkey near you that you could befriend with fresh fruit. */
  tameable(h: { x: number; z: number }) {
    if (this.sim.save.pet) return null;
    return this.monkeys.find((m) => m.state === "idle" && Math.hypot(m.x - h.x, m.z - h.z) < 24) ?? null;
  }

  /** Feed a monkey a fresh fruit: it's yours. */
  tame(m: Monkey) {
    const s = this.sim.save;
    const i = s.food.findIndex((f) => f.food === "fruit");
    if (i < 0) return false;
    s.food.splice(i, 1);
    s.pet = true;
    this.monkeys = this.monkeys.filter((x) => x !== m);
    this.sim.events.push({ k: "monkey", what: "tamed", gold: 0, item: null });
    return true;
  }

  private updatePet(h: { x: number; z: number; heading: number }, dt: number) {
    const sim = this.sim;
    if (!sim.save.pet) {
      this.pet = null;
      return;
    }
    this.pet ??= { x: h.x - 10, z: h.z, heading: 0 };
    // Scampers along at your heels.
    const tx = h.x - Math.cos(h.heading) * 12 + Math.sin(h.heading) * 8;
    const tz = h.z - Math.sin(h.heading) * 12 - Math.cos(h.heading) * 8;
    const d = Math.hypot(tx - this.pet.x, tz - this.pet.z);
    if (d > 300) {
      this.pet.x = tx;
      this.pet.z = tz;
    } else if (d > 3) {
      const step = Math.min(d, (d > 40 ? 150 : 80) * dt);
      this.pet.x += ((tx - this.pet.x) / d) * step;
      this.pet.z += ((tz - this.pet.z) / d) * step;
      this.pet.heading = Math.atan2(tz - this.pet.z, tx - this.pet.x);
    }
    // Now and then it turns up a coin or two.
    if (sim.time > this.nextPetFind) {
      this.nextPetFind = sim.time + 45 + Math.random() * 30;
      const gold = 5 + Math.floor(Math.random() * 26);
      sim.save.gold += gold;
      sim.events.push({ k: "monkey", what: "found", gold, item: null });
    }
  }

  // ---------------------------------------------------------------- hiding

  /** A hiding spot near you on your island. */
  hideSpot(h: { x: number; z: number; island: number }) {
    const isl = ISLANDS[h.island];
    return isl?.hides.find((s) => Math.hypot(s.x - h.x, s.z - h.z) < 16) ?? null;
  }

  hide(h: { x: number; z: number; island: number }) {
    const s = this.hideSpot(h);
    if (!s) return;
    this.hiding = { x: s.x, z: s.z };
    h.x = s.x;
    h.z = s.z;
    this.sim.events.push({ k: "hide", on: true, kind: s.kind });
  }

  unhide() {
    if (!this.hiding) return;
    this.hiding = null;
    this.sim.events.push({ k: "hide", on: false, kind: "bush" });
  }

  // ---------------------------------------------------------------- the train

  /** Close enough to a carriage to hop on. */
  nearTrain(h: { x: number; z: number; island: number }) {
    if (h.island !== TRAIN_ISLAND.index || this.riding) return false;
    return this.carriages().some((c) => Math.hypot(c.x - h.x, c.z - h.z) < 30);
  }

  ride(on: boolean) {
    this.riding = on;
    const h = this.sim.shore.hero;
    if (!on && h) {
      // Hop off to the inside of the track.
      const a = Math.atan2(h.z - TRAIN_ISLAND.z, h.x - TRAIN_ISLAND.x);
      h.x = TRAIN_ISLAND.x + Math.cos(a) * (TRAIN_RADIUS - 22);
      h.z = TRAIN_ISLAND.z + Math.sin(a) * (TRAIN_RADIUS - 22);
    }
    this.sim.events.push({ k: "train", on });
  }
}
