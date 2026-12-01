/**
 * Wrathwater crews: friends sailing the same sea. The game server only relays
 * these messages between the players in a crew; every player's browser runs its
 * own sea (NPC ships, islands, loot) and shows the others in it.
 *
 * Combat is decided by the attacker: when your shot hits a friend's ship or pirate
 * in your game, you send them a "hit" and their game takes the damage.
 */

export const CREW_MAX = 8;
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
  | { t: "rtc"; to: string; data: RtcSignal };

export type CrewServerMessage =
  /** `age` is how long the crew's sea has existed, in ms (it keeps everyone's time of day in step). */
  | { t: "welcome"; id: string; code: string; age: number }
  | { t: "roster"; mates: CrewMate[] }
  | { t: "state"; from: string; s: CrewState }
  | { t: "fx"; from: string; fx: CrewFx }
  | { t: "hit"; from: string; dmg: number; foot: boolean; fire: boolean }
  | { t: "down"; from: string; by: string | null; foot: boolean; bounty: number }
  | { t: "chat"; from: string; text: string }
  | { t: "callout"; from: string; c: number; x: number; z: number }
  | { t: "rtc"; from: string; data: RtcSignal }
  | { t: "error"; message: string; fatal: boolean };
