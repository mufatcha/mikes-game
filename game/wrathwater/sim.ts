/**
 * Wrathwater simulation: ships, cannon fire, AI, bounty and wanted level.
 * Pure game logic with no rendering, so it can be tested on its own.
 *
 * Coordinates: the sea is the x/z plane, y is up. A heading of 0 points along
 * +x; forward is (cos h, sin h) and starboard (right) is (-sin h, cos h).
 */
import type { CrewFx, CrewShip, WorldSnap } from "../../shared/wrathwater";
import {
  HUNTERS_BY_STARS,
  KING_BOUNTY,
  ESCORT_CREW,
  SHIP_CLASSES,
  SHIP_TIERS,
  crewedEscorts,
  fleetRoom,
  flagshipCrew,
  playerClass,
  playerStats,
  rankFor,
  type Faction,
  type StructureId,
  type ShipClass,
  type ShipClassId,
} from "./data";
import { Shore, type WalkerKind } from "./foot";
import { Hazards, type MonsterKindId, type WeatherKind } from "./hazards";
import { HOME_ISLAND, produce } from "./home";
import { crewFx, raceFx, syncMates } from "./crew";
import { CLUES } from "./clues";
import { Deck } from "./deck";
import { BASE_BREATH, DIVE_TIME, Extras, MUTATIONS, MUTATION_IDS, POTIONS, WRECKS, WRECK_RESPAWN, boostFx, type MutationId, type PotionId } from "./extras";
import {
  FOODS,
  FRUIT_MOVES,
  HUNGER_TIME,
  POISON_TIME,
  STRETCH,
  STRETCH_MOVES,
  WEAPON_ORDER,
  skillEffects,
  type FruitId,
  type FruitMove,
  type ItemId,
  type MoveDef,
  type StretchMove,
  type WeaponId,
} from "./items";
import type { SaveData } from "./save";
import {
  FORTRESS,
  HAVEN,
  HAVEN_SAFE_RADIUS,
  ISLANDS,
  VOLCANO,
  REACH_X,
  WORLD_HALF,
  WORLD_MAX_X,
  WORLD_MIN_X,
  clampToWorld,
  edgeDistance,
  groundHeight,
  inReach,
  inStormwall,
  islandAt,
  type BuildingKind,
  type ServiceKind,
  type SpotKind,
} from "./world";

export const GRAVITY = 160;
const BALL_SPEED = 390;
const SINK_TIME = 6;
const PICKUP_RADIUS = 48;
/** Ships farther than this from you (and not chasing you) sail off and are removed. */
const DESPAWN_RANGE = 3400;
/** Marines notice you within this range. */
const MARINE_SIGHT = 1300;
/** Out of every Marine's sight for this long and your wanted level starts dropping. */
const HIDE_TIME = 18;

export type Side = 1 | -1; // 1 = starboard (right), -1 = port (left)

export interface ShipStats {
  hull: number;
  speed: number;
  turn: number;
  cannonsPerSide: number;
  damage: number;
  reload: number;
  range: number;
}

export interface Ship {
  id: number;
  cls: ShipClass;
  faction: Faction;
  stats: ShipStats;
  x: number;
  z: number;
  heading: number;
  speed: number;
  /** 0..1 fraction of top speed the ship is trying to reach. */
  throttle: number;
  /** -1 (hard to port) .. 1 (hard to starboard). */
  rudder: number;
  hp: number;
  /** Seconds until each side can fire again. */
  reload: { [side: number]: number };
  /** Seconds since it started sinking, or -1 while afloat. */
  sinking: number;
  hitByPlayer: boolean;
  /** The rare pirate brig carrying the Stretch Fruit (purple lantern, glowing chest on deck). */
  fruitCarrier?: boolean;
  /** Seconds left burning (Flame-Flame Fruit). */
  burn: number;
  /** One of your escort ships, sailing with you. */
  escort?: boolean;
  /** Beaten: colors struck, dead in the water, waiting to be boarded and looted. */
  surrendered?: boolean;
  /** Cinder Mawgrave's Cinderwake. */
  boss?: boolean;
  /** Skarn Vell's lookout boat, watching Blackwater Cove (the tutorial's first fight). */
  lookout?: boolean;
  /** Crew mode, on a crew member's side: one of the captain's world's ships, mirrored (never steered or hurt here). */
  mirror?: boolean;
  /** Which of the boss's fight stages it's reached (0, then 1 when it calls for help, 2 when enraged). */
  phase?: number;
  /** A friend's ship (their player id): placed by the network, never steered here. */
  remote?: string;
  /** Captain's name over a friend's ship, with their bounty. */
  label?: string;
  /** A friend hidden in Smoke-Smoke smoke. */
  cloaked?: boolean;
  ai: {
    hunter: boolean;
    angered: boolean;
    waypoint: { x: number; z: number };
    nextWaypoint: number;
  };
}

export interface Ball {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  owner: number;
  byPlayer: boolean;
  damage: number;
  /** A Flame-Flame fireball: sets what it hits on fire. */
  fire?: boolean;
  /** Fired by a friend: only for show here (their game decides what it hits). */
  remote?: boolean;
}

export interface Crate {
  id: number;
  x: number;
  z: number;
  gold: number;
  /** A floating chest with a Devil Fruit in it (from the fruit brig). */
  fruit?: FruitId;
}

export type SimEvent =
  | { k: "fire"; shipId: number; side: Side; byPlayer: boolean; x: number; z: number; count: number }
  | { k: "hit"; x: number; y: number; z: number; onPlayer: boolean; byPlayer: boolean; damage: number }
  | { k: "splash"; x: number; z: number }
  | { k: "sunk"; shipId: number; name: string; faction: Faction; bounty: number; gold: number; byPlayer: boolean; x: number; z: number }
  | { k: "playerSunk" }
  | { k: "crate"; gold: number; x: number; z: number }
  | { k: "scrape" }
  | { k: "rank"; title: string }
  | { k: "king" }
  | { k: "stars"; stars: number; prev: number }
  // On foot
  | { k: "ashore"; island: string }
  | { k: "board" }
  | { k: "swing"; x: number; z: number; byHero: boolean }
  | { k: "noAmmo" }
  | { k: "gunshot"; x: number; z: number; byHero: boolean; weapon: WeaponId; aim?: number }
  | { k: "impact"; x: number; y: number; z: number; fire: boolean }
  | { k: "explosion"; x: number; z: number; radius: number }
  | { k: "walkerHit"; x: number; y: number; z: number; damage: number }
  | { k: "walkerDown"; x: number; z: number; kind: WalkerKind; bounty: number; gold: number; island: number; who?: string }
  | { k: "heroHit"; damage: number }
  | { k: "heroDown" }
  | { k: "drowning" }
  | { k: "power"; fruit: FruitId; x: number; z: number; tx: number; tz: number; atSea?: boolean; move?: StretchMove | FruitMove; awake?: boolean; remote?: boolean }
  | { k: "fruitFound"; fruit: FruitId }
  | { k: "loot"; x: number; z: number; gold: number; weapon: WeaponId | null; wood: number; iron: number; powder: number; ammo: number; smashed?: boolean; spot?: string; kind?: SpotKind | "body" }
  | { k: "service"; building: ServiceKind; island: number; index: number }
  | { k: "crewLost"; lost: number }
  | { k: "store"; building: ServiceKind | null }
  | { k: "vaultKey"; keys: number; island: number }
  | { k: "vaultOpened" }
  | { k: "carrierSighted" }
  | { k: "switchMove"; move: string }
  | { k: "ate"; name: string; spoiled: boolean; poisoned: boolean }
  | { k: "itemUsed"; item: ItemId }
  | { k: "questGiver"; island: number }
  | { k: "deserted" }
  | { k: "surrender"; name: string; x: number; z: number }
  | { k: "boarded"; name: string; gold: number; sailors: number; wood: number; iron: number; powder: number; ammo: number }
  | { k: "escortLost"; crew: number }
  | { k: "rammed"; name: string; damage: number }
  | { k: "crewDown" }
  | { k: "stormwall"; small: boolean }
  | { k: "weather"; kind: WeatherKind }
  | { k: "lightning"; x: number; z: number }
  | { k: "sirenSong"; x: number; z: number }
  | { k: "sirenSilenced"; x: number; z: number }
  | { k: "lured" }
  | { k: "rumble" }
  | { k: "vortex"; what: "whirlpool" | "waterspout"; x: number; z: number }
  | { k: "eruption"; x: number; z: number }
  | { k: "monster"; what: "surface" | "lash" | "slain"; x: number; z: number; kind: MonsterKindId }
  | { k: "gust" }
  | { k: "deck"; on: boolean }
  | { k: "clue"; n: number }
  | { k: "tribeMet" }
  | { k: "skarn" }
  | { k: "coveFreed" }
  | { k: "rogueWave"; x: number; z: number; lost: boolean }
  | { k: "bossAppears" }
  | { k: "bossPhase"; phase: number }
  | { k: "bossDefeated" }
  | { k: "homeSign" }
  | { k: "hunger"; level: "hungry" | "starving" }
  | { k: "awakened"; on: boolean }
  | { k: "monkey"; what: "stole" | "escaped" | "caught" | "tamed" | "found"; gold: number; item: string | null }
  | { k: "hide"; on: boolean; kind: "bush" | "hay" }
  | { k: "train"; on: boolean }
  | { k: "dive"; what: "start" | "done" | "short" | "drowned" | "aborted"; wreck: string; diver: string; gold?: number; potion?: PotionId | null; mutagen?: boolean; weapon?: WeaponId | null; wood?: number; iron?: number }
  | { k: "potion"; potion: PotionId; on: boolean }
  | { k: "mutation"; mutation: MutationId }
  | { k: "robbed"; building: BuildingKind; town: string; gold: number; weapon: WeaponId | null; wood: number; iron: number; powder: number; ammo: number };

/** For the network: what you did that your friends should see, and hits you landed on them. */
export type NetOut = { k: "fx"; fx: CrewFx } | { k: "hit"; to: string; dmg: number; foot: boolean; fire: boolean };

export interface PlayerInput {
  /** Sail setting 0 (anchored) .. 3 (full sail). */
  sails: number;
  rudder: number;
  fire: Side | null;
  /** On foot: wanted walking direction in world space (length up to 1). */
  moveX: number;
  moveZ: number;
  sprint: boolean;
  /** Climbing the rigging: up (1) or down (-1). */
  climb: number;
  /** Where the camera looks (map angle); aims guns, powers and swings. */
  aimYaw: number;
  /** One-shot presses, cleared every step. */
  attack: boolean;
  interact: boolean;
  ability: boolean;
  /** Held buttons. */
  attackHeld: boolean;
  aiming: boolean;
  interactHeld: boolean;
  /** First-person view: you always face where you look. */
  firstPerson: boolean;
}

/** The awakened form lasts this long, then needs a rest. */
export const AWAKEN_TIME = 45;
export const AWAKEN_COOLDOWN = 75;
/** Awakened, every Stretch move recharges this much faster. */
const AWAKE_CD = 0.15;
/** Warships guarding the fortress at once. */
const FORT_GUARDS = 7;

const wrap = (a: number) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const rand = (lo: number, hi: number) => lo + Math.random() * (hi - lo);
const randInt = (lo: number, hi: number) => Math.floor(rand(lo, hi + 1));

/** Your escort ships: sturdy brigs flying your colors. */
const ESCORT_CLASS: ShipClass = { ...SHIP_CLASSES.pirate_brig, name: "Escort Brig", faction: "player", bounty: 0, gold: [0, 0] };

export function forward(h: number) {
  return { x: Math.cos(h), z: Math.sin(h) };
}

export function sideNormal(h: number, side: Side) {
  return { x: -Math.sin(h) * side, z: Math.cos(h) * side };
}

/** Heat a sinking adds to your wanted level. */
const SINK_HEAT: Partial<Record<ShipClassId, number>> = {
  merchant_cog: 0.9,
  treasure_galleon: 1.3,
  marine_sloop: 1.2,
  marine_frigate: 1.4,
  marine_warship: 1.7,
  marine_flagship: 2.2,
};

export class Sim {
  time = 0;
  ships: Ship[] = [];
  balls: Ball[] = [];
  crates: Crate[] = [];
  events: SimEvent[] = [];
  player!: Ship;
  /** Wanted level, 0..5 (shown as stars, rounded up). */
  heat = 0;
  input: PlayerInput = {
    sails: 0, rudder: 0, fire: null, moveX: 0, moveZ: 0, sprint: false, aimYaw: 0,
    attack: false, interact: false, ability: false, attackHeld: false, aiming: false, interactHeld: false, firstPerson: false, climb: 0,
  };
  /** Sailing your ship, or ashore on foot. */
  mode: "ship" | "foot" = "ship";
  /** Seconds until your Devil Fruit power is ready again. */
  /** Every fruit but the Stretch Fruit: which of its three moves is selected, and each one's cooldown. */
  fruitMove = 0;
  fruitCd = [0, 0, 0];
  /** Iron Skin, Tailwind and food poisoning last until these times. */
  ironUntil = 0;
  windUntil = 0;
  poisonedUntil = 0;
  private lastHungerWarn: "" | "hungry" | "starving" = "";
  shore = new Shore(this);
  /**
   * Crew mode, on a crew member's side: this game mirrors the captain's. It
   * spawns nothing of its own and takes no damage; your ship is the captain's,
   * and everything around it comes from the captain's game.
   */
  puppet = false;
  /** Crew mode, captain's side: how many friends are aboard (each takes an AI crewmate's place on deck). */
  humanCrew = 0;
  /** Crew mode: friends are shipmates, so nobody can hurt anybody. */
  noPvp = false;
  /** Crew mode, on the captain's side: send what NPC ships fire to the crew. */
  shareWorld = false;
  /** Crew mode: the captain's player id (on the crew's side), and how a crew member's cannon order gets sent. */
  crewHost: string | null = null;
  orderFire: ((side: Side) => void) | null = null;
  /** You on your own deck (when you've left the wheel), and the gangplank when you're docked. */
  deck = new Deck(this);
  /** Weather, sirens, the sea serpent and the volcano. */
  hazards = new Hazards(this);
  /** Monkeys, hiding spots, the railway and your pet. */
  extras = new Extras(this);
  /** Active potions: each one's end time. */
  buffs: Partial<Record<PotionId, number>> = {};
  /** A dive under way at a wreck. */
  dive: { wreck: number; t: number; breath: number; diver: string; mate: number | null } | null = null;
  /** Wrecks you've emptied, and when they've something new in them. */
  wreckSpent = new Map<number, number>();
  private hiddenUntil = -1;
  /** Sent to your friends by the engine each step. */
  outbox: NetOut[] = [];
  /** The friend who last hurt you, and when (for credit if you go down). */
  lastPvp: { by: string; at: number } | null = null;

  private nextId = 1;
  private lastSeen = -999;
  private nextHunterSpawn = 0;
  private nextAmbientSpawn = 0;
  private lastScrape = -999;
  private lastStars = 0;

  constructor(public save: SaveData) {
    this.spawnPlayer();
    for (let i = 0; i < 50; i++) this.spawnCrate();
  }

  get stars() {
    return this.heat <= 0.001 ? 0 : Math.min(5, Math.ceil(this.heat));
  }

  /** Hidden in Smoke-Smoke smoke: Marines lose track of you. */
  get hidden() {
    return this.time < this.hiddenUntil || !!this.extras?.hiding;
  }

  /** Your potion and mutation boosts. */
  get boosts() {
    return boostFx(this);
  }

  /** Read the next clue on the trail to the lost tribe. */
  readClue() {
    if (this.save.clues >= CLUES.length) return;
    this.save.clues++;
    this.events.push({ k: "clue", n: this.save.clues });
  }

  /**
   * Meet the lost Ithren at last: their elder's gifts (gold, mutagens, a
   * potion of each kind) and their blessing (+10% hull, and more health ashore).
   */
  meetTribe() {
    const s = this.save;
    if (s.tribeMet) return;
    // Found them without the clues? It still counts.
    s.clues = CLUES.length;
    s.tribeMet = true;
    s.gold += 15_000;
    s.mutagens += 2;
    for (const id of Object.keys(s.potions) as PotionId[]) s.potions[id]++;
    const h = this.shore.hero;
    if (h) {
      h.maxHp += 25;
      h.hp += 25;
    }
    this.refreshPlayerStats();
    this.events.push({ k: "tribeMet" });
  }

  /** Drink a potion from your pack. */
  drinkPotion(id: PotionId) {
    const s = this.save;
    if (s.potions[id] <= 0) return false;
    s.potions[id]--;
    this.buffs[id] = Math.max(this.time, this.buffs[id] ?? 0) + POTIONS[id].seconds;
    this.events.push({ k: "potion", potion: id, on: true });
    return true;
  }

  /** Drink a mutagen: something in you changes for good (something new each time while there's anything left). */
  drinkMutagen() {
    const s = this.save;
    if (s.mutagens <= 0) return null;
    const left = MUTATION_IDS.filter((m) => !s.mutations.includes(m));
    if (!left.length) return null;
    s.mutagens--;
    const m = left[Math.floor(Math.random() * left.length)];
    s.mutations.push(m);
    const h = this.shore.hero;
    if (m === "thickhide" && h) {
      h.maxHp += 40;
      h.hp += 40;
    }
    this.events.push({ k: "mutation", mutation: m });
    return MUTATIONS[m];
  }

  /** A wreck under your keel worth diving to: you're stopped (or nearly) right beside it. */
  wreckHere() {
    const p = this.player;
    if (this.mode !== "ship" || p.sinking >= 0 || this.dive) return null;
    const w = WRECKS.find((w) => Math.hypot(w.x - p.x, w.z - p.z) < 170);
    if (!w) return null;
    return { wreck: w, slow: Math.abs(p.speed) < 10, spent: (this.wreckSpent.get(w.id) ?? 0) > this.time };
  }

  /**
   * Go over the side. Fruit eaters sink like stones, so a crewmate dives for
   * you (and a non-merfolk one may not come back up).
   */
  startDive() {
    const here = this.wreckHere();
    if (!here || !here.slow || here.spent) return false;
    const s = this.save;
    if (s.fruit) {
      const mate = s.mates.find((m) => m.race === "merfolk") ?? s.mates[0];
      if (!mate) return false;
      this.dive = { wreck: here.wreck.id, t: 0, breath: mate.race === "merfolk" ? Infinity : DIVE_TIME, diver: mate.name, mate: mate.id };
    } else {
      const b = this.boosts;
      const breath = b.seaBreath ? Infinity : BASE_BREATH * (s.race === "merfolk" ? 2 : 1) * b.breath;
      this.dive = { wreck: here.wreck.id, t: 0, breath, diver: "you", mate: null };
    }
    this.events.push({ k: "dive", what: "start", wreck: here.wreck.name, diver: this.dive.diver });
    return true;
  }

  private updateDive(dt: number) {
    const d = this.dive;
    if (!d) return;
    const w = WRECKS[d.wreck];
    const p = this.player;
    // Sailing off with your diver still down there: they swim back, empty-handed.
    if (this.mode !== "ship" || Math.abs(p.speed) > 25 || Math.hypot(w.x - p.x, w.z - p.z) > 260) {
      this.dive = null;
      this.events.push({ k: "dive", what: "aborted", wreck: w.name, diver: d.diver });
      return;
    }
    d.t += dt;
    if (d.t < Math.min(DIVE_TIME, d.breath)) return;
    this.dive = null;
    const s = this.save;
    // A crewmate who isn't merfolk might not make it back up.
    if (d.mate !== null && d.breath !== Infinity && Math.random() < 0.2) {
      s.mates = s.mates.filter((m) => m.id !== d.mate);
      s.crew = Math.max(0, s.crew - 1);
      this.refreshPlayerStats();
      this.wreckSpent.set(w.id, this.time + 60);
      this.events.push({ k: "dive", what: "drowned", wreck: w.name, diver: d.diver });
      return;
    }
    // The stone tablet on the clue trail.
    const clue = CLUES[this.save.clues];
    if (clue && clue.wreck === w.id) this.readClue();
    // Out of breath before you'd searched the whole hold: you grab what you can.
    const share = Math.min(1, d.breath / DIVE_TIME);
    const reach = w.x > REACH_X ? 2 : 1;
    const gold = Math.floor((300 + Math.random() * 600) * reach * share);
    const wood = Math.floor((2 + Math.random() * 5) * share);
    const iron = Math.floor((1 + Math.random() * 4) * share);
    s.gold += gold;
    s.materials.wood += wood;
    s.materials.iron += iron;
    let potion: PotionId | null = null;
    if (Math.random() < 0.3 * share) {
      const ids = Object.keys(POTIONS) as PotionId[];
      potion = ids[Math.floor(Math.random() * ids.length)];
      s.potions[potion]++;
    }
    const mutagen = Math.random() < (reach > 1 ? 0.3 : 0.15) * share;
    if (mutagen) s.mutagens++;
    let weapon: WeaponId | null = null;
    if (Math.random() < 0.1 * share) {
      const missing = WEAPON_ORDER.filter((x) => x !== "fists" && x !== "dull_sword" && !s.weapons.includes(x));
      if (missing.length) {
        weapon = missing[Math.floor(Math.random() * missing.length)];
        s.weapons.push(weapon);
      }
    }
    this.wreckSpent.set(w.id, this.time + WRECK_RESPAWN);
    this.events.push({ k: "dive", what: share < 1 ? "short" : "done", wreck: w.name, diver: d.diver, gold, potion, mutagen, weapon, wood, iron });
  }

  smoke(seconds: number) {
    this.hiddenUntil = this.time + seconds;
    this.lastSeen = -999;
  }

  /** A Marine on foot can see you. */
  seenByMarines() {
    if (!this.hidden) this.lastSeen = this.time;
  }

  /** Robbing in Blackwater Cove makes it unsafe for you until this time. */
  havenUnsafeUntil = 0;
  private nextFortGuard = 0;
  /** Cheat: nothing can hurt you or your ship. */
  god = false;

  /** The Kill Order Fruit's awakened form: on until this time, ready again at awakenReadyAt. */
  awakenedUntil = 0;
  awakenReadyAt = 0;
  private wasAwakened = false;
  get awakened() {
    return this.time < this.awakenedUntil;
  }
  /** Only once you've eaten the fruit and read its real name in the vault. */
  get canAwaken() {
    return this.save.trueName && this.save.fruit === "gomu";
  }
  /** Wake the fruit's true power for a while. Returns false if it isn't ready. */
  awaken() {
    if (!this.canAwaken || this.awakened || this.time < this.awakenReadyAt) return false;
    this.awakenedUntil = this.time + AWAKEN_TIME;
    this.awakenReadyAt = this.time + AWAKEN_TIME + AWAKEN_COOLDOWN;
    this.wasAwakened = true;
    this.fruitCd = [0, 0, 0];
    for (const m of STRETCH_MOVES) this.moveCd[m] = 0;
    this.events.push({ k: "awakened", on: true });
    return true;
  }

  /** The Stretch Fruit's selected move and each move's cooldown. */
  stretchMove: StretchMove = "punch";
  moveCd: Record<StretchMove, number> = { punch: 0, sling: 0, grab: 0, bounce: 0, flurry: 0 };
  /** Bounce Body is on until this time. */
  bounceUntil = 0;
  /** Slingshot Launch at sea: the ship surges until this time. */
  surgeUntil = 0;
  private surgeHit = new Set<number>();
  private seaFlurry: { t: number; tick: number; target: Ship | null } | null = null;
  private nextCarrierCheck = 60;
  private carrierSeen = new Set<number>();

  get bouncing() {
    return this.time < this.bounceUntil;
  }
  /** T: the next move of the fruit you ate. */
  cycleMove() {
    const fruit = this.save.fruit;
    if (!fruit) return;
    if (fruit === "gomu") {
      this.stretchMove = STRETCH_MOVES[(STRETCH_MOVES.indexOf(this.stretchMove) + 1) % STRETCH_MOVES.length];
      this.events.push({ k: "switchMove", move: STRETCH[this.stretchMove].name });
      return;
    }
    this.fruitMove = (this.fruitMove + 1) % FRUIT_MOVES[fruit].length;
    this.events.push({ k: "switchMove", move: FRUIT_MOVES[fruit][this.fruitMove].name });
  }

  /** The moves of the fruit you ate (not the Stretch Fruit's, which are in STRETCH). */
  get fruitMoves(): MoveDef[] {
    const f = this.save.fruit;
    return f && f !== "gomu" ? FRUIT_MOVES[f] : [];
  }

  /** How much sooner powers come back with Fruit Mastery (and three times as fast awakened). */
  private get powerCdScale() {
    return skillEffects(this.save.skills).fruitCooldown * (this.awakened ? 1 / 3 : 1);
  }

  /** Start the selected move (of any fruit but the Stretch Fruit) if it's ready; returns it, or null. */
  takeFruitMove(): FruitMove | null {
    const moves = this.fruitMoves;
    const i = this.fruitMove % Math.max(1, moves.length);
    const m = moves[i];
    if (!m || this.fruitCd[i] > 0) return null;
    this.fruitCd[i] = m.cooldown * this.powerCdScale;
    return m.id;
  }

  /** How ready one of your fruit's moves is, 0..1. */
  fruitMoveReady(i: number) {
    const m = this.fruitMoves[i];
    if (!m) return 1;
    return Math.max(0, Math.min(1, 1 - this.fruitCd[i] / (m.cooldown * this.powerCdScale)));
  }

  /** How much harder powers hit with Fruit Mastery. */
  get powerMul() {
    return skillEffects(this.save.skills).fruitDamage;
  }

  get ironSkin() {
    return this.time < this.ironUntil;
  }
  get tailwind() {
    return this.time < this.windUntil;
  }
  get foodPoisoned() {
    return this.time < this.poisonedUntil;
  }
  get starving() {
    return this.save.hunger <= 0;
  }

  /**
   * Eat something from your pack (the given one, or the freshest that fills
   * you most). Spoiled food fills you half as much and may poison you.
   */
  eat(index?: number) {
    const s = this.save;
    if (!s.food.length) return false;
    let i = index ?? -1;
    if (i < 0) {
      // Fresh food first (the most filling), spoiled only if that's all there is.
      const fresh = s.food.map((f, k) => ({ f, k })).filter((x) => x.f.spoils > s.playTime);
      const pool = fresh.length ? fresh : s.food.map((f, k) => ({ f, k }));
      pool.sort((a, b) => FOODS[b.f.food].fill - FOODS[a.f.food].fill);
      i = pool[0].k;
    }
    const item = s.food[i];
    if (!item) return false;
    s.food.splice(i, 1);
    const def = FOODS[item.food];
    const spoiled = item.spoils <= s.playTime;
    s.hunger = Math.min(100, s.hunger + (spoiled ? def.fill / 2 : def.fill));
    // The longer it's been off, the likelier it makes you sick.
    const poisoned = spoiled && Math.random() < Math.min(0.95, 0.55 + (s.playTime - item.spoils) / 600);
    if (poisoned) this.poisonedUntil = this.time + POISON_TIME;
    this.lastHungerWarn = "";
    this.events.push({ k: "ate", name: def.name, spoiled, poisoned });
    return true;
  }
  /** Start the selected Stretch move if it's ready; returns it, or null. */
  takeMove(): StretchMove | null {
    const m = this.stretchMove;
    if (this.moveCd[m] > 0) return null;
    this.moveCd[m] = STRETCH[m].cooldown * (this.awakened ? AWAKE_CD : 1);
    return m;
  }
  /** How ready a move is, 0..1. */
  moveReady(m: StretchMove) {
    return Math.max(0, Math.min(1, 1 - this.moveCd[m] / (STRETCH[m].cooldown * (this.awakened ? AWAKE_CD : 1))));
  }

  /** You know where the fortress is: from a Warden's key, the vault itself, or a huge bounty. */
  get fortressKnown() {
    return this.save.vaultKeys.length > 0 || this.save.trueName || this.save.bounty >= 300_000_000;
  }

  /** In the haven's safe waters (not while it's still angry about a robbery). */
  get inHaven() {
    if (this.time < this.havenUnsafeUntil) return false;
    return Math.hypot(this.player.x - HAVEN.x, this.player.z - HAVEN.z) < HAVEN_SAFE_RADIUS;
  }

  /** Stats for your ship with the bought upgrades; call after buying. */
  refreshPlayerStats() {
    const p = this.player;
    const s = playerStats(this.save);
    const ratio = p.hp / p.stats.hull;
    p.stats = s;
    // A new, bigger ship: swap the hull under you.
    p.cls = playerClass(this.save.shipTier);
    p.hp = Math.min(s.hull, Math.max(1, ratio * s.hull));
  }

  repairPlayer() {
    this.player.hp = this.player.stats.hull;
  }

  /** Cheat: the Marines forget you (no wanted stars, hunters called off). */
  clearWanted() {
    this.heat = 0;
    this.havenUnsafeUntil = 0;
    for (const s of this.ships) s.ai.hunter = false;
    if (this.lastStars !== 0) this.events.push({ k: "stars", stars: 0, prev: this.lastStars });
    this.lastStars = 0;
  }

  // ---------------------------------------------------------------- your deck and your fleet

  private ramReady = 0;
  private inStorm = false;

  /** Is this built on your deck? */
  built(id: StructureId) {
    return this.save.structures.includes(id);
  }

  /** Your escort ships that are afloat. */
  get escortShips() {
    return this.ships.filter((s) => s.escort && s.sinking < 0);
  }

  /** Keep as many escorts sailing with you as you own and can crew. */
  private syncEscorts() {
    const want = crewedEscorts(this.save.shipTier, this.save.crew, this.save.escorts);
    const have = this.escortShips;
    if (have.length > want) {
      // Not enough crew any more: the extra escorts drop back to port.
      for (const s of have.slice(want)) this.ships = this.ships.filter((x) => x !== s);
      return;
    }
    const p = this.player;
    for (let i = have.length; i < want; i++) {
      const slot = this.escortSlot(i);
      const s = this.makeShip(ESCORT_CLASS, { ...ESCORT_CLASS }, slot.x, slot.z, p.heading);
      s.escort = true;
      s.faction = "player";
      this.ships.push(s);
    }
  }

  /** Where escort number i sails: in a V behind you. */
  private escortSlot(i: number) {
    const p = this.player;
    const f = forward(p.heading);
    const side = i % 2 === 0 ? 1 : -1;
    const row = 1 + Math.floor(i / 2);
    const back = p.cls.length * 0.5 + 90 * row;
    const out = 110 * row;
    return { x: p.x - f.x * back - f.z * out * side, z: p.z - f.z * back + f.x * out * side };
  }

  /** An escort: hold formation, and fight anything that's fighting you. */
  private escortThink(s: Ship) {
    const p = this.player;
    const i = this.escortShips.indexOf(s);
    // The nearest enemy that's engaging you (or that you've attacked).
    let foe: Ship | null = null;
    let best = 900;
    for (const t of this.ships) {
      if (t === p || t.escort || t.sinking >= 0 || t.surrendered) continue;
      const hostile = t.ai.angered || t.ai.hunter || (t.faction === "pirate" && Math.hypot(t.x - p.x, t.z - p.z) < 950) || (t.faction === "marine" && this.heat > 0);
      if (!hostile) continue;
      const d = Math.hypot(t.x - s.x, t.z - s.z);
      if (d < best) {
        best = d;
        foe = t;
      }
    }
    let desired: number;
    if (foe && this.mode === "ship" && !this.inHaven) {
      const toF = Math.atan2(foe.z - s.z, foe.x - s.x);
      const f = forward(s.heading);
      const cross = f.x * (foe.z - s.z) - f.z * (foe.x - s.x);
      const side: Side = cross > 0 ? 1 : -1;
      desired = best > s.stats.range * 0.85 ? toF : toF - (side * Math.PI) / 2;
      s.throttle = best > s.stats.range * 0.85 ? 1 : 0.7;
      if (best < s.stats.range && s.reload[side] <= 0) {
        const aim = this.aimAt(s, side, foe, 0.8);
        this.fire(s, side, aim.range, aim.yaw);
        s.reload[side] = s.stats.reload;
      }
    } else {
      const slot = this.escortSlot(Math.max(0, i));
      const d = Math.hypot(slot.x - s.x, slot.z - s.z);
      desired = d > 30 ? Math.atan2(slot.z - s.z, slot.x - s.x) : p.heading;
      // Keep up with you, faster when falling behind.
      s.throttle = this.mode === "foot" ? 0 : clamp((p.speed / s.stats.speed) * 0.9 + d / 400, 0, 1);
      // Far behind (you sailed off or were towed): catch up instantly when out of sight.
      if (d > 2500) {
        s.x = slot.x;
        s.z = slot.z;
        s.heading = p.heading;
      }
    }
    desired = this.avoid(s, desired);
    s.rudder = clamp(wrap(desired - s.heading) * 2.2, -1, 1);
  }

  /** A beaten ship close enough to board, if you're alongside and slow. */
  boardable(): Ship | null {
    const p = this.player;
    if (this.mode !== "ship" || p.sinking >= 0 || p.speed > 45) return null;
    for (const s of this.ships) {
      if (!s.surrendered || s.sinking >= 0) continue;
      if (Math.hypot(s.x - p.x, s.z - p.z) < (p.cls.beam + s.cls.beam) / 2 + p.cls.length * 0.3 + 90) return s;
    }
    return null;
  }

  /** Board a beaten ship: take her cargo, take on any sailors who want to join you, then scuttle her. */
  boardShip() {
    const s = this.boardable();
    if (!s) return false;
    const save = this.save;
    const gold = Math.round(rand(s.cls.gold[0], s.cls.gold[1]) * 1.5);
    const wood = randInt(2, 5);
    const iron = randInt(1, 4);
    const powder = randInt(1, 4);
    const ammo = randInt(3, 8);
    save.materials.wood += wood;
    save.materials.iron += iron;
    save.materials.powder += powder;
    save.ammo += ammo;
    // Some of her crew sign on with you, if your fleet has room.
    const room = Math.max(0, fleetRoom(save.shipTier, save.escorts) - save.crew);
    const sailors = Math.min(room, s.faction === "marine" ? randInt(0, 1) : randInt(1, 3));
    save.crew += sailors;
    this.events.push({ k: "boarded", name: s.cls.name, gold, sailors, wood, iron, powder, ammo });
    // She's yours to sink: the bounty and the gold come with it.
    s.hitByPlayer = true;
    s.surrendered = false;
    this.reward(s.cls.bounty, gold, SINK_HEAT[s.cls.id] ?? 0);
    s.hp = 0;
    s.sinking = 0;
    this.events.push({ k: "sunk", shipId: s.id, name: s.cls.name, faction: s.faction, bounty: s.cls.bounty, gold: 0, byPlayer: true, x: s.x, z: s.z });
    if (sailors) this.refreshPlayerStats();
    return true;
  }

  // ---------------------------------------------------------------- your island's watchtower

  private nextTowerShot = 0;

  /** The watchtower on your island fires on enemy ships that come near it. */
  private towerFire() {
    const h = this.save.home;
    if (!h.owned || !h.built.includes("watchtower") || this.time < this.nextTowerShot) return;
    let target: Ship | null = null;
    let best = 1000;
    for (const s of this.ships) {
      if (s === this.player || s.escort || s.sinking >= 0 || s.surrendered) continue;
      const hostile = s.faction === "pirate" || s.ai.angered || s.ai.hunter || (s.faction === "marine" && this.heat > 0);
      const d = Math.hypot(s.x - HOME_ISLAND.x, s.z - HOME_ISLAND.z) - HOME_ISLAND.radius;
      if (hostile && d < best) {
        best = d;
        target = s;
      }
    }
    if (!target) return;
    this.nextTowerShot = this.time + 3.5;
    const sx = HOME_ISLAND.x;
    const sz = HOME_ISLAND.z;
    const y = 40;
    const d = Math.hypot(target.x - sx, target.z - sz);
    const flight = d / 420;
    this.balls.push({
      x: sx, y, z: sz,
      vx: ((target.x - sx) / d) * 420, vy: 0.5 * GRAVITY * flight - y / flight, vz: ((target.z - sz) / d) * 420,
      owner: -2, byPlayer: true, damage: 45,
    });
    this.events.push({ k: "fire", shipId: -2, side: 1, byPlayer: true, x: sx, z: sz, count: 1 });
  }

  // ---------------------------------------------------------------- Cinder Mawgrave

  /** The Cinderwake, if she's afloat. */
  get boss() {
    return this.ships.find((s) => s.boss && s.sinking < 0) ?? null;
  }

  /** He sails out of the volcano's smoke when you come near, until you've beaten him. */
  private updateBoss() {
    const p = this.player;
    const b = this.boss;
    if (!b) {
      if (this.save.bossDefeated || this.mode !== "ship" || p.sinking >= 0) return;
      if (Math.hypot(p.x - VOLCANO.x, p.z - VOLCANO.z) > VOLCANO.radius + 2600) return;
      this.summonBoss();
      return;
    }
    b.ai.angered = true;
    const frac = b.hp / b.stats.hull;
    // At two-thirds he calls in his brigs; at a third he goes berserk.
    if ((b.phase ?? 0) < 1 && frac < 0.66) {
      b.phase = 1;
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const e = this.spawnNpc("pirate_brig", b.x + Math.cos(a) * 500, b.z + Math.sin(a) * 500);
        e.ai.angered = true;
      }
      this.events.push({ k: "bossPhase", phase: 1 });
    }
    if ((b.phase ?? 0) < 2 && frac < 0.33) {
      b.phase = 2;
      b.stats = { ...b.stats, reload: b.stats.reload * 0.55, speed: b.stats.speed * 1.3 };
      this.events.push({ k: "bossPhase", phase: 2 });
    }
  }

  /**
   * Skarn's lookout boat, just outside the cove's safe waters on your side:
   * a small, weak pirate boat for your first broadsides.
   */
  spawnLookout() {
    const p = this.player;
    const a = Math.atan2(p.z - HAVEN.z, p.x - HAVEN.x) + 0.5;
    const r = HAVEN_SAFE_RADIUS + 450;
    const s = this.spawnNpc("pirate_brig", HAVEN.x + Math.cos(a) * r, HAVEN.z + Math.sin(a) * r);
    s.lookout = true;
    s.stats = { ...s.stats, hull: 80, cannonsPerSide: 1, damage: 4, speed: s.stats.speed * 0.6 };
    s.hp = 80;
    s.ai.angered = true;
    return s;
  }

  /** Bring out the Cinderwake from the far side of the volcano. */
  summonBoss() {
    if (this.boss) return this.boss;
    const p = this.player;
    const a = Math.atan2(VOLCANO.z - p.z, VOLCANO.x - p.x);
    const r = VOLCANO.radius + 700;
    const b = this.spawnNpc("boss", VOLCANO.x + Math.cos(a) * r * 0.3 + Math.cos(a + 1.2) * r, VOLCANO.z + Math.sin(a) * r * 0.3 + Math.sin(a + 1.2) * r);
    b.boss = true;
    b.phase = 0;
    b.ai.angered = true;
    b.heading = Math.atan2(p.z - b.z, p.x - b.x);
    this.events.push({ k: "bossAppears" });
    return b;
  }

  /** Hurt a ship with something other than a cannonball (lightning, a serpent, rocks). */
  strikeShip(s: Ship, amount: number, quiet = false) {
    if (quiet && s === this.player && this.god) return;
    this.damage(s, amount, false, s.x, 10, s.z);
  }

  /** A flaming bomb from the volcano, arcing from (x, y, z) to land at (tx, tz). */
  lobFire(x: number, y: number, z: number, tx: number, tz: number) {
    const d = Math.max(60, Math.hypot(tx - x, tz - z));
    const speed = 300;
    const flight = d / speed;
    this.balls.push({
      x, y, z,
      vx: ((tx - x) / d) * speed, vy: 0.5 * GRAVITY * flight - y / flight, vz: ((tz - z) / d) * speed,
      owner: -1, byPlayer: false, damage: 45, fire: true,
    });
  }

  /** Cheat: put your ship just off an island's shore, stopped and facing out to sea. */
  sailTo(index: number) {
    const isl = ISLANDS[index];
    if (!isl) return;
    if (this.mode === "foot") {
      this.shore.reset();
    this.deck.clear();
      this.mode = "ship";
    }
    const p = this.player;
    // Close enough to go ashore straight away (landing needs radius + beam + 80).
    p.x = isl.x + isl.radius + p.cls.beam + 55;
    p.z = isl.z;
    p.heading = 0;
    p.speed = 0;
  }

  /** Back to Blackwater Cove after sinking: a quarter of your gold is lost, the Marines lose your trail. */
  respawnPlayer() {
    this.save.gold = Math.floor(this.save.gold * 0.75);
    // A third of your hired crew went down with her.
    const lost = Math.ceil(this.save.crew / (this.built("infirmary") ? 6 : 3));
    this.save.crew -= lost;
    if (lost) this.events.push({ k: "crewLost", lost });
    this.save.deaths++;
    this.ships = this.ships.filter((s) => s !== this.player && !s.ai.hunter);
    this.heat = 0;
    this.lastStars = 0;
    this.mode = "ship";
    this.hiddenUntil = -1;
    this.shore.reset();
    this.deck.clear();
    this.spawnPlayer();
  }

  step(dt: number) {
    this.time += dt;
    const p = this.player;

    for (let i = 0; i < this.fruitCd.length; i++) this.fruitCd[i] = Math.max(0, this.fruitCd[i] - dt);
    // You get hungry as time goes by.
    this.save.playTime += dt;
    this.save.hunger = Math.max(0, this.save.hunger - (100 / HUNGER_TIME) * dt * (this.built("galley") ? 0.66 : 1));
    // The infirmary patches the hull as you sail.
    if (this.built("infirmary") && p.sinking < 0 && p.hp < p.stats.hull) p.hp = Math.min(p.stats.hull, p.hp + 2 * dt);
    if (!this.puppet) this.syncEscorts();
    if (!this.save.reachSeen && p.x > REACH_X) this.save.reachSeen = true;
    produce(this.save.home, this.save.playTime);
    // Every sailor has a name: new ones sign on, lost ones are gone (and the ship's bonuses follow).
    if (syncMates(this.save)) this.refreshPlayerStats();
    if (!this.puppet) this.towerFire();
    if (this.mode === "ship" && !this.puppet && p.sinking < 0 && inStormwall(p.x)) {
      const small = this.save.shipTier < 2;
      if (!this.inStorm) this.events.push({ k: "stormwall", small });
      this.inStorm = true;
      // A sloop gets torn apart; bigger ships ride it out.
      if (small) this.damage(p, 22 * dt, false, p.x, 8, p.z);
    } else this.inStorm = false;
    const warn = this.save.hunger <= 0 ? "starving" : this.save.hunger < 20 ? "hungry" : "";
    if (warn && warn !== this.lastHungerWarn) this.events.push({ k: "hunger", level: warn });
    this.lastHungerWarn = warn;
    for (const m of STRETCH_MOVES) this.moveCd[m] = Math.max(0, this.moveCd[m] - dt);
    if (this.wasAwakened && !this.awakened) {
      this.wasAwakened = false;
      this.events.push({ k: "awakened", on: false });
    }

    if (p.sinking < 0 && this.mode === "ship") {
      p.throttle = clamp(this.input.sails, 0, 3) / 3;
      p.rudder = clamp(this.input.rudder, -1, 1);
      if (this.input.fire !== null) this.tryFire(p, this.input.fire);
      if (this.input.ability) this.seaPower();
    } else if (this.mode === "foot") {
      // Anchored while you're ashore.
      p.throttle = 0;
      p.rudder = 0;
    }

    this.updateStretchAtSea(dt);
    if (!this.puppet) this.hazards.step(dt);

    for (const s of this.ships) {
      if (s.remote) continue;
      // The captain's ship: where the captain's game says.
      if (this.puppet && s === p) continue;
      if (s !== p && s.sinking < 0) {
        if (s.escort) this.escortThink(s);
        else this.think(s);
      }
      this.move(s, dt);
      for (const side of [1, -1]) s.reload[side] = Math.max(0, s.reload[side] - dt);
      if (s.burn > 0 && s.sinking < 0 && !(this.god && s === this.player)) {
        s.burn -= dt;
        s.hp -= 9 * dt;
        if (s.hp <= 0) this.damage(s, 0.01, true, s.x, 8, s.z);
      }
    }
    this.shore.step(dt);
    this.extras.step(dt);
    this.deck.step(dt);
    this.updateDive(dt);
    for (const id of Object.keys(this.buffs) as PotionId[]) {
      if ((this.buffs[id] ?? 0) <= this.time) {
        delete this.buffs[id];
        this.events.push({ k: "potion", potion: id, on: false });
      }
    }
    this.input.fire = null;
    this.input.attack = false;
    this.input.interact = false;
    this.input.ability = false;
    this.collide();
    this.updateBalls(dt);
    this.updateSinking(dt);
    if (!this.puppet) {
      this.updateHeat(dt);
      this.updateCrates();
    }
    if (this.inHaven && p.sinking < 0) p.hp = Math.min(p.stats.hull, p.hp + 15 * dt);
    if (!this.puppet) this.populate();
  }

  // ---------------------------------------------------------------- ships

  private spawnPlayer() {
    const stats = playerStats(this.save);
    // Start at the dock, pointing out to sea (at your own island, if you have a house there).
    const home = this.save.home.owned && this.save.home.built.includes("house") ? HOME_ISLAND : null;
    const a = home ? Math.atan2(-home.z, -home.x) : 0;
    const x = home ? home.x + Math.cos(a) * (home.radius + 90) : HAVEN.x + HAVEN.radius + 90;
    const z = home ? home.z + Math.sin(a) * (home.radius + 90) : HAVEN.z;
    this.player = this.makeShip(playerClass(this.save.shipTier), stats, x, z, a);
    this.ships.push(this.player);
  }

  private makeShip(cls: ShipClass, stats: ShipStats, x: number, z: number, heading: number): Ship {
    return {
      id: this.nextId++,
      cls,
      faction: cls.faction,
      stats,
      x,
      z,
      heading,
      speed: 0,
      throttle: 0,
      rudder: 0,
      hp: stats.hull,
      reload: { 1: 0, [-1]: 0 },
      sinking: -1,
      hitByPlayer: false,
      burn: 0,
      ai: { hunter: false, angered: false, waypoint: { x, z }, nextWaypoint: 0 },
    };
  }

  private spawnNpc(id: ShipClassId, x: number, z: number, hunter = false) {
    const cls = SHIP_CLASSES[id];
    const ship = this.makeShip(cls, { ...cls }, x, z, rand(-Math.PI, Math.PI));
    ship.ai.hunter = hunter;
    ship.speed = cls.speed * 0.5;
    this.ships.push(ship);
    return ship;
  }

  private move(s: Ship, dt: number) {
    if (s.sinking >= 0) {
      s.speed = Math.max(0, s.speed - 20 * dt);
    } else {
      // A starving crew (you) can't work the sails as well.
      const target = s.throttle * s.stats.speed * (s === this.player && this.starving ? 0.8 : 1);
      const accel = target > s.speed ? 16 : 26;
      s.speed += clamp(target - s.speed, -accel * dt, accel * dt);
      // Ships turn poorly when nearly stopped.
      const grip = clamp(0.25 + s.speed / s.stats.speed, 0.25, 1);
      s.heading = wrap(s.heading + s.stats.turn * s.rudder * grip * dt);
    }
    if (s === this.player && this.time < this.surgeUntil && s.sinking < 0) s.speed = s.stats.speed * (this.awakened ? 4.5 : 2.8);
    // Tailwind fills your sails.
    if (s === this.player && this.tailwind && s.sinking < 0) s.speed = Math.max(s.speed, s.stats.speed * 1.6);
    const f = forward(s.heading);
    s.x += f.x * s.speed * dt;
    s.z += f.z * s.speed * dt;
  }

  private collide() {
    const p = this.player;
    for (const s of this.ships) {
      for (const isl of ISLANDS) {
        const dx = s.x - isl.x;
        const dz = s.z - isl.z;
        const d = Math.hypot(dx, dz);
        const min = isl.radius + s.cls.beam * 0.6;
        if (d >= min || d < 1e-6) continue;
        s.x = isl.x + (dx / d) * min;
        s.z = isl.z + (dz / d) * min;
        if (s === p && s.speed > 25 && this.time - this.lastScrape > 1) {
          this.lastScrape = this.time;
          this.damage(p, 6, false, s.x, 4, s.z);
          this.events.push({ k: "scrape" });
        }
        s.speed *= 0.6;
      }
      if (edgeDistance(s.x, s.z) < 20) {
        const c = clampToWorld(s.x, s.z, 20);
        s.x = c.x;
        s.z = c.z;
        s.speed *= 0.6;
      }
    }
    // Ships bump instead of passing through each other.
    for (let i = 0; i < this.ships.length; i++) {
      for (let j = i + 1; j < this.ships.length; j++) {
        const a = this.ships[i];
        const b = this.ships[j];
        const ra = a.cls.length * 0.36;
        const rb = b.cls.length * 0.36;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d >= ra + rb || d < 1e-6) continue;
        const push = (ra + rb - d) / 2;
        a.x -= (dx / d) * push;
        a.z -= (dz / d) * push;
        b.x += (dx / d) * push;
        b.z += (dz / d) * push;
        // The iron ram: hit an enemy fast and it splinters.
        const p = this.player;
        if ((a === p || b === p) && this.built("ram") && p.speed > 35 && this.time > this.ramReady) {
          const other = a === p ? b : a;
          if (!other.escort && other.sinking < 0) {
            const dmg = p.speed * 2.2;
            this.ramReady = this.time + 1.2;
            this.damage(other, dmg, true, other.x, 6, other.z);
            this.events.push({ k: "rammed", name: other.cls.name, damage: Math.round(dmg) });
          }
        }
        a.speed *= 0.9;
        b.speed *= 0.9;
      }
    }
  }

  // ---------------------------------------------------------------- AI

  private think(s: Ship) {
    const p = this.player;
    const t = this.time;
    const dPlayer = Math.hypot(p.x - s.x, p.z - s.z);
    const playerAfloat = p.sinking < 0 && this.mode === "ship" && !this.hidden;
    const playerSafe = this.inHaven;

    // Colors struck: dead in the water, guns silent.
    if (s.surrendered) {
      s.throttle = 0;
      s.rudder = 0;
      return;
    }
    let mode: "patrol" | "engage" | "flee" = "patrol";
    if (s.faction === "merchant") {
      if (playerAfloat && (s.ai.angered || this.stars >= 2) && dPlayer < 1200) mode = "flee";
    } else if (s.faction === "pirate") {
      if (playerAfloat && !playerSafe && (dPlayer < (s.cls.id === "raider" ? 1600 : 950) || s.ai.angered)) mode = "engage";
    } else if (s.faction === "marine") {
      const hostile = s.ai.hunter ? this.stars > 0 : this.heat > 0 || s.ai.angered;
      if (playerAfloat && !playerSafe && hostile && (s.ai.hunter || dPlayer < MARINE_SIGHT * this.hazards.sightScale)) mode = "engage";
    }

    let desired = s.heading;
    s.throttle = 0.55;
    if (mode === "engage") {
      let tgt: Ship = p;
      let dT = dPlayer;
      for (const e of this.escortShips) {
        const d = Math.hypot(e.x - s.x, e.z - s.z);
        if (d < dT) {
          dT = d;
          tgt = e;
        }
      }
      const toP = Math.atan2(tgt.z - s.z, tgt.x - s.x);
      const range = s.stats.range;
      if (dT > range * 0.85) {
        desired = toP;
        s.throttle = 1;
      } else {
        // Turn side-on so the player sits on a broadside.
        const f = forward(s.heading);
        const cross = f.x * (tgt.z - s.z) - f.z * (tgt.x - s.x);
        const side: Side = cross > 0 ? 1 : -1;
        desired = toP - (side * Math.PI) / 2;
        if (dT < range * 0.4) desired -= side * 0.4; // too close: open the distance
        s.throttle = 0.75;
        this.aiFire(s, side, dT, tgt);
      }
    } else if (mode === "flee") {
      desired = Math.atan2(s.z - p.z, s.x - p.x);
      s.throttle = 1;
      // Merchants still fire back if you come alongside.
      const f = forward(s.heading);
      const cross = f.x * (p.z - s.z) - f.z * (p.x - s.x);
      this.aiFire(s, cross > 0 ? 1 : -1, dPlayer);
    } else {
      if (t > s.ai.nextWaypoint || Math.hypot(s.ai.waypoint.x - s.x, s.ai.waypoint.z - s.z) < 150) {
        const fd = Math.hypot(s.x - FORTRESS.x, s.z - FORTRESS.z);
        if (s.faction === "marine" && fd < FORTRESS.radius + 1400) {
          const a = Math.atan2(s.z - FORTRESS.z, s.x - FORTRESS.x) + 0.9;
          const r = FORTRESS.radius + 500 + Math.random() * 400;
          s.ai.waypoint = { x: FORTRESS.x + Math.cos(a) * r, z: FORTRESS.z + Math.sin(a) * r };
        } else s.ai.waypoint = this.randomSeaPoint(s.x, s.z, 900, 2200);
        s.ai.nextWaypoint = t + rand(25, 45);
      }
      desired = Math.atan2(s.ai.waypoint.z - s.z, s.ai.waypoint.x - s.x);
    }

    desired = this.avoid(s, desired);
    s.rudder = clamp(wrap(desired - s.heading) * 2.2, -1, 1);
  }

  /** Steer clear of islands, the storm wall, and (for Marines) the pirate haven. */
  private avoid(s: Ship, desired: number) {
    const f = forward(s.heading);
    const look = 90 + s.speed * 2.8;
    const ax = s.x + f.x * look;
    const az = s.z + f.z * look;
    const isl = islandAt(ax, az, s.cls.beam + 40);
    if (isl) {
      const cross = f.x * (isl.z - s.z) - f.z * (isl.x - s.x);
      return s.heading - Math.sign(cross || 1) * 1.2;
    }
    if (s.faction === "marine" && this.time >= this.havenUnsafeUntil && Math.hypot(ax - HAVEN.x, az - HAVEN.z) < HAVEN_SAFE_RADIUS + 150) {
      return Math.atan2(s.z - HAVEN.z, s.x - HAVEN.x);
    }
    // Other ships keep to their own sea: the Stormwall turns them back.
    if (s !== this.player && !s.escort && (inStormwall(ax) || (s.x < REACH_X) !== (ax < REACH_X))) return s.x < REACH_X ? Math.PI : 0;
    // Near the edge of the sea: head back toward the middle of your side of it.
    if (edgeDistance(ax, az) < 400) return Math.atan2(-s.z, (s.x < REACH_X ? 0 : (REACH_X + WORLD_MAX_X) / 2) - s.x);
    return desired;
  }

  private aiFire(s: Ship, side: Side, dPlayer: number, target?: Ship) {
    if (dPlayer > s.stats.range * 1.05 || s.reload[side] > 0) return;
    const p = target ?? this.player;
    const n = sideNormal(s.heading, side);
    const toP = { x: (p.x - s.x) / dPlayer, z: (p.z - s.z) / dPlayer };
    if (n.x * toP.x + n.z * toP.z < Math.cos(0.38)) return;
    const aim = this.aimAt(s, side, p, 0.6);
    this.fire(s, side, aim.range, aim.yaw);
  }

  private randomSeaPoint(cx: number, cz: number, minR: number, maxR: number) {
    for (let i = 0; i < 30; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = rand(minR, maxR);
      const c = clampToWorld(cx + Math.cos(a) * r, cz + Math.sin(a) * r, 500);
      const x = c.x;
      const z = c.z;
      if (inStormwall(x) || (x < REACH_X) !== (cx < REACH_X)) continue;
      if (!islandAt(x, z, 120) && Math.hypot(x - HAVEN.x, z - HAVEN.z) > HAVEN_SAFE_RADIUS + 200) return { x, z };
    }
    return { x: cx, z: cz };
  }

  // ---------------------------------------------------------------- Devil Fruit powers at sea

  private seaPower() {
    const fruit = this.save.fruit;
    if (fruit === "gomu" && !this.inHaven) return this.seaStretch();
    if (!fruit || fruit === "gomu" || this.inHaven) return;
    const move = this.takeFruitMove();
    if (!move) return;
    const p = this.player;
    const pow = this.powerMul;
    const aim = this.input.aimYaw;
    const target = this.shipInCone(aim, 950, 0.55);
    const tx = target ? target.x : p.x + Math.cos(aim) * 500;
    const tz = target ? target.z : p.z + Math.sin(aim) * 500;
    this.events.push({ k: "power", fruit, x: p.x, z: p.z, tx, tz, atSea: true, move });
    const near = (r: number) => this.ships.filter((s) => s !== p && s.sinking < 0 && Math.hypot(s.x - p.x, s.z - p.z) < r);
    const lob = (x: number, z: number, dmg: number, fire: boolean) => {
      const d = Math.max(150, Math.hypot(x - p.x, z - p.z));
      const flight = d / 520;
      const ball: Ball = {
        x: p.x, y: 14, z: p.z,
        vx: ((x - p.x) / d) * 520, vy: 0.5 * GRAVITY * flight - 14 / flight, vz: ((z - p.z) / d) * 520,
        owner: p.id, byPlayer: true, damage: dmg * pow, fire,
      };
      this.balls.push(ball);
      this.sendBalls(0, [ball]);
    };
    const push = (s: Ship, dist: number) => {
      const a = Math.atan2(s.z - p.z, s.x - p.x);
      s.x += Math.cos(a) * dist;
      s.z += Math.sin(a) * dist;
    };
    switch (move) {
      case "fireball":
        lob(tx, tz, 140, true);
        break;
      case "flameRing":
        this.events.push({ k: "explosion", x: p.x, z: p.z, radius: 450 });
        for (const s of near(450)) {
          this.damage(s, 70 * pow, true, s.x, 8, s.z);
          s.burn = 8;
        }
        break;
      case "fireRain":
        for (let i = 0; i < 5; i++) lob(tx + (Math.random() - 0.5) * 120, tz + (Math.random() - 0.5) * 120, 70, true);
        break;
      case "bolt":
        if (target) this.damage(target, 210 * pow, true, target.x, 10, target.z);
        break;
      case "chain": {
        const hit = near(900).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z)).slice(0, 3);
        for (const s of hit) {
          this.damage(s, 130 * pow, true, s.x, 10, s.z);
          this.events.push({ k: "power", fruit, x: p.x, z: p.z, tx: s.x, tz: s.z, atSea: true, move: "bolt" });
        }
        break;
      }
      case "thunderDash":
        this.surgeUntil = this.time + 1.2;
        this.surgeHit.clear();
        break;
      case "screen":
        this.smoke(8);
        break;
      case "smokeFist":
        if (target) this.damage(target, 120 * pow, true, target.x, 10, target.z);
        break;
      case "smokeBind":
        for (const s of near(600)) {
          s.reload[1] = Math.max(s.reload[1], 6);
          s.reload[-1] = Math.max(s.reload[-1], 6);
        }
        break;
      case "seaquake":
        this.seaBlast(p.x, p.z, 520, 150 * pow);
        break;
      case "quakePunch":
        if (target) this.seaBlast(target.x, target.z, 160, 240 * pow);
        else this.seaBlast(tx, tz, 160, 240 * pow);
        break;
      case "tsunami":
        this.events.push({ k: "explosion", x: p.x, z: p.z, radius: 700 });
        for (const s of near(700)) {
          this.damage(s, 90 * pow, true, s.x, 8, s.z);
          push(s, 260);
        }
        break;
      case "galeSlash":
        if (target) this.damage(target, 150 * pow, true, target.x, 10, target.z);
        break;
      case "tornado":
        for (const s of near(600)) {
          this.damage(s, 60 * pow, true, s.x, 8, s.z);
          push(s, 320);
        }
        break;
      case "tailwind":
        this.windUntil = this.time + 5;
        break;
      case "ironSkin":
        this.ironUntil = this.time + 8;
        break;
      case "ironFist":
        p.reload[1] = 0;
        p.reload[-1] = 0;
        this.tryFire(p, 1);
        this.tryFire(p, -1);
        break;
      case "ironRain":
        for (let i = 0; i < 4; i++) lob(tx + (Math.random() - 0.5) * 80, tz + (Math.random() - 0.5) * 80, 60, false);
        break;
      case "venomSpit":
        if (target) {
          this.damage(target, 60 * pow, true, target.x, 10, target.z);
          target.burn = Math.max(target.burn, 8);
        }
        break;
      case "poisonCloud":
        for (const s of near(500)) {
          this.damage(s, 30 * pow, true, s.x, 8, s.z);
          s.burn = Math.max(s.burn, 10);
        }
        break;
      case "toxicTide":
        this.events.push({ k: "explosion", x: p.x, z: p.z, radius: 650 });
        for (const s of near(650)) s.burn = Math.max(s.burn, 14);
        break;
      default:
        break;
    }
  }

  // ---------------------------------------------------------------- the Stretch Fruit at sea

  private stretchFx(m: StretchMove, tx: number, tz: number) {
    const p = this.player;
    this.events.push({ k: "power", fruit: "gomu", x: p.x, z: p.z, tx, tz, atSea: true, move: m, awake: this.awakened });
  }

  /** Damage every enemy ship within a radius (the awakened shockwaves). */
  private seaBlast(x: number, z: number, radius: number, dmg: number) {
    this.events.push({ k: "explosion", x, z, radius });
    for (const s of this.ships) {
      if (s === this.player || s.sinking >= 0) continue;
      if (Math.hypot(s.x - x, s.z - z) < radius) this.damage(s, dmg, true, s.x, 8, s.z);
    }
  }

  private seaStretch() {
    const p = this.player;
    const aw = this.awakened;
    const aim = this.input.aimYaw;
    const m = this.takeMove();
    if (!m) return;
    const target = this.shipInCone(aim, aw ? 1700 : 950, 0.55);
    const tx = target ? target.x : p.x + Math.cos(aim) * 500;
    const tz = target ? target.z : p.z + Math.sin(aim) * 500;
    switch (m) {
      case "punch":
        this.stretchFx(m, tx, tz);
        p.reload[1] = 0;
        p.reload[-1] = 0;
        this.tryFire(p, 1);
        this.tryFire(p, -1);
        if (aw && target) {
          this.damage(target, 450, true, target.x, 10, target.z);
          this.seaBlast(target.x, target.z, 280, 160);
        }
        break;
      case "sling":
        // Turn to where you're looking and fly.
        p.heading = aim;
        this.surgeUntil = this.time + (aw ? 2.6 : 1.5);
        this.surgeHit.clear();
        this.stretchFx(m, p.x + Math.cos(aim) * 260, p.z + Math.sin(aim) * 260);
        break;
      case "grab": {
        if (!target) {
          this.moveCd[m] = 1;
          this.stretchFx(m, tx, tz);
          return;
        }
        this.stretchFx(m, target.x, target.z);
        const d = Math.max(1, Math.hypot(target.x - p.x, target.z - p.z));
        const throwDist = aw ? 650 : 240;
        target.x += ((target.x - p.x) / d) * throwDist;
        target.z += ((target.z - p.z) / d) * throwDist;
        target.heading = wrap(target.heading + Math.PI);
        target.speed = 0;
        this.damage(target, aw ? 900 : 180, true, target.x, 10, target.z);
        this.seaBlast(target.x, target.z, aw ? 380 : 160, aw ? 300 : 70);
        break;
      }
      case "bounce":
        this.bounceUntil = this.time + (aw ? 15 : 6);
        this.stretchFx(m, p.x, p.z);
        break;
      case "flurry":
        this.seaFlurry = { t: aw ? 3 : 1.4, tick: 0, target };
        break;
    }
  }

  private updateStretchAtSea(dt: number) {
    const p = this.player;
    const aw = this.awakened;
    // Slingshot ram: anything you plough into takes a beating.
    if (this.time < this.surgeUntil && this.mode === "ship" && p.sinking < 0) {
      for (const s of this.ships) {
        if (s === p || s.sinking >= 0 || this.surgeHit.has(s.id)) continue;
        if (Math.hypot(s.x - p.x, s.z - p.z) > (p.cls.length + s.cls.length) * 0.45) continue;
        this.surgeHit.add(s.id);
        this.damage(s, aw ? 800 : 160, true, s.x, 10, s.z);
        if (aw) this.seaBlast(s.x, s.z, 320, 220);
      }
    }
    const f = this.seaFlurry;
    if (!f) return;
    if (this.mode !== "ship" || p.sinking >= 0) {
      this.seaFlurry = null;
      return;
    }
    f.t -= dt;
    f.tick -= dt;
    if (f.tick <= 0) {
      f.tick = 0.1;
      const targets = aw
        ? this.ships.filter((s) => s !== p && s.sinking < 0 && Math.hypot(s.x - p.x, s.z - p.z) < 850)
        : f.target && f.target.sinking < 0 && Math.hypot(f.target.x - p.x, f.target.z - p.z) < 1200
          ? [f.target]
          : [];
      for (const s of targets) {
        this.stretchFx("flurry", s.x + (Math.random() - 0.5) * s.cls.length * 0.6, s.z + (Math.random() - 0.5) * s.cls.beam);
        this.damage(s, aw ? 85 : 26, true, s.x, 10, s.z);
      }
      if (!targets.length) {
        const a = this.input.aimYaw + (Math.random() - 0.5) * 0.5;
        this.stretchFx("flurry", p.x + Math.cos(a) * 400, p.z + Math.sin(a) * 400);
      }
    }
    if (f.t <= 0) this.seaFlurry = null;
  }

  private shipInCone(aim: number, range: number, cone: number) {
    const p = this.player;
    let best: Ship | null = null;
    let bestD = Infinity;
    for (const s of this.ships) {
      if (s === p || s.sinking >= 0) continue;
      const dx = s.x - p.x;
      const dz = s.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d > range || d < 1) continue;
      if ((dx * Math.cos(aim) + dz * Math.sin(aim)) / d < Math.cos(cone)) continue;
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    }
    return best;
  }

  // ---------------------------------------------------------------- cannons

  /**
   * Your broadside ranges in on the nearest ship on that side (aim assist), so
   * near and far targets can both be hit. With nothing there it fires at full range.
   */
  private tryFire(s: Ship, side: Side) {
    if (s.reload[side] > 0 || this.inHaven) return;
    const n = sideNormal(s.heading, side);
    let best: Ship | null = null;
    let bestD = Infinity;
    for (const t of this.ships) {
      if (t === s || t.sinking >= 0 || t.escort) continue;
      const dx = t.x - s.x;
      const dz = t.z - s.z;
      const d = Math.hypot(dx, dz);
      if (d > s.stats.range * 1.1 || d < 1) continue;
      if ((n.x * dx + n.z * dz) / d < Math.cos(0.6)) continue;
      if (d < bestD) {
        bestD = d;
        best = t;
      }
    }
    if (!best) {
      this.fire(s, side, s.stats.range, 0);
      return;
    }
    const aim = this.aimAt(s, side, best, 1);
    this.fire(s, side, aim.range, aim.yaw);
  }

  /** Range and gun swivel to hit `target`, leading its movement by `lead` (0..1). */
  private aimAt(s: Ship, side: Side, target: Ship, lead: number) {
    const tf = forward(target.heading);
    let px = target.x;
    let pz = target.z;
    // Two passes: the flight time depends on the distance, which depends on the lead.
    for (let i = 0; i < 2; i++) {
      const flight = Math.hypot(px - s.x, pz - s.z) / BALL_SPEED;
      px = target.x + tf.x * target.speed * flight * lead;
      pz = target.z + tf.z * target.speed * flight * lead;
    }
    const n = sideNormal(s.heading, side);
    const want = Math.atan2(pz - s.z, px - s.x);
    const yaw = clamp(wrap(want - Math.atan2(n.z, n.x)), -0.5, 0.5);
    return { range: Math.hypot(px - s.x, pz - s.z), yaw };
  }

  /** Fire a full broadside, aimed to land around `aimRange`, guns swiveled by `aimYaw`. */
  private fire(s: Ship, side: Side, aimRange: number, aimYaw: number) {
    const byPlayer = s === this.player || !!s.escort;
    const n = s.stats.cannonsPerSide;
    const f = forward(s.heading);
    const sn = sideNormal(s.heading, side);
    const range = clamp(aimRange, 120, s.stats.range);
    const fired: Ball[] = [];
    for (let i = 0; i < n; i++) {
      const along = n === 1 ? 0 : (i / (n - 1) - 0.5) * s.cls.length * 0.6;
      const ox = s.x + f.x * along + sn.x * s.cls.beam * 0.5;
      const oz = s.z + f.z * along + sn.z * s.cls.beam * 0.5;
      const oy = 7;
      // AI gunners are less accurate than you.
      const spread = byPlayer ? 0.035 : 0.07;
      const yaw = aimYaw + rand(-spread, spread);
      const r = range * rand(byPlayer ? 0.95 : 0.85, byPlayer ? 1.05 : 1.12);
      const flight = r / BALL_SPEED;
      const vy = 0.5 * GRAVITY * flight - oy / flight;
      const c = Math.cos(yaw);
      const sYaw = Math.sin(yaw);
      const dirX = sn.x * c - sn.z * sYaw;
      const dirZ = sn.x * sYaw + sn.z * c;
      fired.push({
        x: ox,
        y: oy,
        z: oz,
        // Balls don't carry the ship's own speed, so they land where the guns point (arcade-style).
        vx: dirX * BALL_SPEED,
        vy,
        vz: dirZ * BALL_SPEED,
        owner: s.id,
        byPlayer,
        damage: s.stats.damage,
        // The Cinderwake fires burning shot.
        fire: !!s.boss,
      });
    }
    this.balls.push(...fired);
    if (s === this.player) this.sendBalls(side, fired);
    else if (this.shareWorld && !s.remote) {
      const r = (n: number) => Math.round(n * 10) / 10;
      this.outbox.push({ k: "fx", fx: { k: "npcballs", id: s.id, side, b: fired.map((b) => [r(b.x), r(b.y), r(b.z), r(b.vx), r(b.vy), r(b.vz), b.fire ? 1 : 0]) } });
    }
    s.reload[side] = s.stats.reload;
    this.events.push({ k: "fire", shipId: s.id, side, byPlayer, x: s.x + sn.x * s.cls.beam * 0.5, z: s.z + sn.z * s.cls.beam * 0.5, count: n });
  }

  private updateBalls(dt: number) {
    const keep: Ball[] = [];
    // Two substeps so fast balls can't skip over a narrow hull.
    const sub = dt / 2;
    outer: for (const b of this.balls) {
      for (let k = 0; k < 2; k++) {
        b.vy -= GRAVITY * sub;
        b.x += b.vx * sub;
        b.y += b.vy * sub;
        b.z += b.vz * sub;
        // Your shots can hit sirens and the sea serpent too.
        if (b.byPlayer && this.hazards.hitByBall(b)) continue outer;
        if (b.y < 16) {
          for (const s of this.ships) {
            if (s.id === b.owner || s.sinking >= 0) continue;
            // Enemy fire hurts you and your escorts; your fleet's fire hurts everyone else.
            const ours = s === this.player || !!s.escort;
            // A friend's shots are drawn hitting anything.
            if (!b.remote && b.byPlayer === ours) continue;
            const dx = b.x - s.x;
            const dz = b.z - s.z;
            const f = forward(s.heading);
            const along = dx * f.x + dz * f.z;
            const across = -dx * f.z + dz * f.x;
            // A little slack for the ball's own size.
            if (Math.abs(along) < s.cls.length / 2 + 4 && Math.abs(across) < s.cls.beam / 2 + 5 && b.y > -2) {
              if (b.remote) {
                // Their game sends the damage; here it's just the crash of timbers.
                this.events.push({ k: "hit", x: b.x, y: b.y, z: b.z, onPlayer: false, byPlayer: false, damage: 0 });
                if (b.fire) this.events.push({ k: "explosion", x: b.x, z: b.z, radius: 40 });
                continue outer;
              }
              this.damage(s, b.damage * rand(0.85, 1.15), b.byPlayer, b.x, b.y, b.z, !!b.fire);
              if (b.fire) {
                if (!s.remote) s.burn = 6;
                this.events.push({ k: "explosion", x: b.x, z: b.z, radius: 40 });
              }
              continue outer;
            }
          }
        }
        const ground = b.y < 40 ? groundHeight(b.x, b.z) : null;
        if (ground !== null && b.y <= ground) {
          this.events.push({ k: "impact", x: b.x, y: ground, z: b.z, fire: !!b.fire });
          // Volcanic bombs burst where they land, hurting anyone near.
          if (b.owner === -1) this.shore.blast(b.x, b.z, 55, 35);
          continue outer;
        }
        if (b.y <= 0) {
          this.events.push({ k: "splash", x: b.x, z: b.z });
          continue outer;
        }
      }
      keep.push(b);
    }
    this.balls = keep;
  }

  private damage(s: Ship, amount: number, byPlayer: boolean, x: number, y: number, z: number, fire = false) {
    // Crew mode: the captain's game decides all of that.
    if (s.mirror || (this.puppet && s === this.player)) return;
    if (s.remote) {
      // A friend's ship: tell their game, which takes the damage (never in Blackwater Cove, or between crewmates).
      if (!byPlayer || this.noPvp || this.inHaven || this.inSafeWaters(s.x, s.z)) return;
      this.events.push({ k: "hit", x, y, z, onPlayer: false, byPlayer: true, damage: amount });
      this.outbox.push({ k: "hit", to: s.remote, dmg: amount, foot: false, fire });
      return;
    }
    // Cheat: god mode, nothing hurts your ship.
    if (this.god && s === this.player) return;
    // Awakened (or in Bounce Body), cannonballs bounce off your ship.
    if ((this.awakened || this.bouncing) && s === this.player) {
      this.events.push({ k: "splash", x, z });
      return;
    }
    // Iron Skin turns your hull to iron too.
    if (s === this.player && this.ironSkin) amount *= 0.33;
    s.hp -= amount;
    // Badly beaten (and not by much at once), a crew strikes its colors rather than drown.
    if (s !== this.player && !s.escort && !s.surrendered && s.hp > 0 && s.hp < s.stats.hull * 0.25 && byPlayer && !s.cls.id.startsWith("marine_flag") && !s.boss) {
      s.surrendered = true;
      s.throttle = 0;
      s.ai.angered = false;
      this.events.push({ k: "surrender", name: s.cls.name, x: s.x, z: s.z });
    }
    this.events.push({ k: "hit", x, y, z, onPlayer: s === this.player, byPlayer, damage: amount });
    if (byPlayer && s !== this.player) {
      s.hitByPlayer = true;
      s.ai.angered = true;
      if (s.faction === "merchant") this.addHeat(0.08);
      if (s.faction === "marine") this.addHeat(0.15);
    }
    if (s.hp > 0) return;
    s.hp = 0;
    s.sinking = 0;
    if (s === this.player) {
      this.events.push({ k: "playerSunk" });
      return;
    }
    // Cinder Mawgrave is beaten: the end of the voyage.
    if (s.boss) {
      this.save.bossDefeated = true;
      this.events.push({ k: "bossDefeated" });
    }
    // One of your escorts went down, and her crew with her.
    if (s.escort) {
      const save = this.save;
      const aboard = Math.min(ESCORT_CREW, Math.max(0, save.crew - flagshipCrew(save.shipTier, save.crew)));
      save.crew -= aboard;
      save.escorts = Math.max(0, save.escorts - 1);
      this.events.push({ k: "escortLost", crew: aboard });
      return;
    }
    if (s.fruitCarrier && !this.save.fruitsFound.includes("gomu")) this.crates.push({ id: this.nextId++, x: s.x, z: s.z, gold: 250, fruit: "gomu" });
    const reward = s.hitByPlayer;
    const gold = reward ? Math.round(rand(s.cls.gold[0], s.cls.gold[1])) : 0;
    const bounty = reward ? s.cls.bounty : 0;
    if (reward) this.reward(bounty, gold, SINK_HEAT[s.cls.id] ?? 0);
    this.events.push({ k: "sunk", shipId: s.id, name: s.cls.name, faction: s.faction, bounty, gold, byPlayer: reward, x: s.x, z: s.z });
  }

  private reward(bounty: number, gold: number, heat: number) {
    this.save.sunk++;
    this.addBounty(bounty, gold, heat);
  }

  /** Raise your bounty (and wanted level) for a crime, and pay you. */
  addBounty(bounty: number, gold: number, heat: number) {
    const before = rankFor(this.save.bounty).index;
    this.save.bounty += bounty;
    this.save.gold += Math.round(gold * (this.built("vault") ? 1.15 : 1) * raceFx(this.save.race).gold * crewFx(this.save.mates).gold);
    this.addHeat(heat);
    const after = rankFor(this.save.bounty, this.save.side);
    if (after.index > before) this.events.push({ k: "rank", title: after.title });
    if (!this.save.crowned && this.save.bounty >= KING_BOUNTY) {
      this.save.crowned = true;
      this.events.push({ k: "king" });
    }
  }

  private updateSinking(dt: number) {
    for (const s of this.ships) if (s.sinking >= 0 && !s.remote) s.sinking += dt;
    this.ships = this.ships.filter((s) => s === this.player || s.remote || s.sinking < SINK_TIME);
  }

  // ---------------------------------------------------------------- wanted level

  addHeat(amount: number) {
    if (amount <= 0) return;
    // A Marine who commits a crime deserts and becomes a wanted pirate.
    if (this.save.side === "marine") {
      this.save.side = "pirate";
      this.events.push({ k: "deserted" });
    }
    this.heat = Math.min(5, this.heat + amount);
    if (!this.hidden) this.lastSeen = this.time;
  }

  private updateHeat(dt: number) {
    const p = this.player;
    if (this.inHaven) {
      this.heat = Math.max(0, this.heat - 0.6 * dt);
    } else if (this.heat > 0) {
      const seen =
        !this.hidden &&
        this.mode === "ship" &&
        this.ships.some((s) => s.faction === "marine" && s.sinking < 0 && Math.hypot(s.x - p.x, s.z - p.z) < MARINE_SIGHT * this.hazards.sightScale);
      if (seen) this.lastSeen = this.time;
      else if (this.time - this.lastSeen > HIDE_TIME) this.heat = Math.max(0, this.heat - 0.12 * dt);
    }
    const stars = this.stars;
    if (stars !== this.lastStars) {
      this.events.push({ k: "stars", stars, prev: this.lastStars });
      this.lastStars = stars;
      // Called off: hunters go back to patrolling.
      if (stars === 0) for (const s of this.ships) s.ai.hunter = false;
    }
  }

  // ---------------------------------------------------------------- population

  /** Keep the sea busy around you, and send Marine hunters when you're wanted. */
  private populate() {
    const p = this.player;
    const t = this.time;

    for (const s of this.ships) {
      if (s === p || s.remote || s.sinking >= 0 || s.ai.hunter) continue;
      // The Cinderwake comes out on the far side of the volcano, which can be farther than the usual range: she stays while you're near it.
      if (s.boss && Math.hypot(p.x - VOLCANO.x, p.z - VOLCANO.z) < VOLCANO.radius + 4000) continue;
      if (Math.hypot(s.x - p.x, s.z - p.z) > DESPAWN_RANGE) s.sinking = SINK_TIME; // quietly removed
    }

    if (p.sinking >= 0) return;

    // The fortress is ringed by Marine warships that fire on anyone who comes close.
    if (t >= this.nextFortGuard && Math.hypot(p.x - FORTRESS.x, p.z - FORTRESS.z) < 2800) {
      this.nextFortGuard = t + 5;
      const guards = this.ships.filter(
        (s) => s.faction === "marine" && s.sinking < 0 && Math.hypot(s.x - FORTRESS.x, s.z - FORTRESS.z) < FORTRESS.radius + 1400,
      );
      if (guards.length < FORT_GUARDS) {
        const a = Math.random() * Math.PI * 2;
        const r = FORTRESS.radius + 450 + Math.random() * 450;
        const x = FORTRESS.x + Math.cos(a) * r;
        const z = FORTRESS.z + Math.sin(a) * r;
        if (Math.hypot(x - p.x, z - p.z) > 600) {
          const flag = !guards.some((s) => s.cls.id === "marine_flagship");
          const g = this.spawnNpc(flag ? "marine_flagship" : "marine_warship", x, z);
          // They fire on pirates, not on a fellow Marine.
          g.ai.angered = this.save.side === "pirate";
          g.heading = a + Math.PI / 2;
        }
      }
    }

    this.updateBoss();

    // Somewhere out there, one pirate brig carries the Stretch Fruit.
    if (t >= this.nextCarrierCheck) {
      this.nextCarrierCheck = t + 20;
      const free = !this.save.fruitsFound.includes("gomu");
      if (free && !this.ships.some((s) => s.fruitCarrier && s.sinking < 0) && Math.random() < 0.3) {
        const pos = this.offscreenPoint(1900, 2600);
        if (pos) {
          const c = this.spawnNpc("pirate_brig", pos.x, pos.z);
          c.fruitCarrier = true;
          c.stats = { ...c.stats, hull: c.stats.hull * 1.8 };
          c.hp = c.stats.hull;
        }
      }
    }
    for (const s of this.ships) {
      if (!s.fruitCarrier || s.sinking >= 0 || this.carrierSeen.has(s.id)) continue;
      if (Math.hypot(s.x - p.x, s.z - p.z) < 1300) {
        this.carrierSeen.add(s.id);
        this.events.push({ k: "carrierSighted" });
      }
    }

    if (t >= this.nextHunterSpawn && this.stars > 0 && !this.inHaven) {
      const want = [...HUNTERS_BY_STARS[this.stars]];
      for (const s of this.ships) {
        if (!s.ai.hunter || s.sinking >= 0) continue;
        const i = want.indexOf(s.cls.id);
        if (i >= 0) want.splice(i, 1);
      }
      if (want.length > 0) {
        const pos = this.offscreenPoint(1500, 1900);
        if (pos) {
          const hunter = this.spawnNpc(want[0], pos.x, pos.z, true);
          hunter.heading = Math.atan2(p.z - pos.z, p.x - pos.x);
        }
        this.nextHunterSpawn = t + 9;
      }
    }

    if (t < this.nextAmbientSpawn) return;
    this.nextAmbientSpawn = t + 2;
    const near = (f: Faction) =>
      this.ships.filter((s) => s.faction === f && s.sinking < 0 && !s.ai.hunter && Math.hypot(s.x - p.x, s.z - p.z) < 2800).length;
    const rank = rankFor(this.save.bounty).index;
    const pos = this.offscreenPoint(1800, 2600);
    if (!pos) return;
    if (inReach(p.x)) {
      // Out in the Tempest Reach, Mawgrave's raiders hunt in packs (and the odd lost merchant).
      const raiders = this.ships.filter((s) => s.cls.id === "raider" && s.sinking < 0 && Math.hypot(s.x - p.x, s.z - p.z) < 3200).length;
      if (raiders < 3 + Math.min(2, Math.floor(rank / 2))) {
        for (let i = 0; i < 2; i++) {
          const r = this.spawnNpc("raider", pos.x + i * 220, pos.z + i * 140);
          r.heading = Math.atan2(p.z - r.z, p.x - r.x);
        }
      } else if (near("merchant") < 1) this.spawnNpc("treasure_galleon", pos.x, pos.z);
      return;
    }
    if (near("merchant") < 5) this.spawnNpc(Math.random() < 0.1 ? "treasure_galleon" : "merchant_cog", pos.x, pos.z);
    else if (near("pirate") < 1 + Math.min(2, Math.floor(rank / 2))) this.spawnNpc("pirate_brig", pos.x, pos.z);
    else if (near("marine") < 1 + Math.floor(rank / 2)) {
      const big = rank >= 3 && Math.random() < 0.35;
      this.spawnNpc(big ? "marine_frigate" : "marine_sloop", pos.x, pos.z);
    }
  }

  private offscreenPoint(minR: number, maxR: number) {
    const p = this.player;
    const pt = this.randomSeaPoint(p.x, p.z, minR, maxR);
    return Math.hypot(pt.x - p.x, pt.z - p.z) >= minR * 0.9 ? pt : null;
  }

  // ---------------------------------------------------------------- friends (multiplayer)

  /** No fighting between friends in Blackwater Cove's waters. */
  inSafeWaters(x: number, z: number) {
    return Math.hypot(x - HAVEN.x, z - HAVEN.z) < HAVEN_SAFE_RADIUS;
  }

  private sendBalls(side: Side | 0, balls: Ball[]) {
    const r = (n: number) => Math.round(n * 10) / 10;
    this.outbox.push({
      k: "fx",
      fx: { k: "balls", side, b: balls.map((b) => [r(b.x), r(b.y), r(b.z), r(b.vx), r(b.vy), r(b.vz), b.fire ? 1 : 0]) },
    });
  }

  remoteShip(peer: string) {
    return this.ships.find((s) => s.remote === peer);
  }

  /** Create or move a friend's ship to where the network says it is. */
  placeRemoteShip(peer: string, label: string, st: CrewShip, cloaked: boolean) {
    const cls = playerClass(Math.max(0, Math.min(SHIP_TIERS.length - 1, Math.floor(Number(st.tier) || 0))));
    let s = this.remoteShip(peer);
    if (s && s.cls !== cls) {
      // They bought a bigger ship.
      this.removeRemoteShip(peer);
      s = undefined;
    }
    if (!s) {
      s = this.makeShip(cls, { ...cls }, st.x, st.z, st.h);
      s.remote = peer;
      this.ships.push(s);
    }
    s.x = st.x;
    s.z = st.z;
    s.heading = st.h;
    s.speed = st.spd;
    s.throttle = st.thr;
    s.rudder = st.rud;
    s.hp = st.hp;
    s.stats = { ...s.stats, hull: Math.max(1, st.max), cannonsPerSide: st.guns };
    s.sinking = st.sink;
    s.label = label;
    s.cloaked = cloaked;
    return s;
  }

  removeRemoteShip(peer: string) {
    this.ships = this.ships.filter((s) => s.remote !== peer);
  }

  /** A friend fired: show their cannonballs flying (their game decides what they hit). */
  addRemoteBalls(peer: string, side: Side | 0, balls: number[][]) {
    // Crew mode: the captain's guns are your own ship's.
    const s = this.puppet && peer === this.crewHost ? this.player : this.remoteShip(peer);
    this.showBalls(s, side, balls);
  }

  /** Crew mode: an NPC ship in the captain's world fired. */
  addMirrorBalls(id: number, side: Side | 0, balls: number[][]) {
    this.showBalls(this.remoteShip(`npc:${id}`), side, balls);
  }

  private showBalls(s: Ship | undefined, side: Side | 0, balls: number[][]) {
    if (!s || !Array.isArray(balls)) return;
    for (const b of balls.slice(0, 30)) {
      if (!Array.isArray(b) || b.length < 7 || !b.every(Number.isFinite)) continue;
      this.balls.push({ x: b[0], y: b[1], z: b[2], vx: b[3], vy: b[4], vz: b[5], fire: b[6] === 1, owner: s.id, byPlayer: false, damage: 0, remote: true });
    }
    if (side === 1 || side === -1) {
      const sn = sideNormal(s.heading, side);
      this.events.push({ k: "fire", shipId: s.id, side, byPlayer: false, x: s.x + sn.x * s.cls.beam * 0.5, z: s.z + sn.z * s.cls.beam * 0.5, count: s.stats.cannonsPerSide });
    }
  }

  // ---------------------------------------------------------------- crew mode

  /** Crew mode (crew side): mirror the captain's world from here on. */
  becomePuppet(host: string) {
    this.puppet = true;
    this.crewHost = host;
    this.ships = this.ships.filter((s) => s === this.player || (s.remote && !s.mirror));
    this.crates = [];
    this.heat = 0;
  }

  /** Crew mode (crew side): the captain left, so you're sailing your own ship again. */
  stopPuppet() {
    this.puppet = false;
    this.crewHost = null;
    this.ships = this.ships.filter((s) => !s.mirror);
  }

  /** Crew mode (crew side): your ship is the captain's ship, exactly where it is in the captain's game. */
  applyHostShip(st: CrewShip) {
    const p = this.player;
    const cls = playerClass(Math.max(0, Math.min(SHIP_TIERS.length - 1, Math.floor(Number(st.tier) || 0))));
    if (p.cls !== cls) p.cls = cls;
    p.x = st.x;
    p.z = st.z;
    p.heading = st.h;
    p.speed = st.spd;
    p.throttle = st.thr;
    p.rudder = st.rud;
    p.hp = st.hp;
    p.stats = { ...p.stats, hull: Math.max(1, st.max), cannonsPerSide: st.guns };
    p.sinking = st.sink;
  }

  /** Crew mode (captain side): what the crew needs to see of your world. */
  worldSnap(): WorldSnap {
    const p = this.player;
    const r = (n: number) => Math.round(n * 10) / 10;
    const near = (x: number, z: number, d: number) => Math.hypot(x - p.x, z - p.z) < d;
    const hz = this.hazards;
    return {
      ships: this.ships
        .filter((s) => s !== p && !s.remote && near(s.x, s.z, 3600))
        .slice(0, 40)
        .map((s) => [s.id, s.cls.id, r(s.x), r(s.z), Math.round(s.heading * 1000) / 1000, r(s.speed), Math.ceil(s.hp), Math.round(s.stats.hull), s.sinking < 0 ? -1 : r(s.sinking), s.surrendered ? 1 : 0]),
      monsters: hz.monsters
        .filter((m) => near(m.x, m.z, 4000))
        .map((m) => [m.id, ["hunt", "surface", "dive", "dead"].indexOf(m.state), r(m.x), r(m.z), Math.round(m.heading * 1000) / 1000, Math.round(m.rise * 100) / 100, Math.ceil(m.hp)]),
      weather: hz.weather,
      amt: Math.round(hz.weatherAmount * 100) / 100,
      wind: Math.round(hz.windDir * 100) / 100,
      pools: hz.whirlpools.filter((w) => near(w.x, w.z, 4000)).map((w) => [r(w.x), r(w.z), r(w.radius)]),
      spouts: hz.spouts.filter((s) => near(s.x, s.z, 4000)).map((s) => [r(s.x), r(s.z)]),
      reload: [r(p.reload[-1]), r(p.reload[1])],
    };
  }

  /** Crew mode (crew side): show the captain's world. */
  applyWorld(w: WorldSnap) {
    const seen = new Set<string>();
    for (const row of w.ships ?? []) {
      const [id, clsId, x, z, h, spd, hp, max, sink, sur] = row as [number, ShipClassId, number, number, number, number, number, number, number, number];
      const cls = SHIP_CLASSES[clsId];
      if (!cls || ![x, z, h].every(Number.isFinite)) continue;
      const key = `npc:${id}`;
      seen.add(key);
      let s = this.remoteShip(key);
      if (!s) {
        s = this.makeShip(cls, { ...cls }, x, z, h);
        s.remote = key;
        s.mirror = true;
        s.boss = clsId === "boss";
        this.ships.push(s);
      }
      s.x = x;
      s.z = z;
      s.heading = h;
      s.speed = spd;
      s.hp = hp;
      s.stats = { ...s.stats, hull: Math.max(1, max) };
      s.sinking = sink;
      s.surrendered = sur === 1;
    }
    this.ships = this.ships.filter((s) => !s.mirror || seen.has(s.remote!));
    const hz = this.hazards;
    const kinds = ["clear", "rain", "fog", "storm", "hurricane", "hail", "squall"];
    if (kinds.includes(w.weather)) hz.weather = w.weather as typeof hz.weather;
    hz.weatherAmount = Number(w.amt) || 0;
    hz.windDir = Number(w.wind) || 0;
    const states = ["hunt", "surface", "dive", "dead"] as const;
    for (const [id, st, x, z, h, rise, hp] of w.monsters ?? []) {
      const m = hz.monsters[id];
      if (!m) continue;
      Object.assign(m, { state: states[st] ?? "hunt", x, z, heading: h, rise, hp });
    }
    hz.whirlpools = (w.pools ?? []).map(([x, z, radius], i) => ({ id: 5000 + i, x, z, radius, life: 99 }));
    hz.spouts = (w.spouts ?? []).map(([x, z], i) => ({ id: 6000 + i, x, z, vx: 0, vz: 0, life: 99 }));
    if (Array.isArray(w.reload)) {
      this.player.reload[-1] = Number(w.reload[0]) || 0;
      this.player.reload[1] = Number(w.reload[1]) || 0;
    }
  }

  /** A friend's shot landed on your ship. */
  takeShipHit(from: string, amount: number, fire: boolean) {
    const p = this.player;
    if (p.sinking >= 0 || this.inHaven) return;
    this.lastPvp = { by: from, at: this.time };
    const f = forward(p.heading);
    const along = rand(-15, 15);
    this.damage(p, amount, false, p.x + f.x * along, 8, p.z + f.z * along);
    if (fire && !this.god) {
      p.burn = 6;
      this.events.push({ k: "explosion", x: p.x, z: p.z, radius: 40 });
    }
  }

  // ---------------------------------------------------------------- treasure

  private spawnCrate() {
    for (let i = 0; i < 40; i++) {
      const x = rand(WORLD_MIN_X + 400, WORLD_MAX_X - 400);
      const z = rand(-WORLD_HALF + 400, WORLD_HALF - 400);
      if (inStormwall(x)) continue;
      if (islandAt(x, z, 80) || Math.hypot(x - HAVEN.x, z - HAVEN.z) < HAVEN_SAFE_RADIUS) continue;
      this.crates.push({ id: this.nextId++, x, z, gold: Math.round(rand(40, 110)) });
      return;
    }
  }

  private updateCrates() {
    const p = this.player;
    if (p.sinking >= 0) return;
    let taken = 0;
    this.crates = this.crates.filter((c) => {
      if (Math.hypot(c.x - p.x, c.z - p.z) > PICKUP_RADIUS + p.cls.beam / 2) return true;
      this.save.gold += c.gold;
      this.events.push({ k: "crate", gold: c.gold, x: c.x, z: c.z });
      if (c.fruit) {
        if (!this.save.fruitsFound.includes(c.fruit)) {
          this.save.fruitsFound.push(c.fruit);
          this.save.heldFruits.push(c.fruit);
          this.events.push({ k: "fruitFound", fruit: c.fruit });
        }
      } else taken++;
      return false;
    });
    for (let i = 0; i < taken; i++) this.spawnCrate();
  }
}
