/**
 * Wrathwater crews: friends sailing the same sea. The game server only relays
 * these messages between the players in a crew; every player's browser runs its
 * own sea (NPC ships, islands, loot) and shows the others in it.
 *
 * Combat is decided by the attacker: when your shot hits a friend's ship or pirate
 * in your game, you send them a "hit" and their game takes the damage.
 */

export const CREW_MAX = 8;

/**
 * How a sea is shared. "fleet": everyone sails their own ship. "crew": the
 * player who started it is the captain, and everyone who joins is crew on
 * the captain's ship (taking an AI crewmate's place); the captain's game runs
 * the world and sends it to the crew.
 */
export type SeaMode = "fleet" | "crew";

/**
 * The captain's world, sent to the crew ten times a second (crew mode):
 * ships nearby as [id, class, x, z, heading, speed, hp, maxHp, sinking,
 * surrendered (0/1)], sea monsters as [id, state (0 hunt, 1 up, 2 diving,
 * 3 dead), x, z, heading, rise, hp], the weather, and whirlpools [x, z,
 * radius] and waterspouts [x, z].
 */
export interface WorldSnap {
  ships: (number | string)[][];
  monsters: number[][];
  weather: string;
  amt: number;
  wind: number;
  pools: number[][];
  spouts: number[][];
  /** The captain's guns: seconds of reload left on the port and starboard sides. */
  reload: [number, number];
}

/** What the crew asks of the captain's ship. */
export type CrewOrder = { k: "fire"; side: 1 | -1 };
/** How often each player sends where they are. */
export const CREW_STATE_HZ = 12;

export interface CrewShip {
  x: number;
  z: number;
  /** Heading, radians. */
  h: number;
  spd: number;
  /** Sails 0..1. */
  thr: number;
  rud: number;
  hp: number;
  max: number;
  /** Cannons per side (for drawing). */
  guns: number;
  /** Seconds since it started sinking, or -1. */
  sink: number;
  /** Ship size (0 = sloop), so it's drawn the right size. */
  tier?: number;
}

export interface CrewHero {
  x: number;
  y: number;
  z: number;
  h: number;
  /** Weapon in hand (a WeaponId). */
  w: string;
  mv: boolean;
  swim: boolean;
  /** Seconds since falling, or -1. */
  dead: number;
  hp: number;
  max: number;
}

export interface CrewState {
  ship: CrewShip;
  /** Ashore on foot, or null while sailing. */
  hero: CrewHero | null;
  bounty: number;
  stars: number;
  /** Hidden in Smoke-Smoke smoke. */
  hidden: boolean;
}

/** Things everyone else should see happen. */
export type CrewFx =
  /** Cannonballs: [x, y, z, vx, vy, vz, fire (0/1)]. side 0 = no broadside flash (a fireball). */
  | { k: "balls"; side: 1 | -1 | 0; b: number[][] }
  /** Bullets on foot: [x, y, z, vx, vz, range, fire (0/1)]. */
  | { k: "shots"; w: string; aim: number; b: number[][] }
  | { k: "swing" }
  /** An NPC ship firing (crew mode: the captain's game tells the crew). */
  | { k: "npcballs"; id: number; side: 1 | -1 | 0; b: number[][] }
  | { k: "power"; fruit: string; x: number; z: number; tx: number; tz: number; sea: boolean; move?: string; awake?: boolean };

export interface CrewMate {
  id: string;
  name: string;
}

/** Quick shouts, one key press each (the callout wheel). */
export const CALLOUTS = [
  { text: "Fire!", icon: "💥" },
  { text: "Follow me!", icon: "➡️" },
  { text: "Help!", icon: "🆘" },
  { text: "Enemy ship!", icon: "⚔️" },
  { text: "Over here!", icon: "📍" },
  { text: "Fall back!", icon: "↩️" },
  { text: "Land ho!", icon: "🏝️" },
  { text: "Nice shot!", icon: "👍" },
] as const;

/** The longest chat message. */
export const CHAT_MAX = 160;

/** Voice chat: setting up a direct audio link between two players (the server only passes these along). */
export type RtcSignal =
  /** "My microphone's on: let's connect." */
  | { kind: "ready" }
  | { kind: "offer" | "answer"; sdp: string }
  | { kind: "ice"; candidate: string; mid: string | null; line: number | null }
  /** "My microphone's off." */
  | { kind: "bye" };

export type CrewClientMessage =
  | { t: "hello"; name: string }
  | { t: "state"; s: CrewState }
  | { t: "fx"; fx: CrewFx }
  /** Your attack landed on `to`. `foot` = their pirate ashore, otherwise their ship. */
  | { t: "hit"; to: string; dmg: number; foot: boolean; fire: boolean }
  /** Your ship sank (or you fell ashore), sunk by player `by` if a player did it. */
  | { t: "down"; by: string | null; foot: boolean; bounty: number }
  | { t: "chat"; text: string }
  /** A quick shout (an index into CALLOUTS), from where you are. */
  | { t: "callout"; c: number; x: number; z: number }
  /** Voice chat setup, for one other player. */
  | { t: "rtc"; to: string; data: RtcSignal }
  /** Crew mode: the captain's world (only the captain sends it). */
  | { t: "world"; w: WorldSnap }
  /** Crew mode: an order for the captain's ship. */
  | { t: "order"; o: CrewOrder }
  /** Crew mode: the captain shares a reward with the crew. */
  | { t: "reward"; gold: number; bounty: number; what: string };

export type CrewServerMessage =
  /** `age` is how long the crew's sea has existed, in ms (it keeps everyone's time of day in step). */
  | { t: "welcome"; id: string; code: string; age: number; mode: SeaMode }
  /** Everyone in the sea, and (crew mode) who the captain is. */
  | { t: "roster"; mates: CrewMate[]; host: string | null }
  | { t: "state"; from: string; s: CrewState }
  | { t: "fx"; from: string; fx: CrewFx }
  | { t: "hit"; from: string; dmg: number; foot: boolean; fire: boolean }
  | { t: "down"; from: string; by: string | null; foot: boolean; bounty: number }
  | { t: "chat"; from: string; text: string }
  | { t: "callout"; from: string; c: number; x: number; z: number }
  | { t: "rtc"; from: string; data: RtcSignal }
  | { t: "world"; from: string; w: WorldSnap }
  | { t: "order"; from: string; o: CrewOrder }
  | { t: "reward"; from: string; gold: number; bounty: number; what: string }
  | { t: "error"; message: string; fatal: boolean };
