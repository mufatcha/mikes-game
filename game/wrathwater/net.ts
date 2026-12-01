/** Wrathwater crews: the connection to friends sailing the same sea (see shared/wrathwater.ts). */
import { gameServerUrl } from "@/lib/settings";
import type {
  CrewClientMessage,
  CrewFx,
  CrewHero,
  CrewMate,
  CrewServerMessage,
  CrewShip,
  CrewState,
  RtcSignal,
  SeaMode,
  CrewOrder,
  WorldSnap,
} from "@/shared/wrathwater";

/** Crewmates are drawn this far in the past, so there are always two updates to blend between. */
const INTERP_MS = 160;
/** Farther than this between two updates is a jump (respawn, going ashore): no gliding across the sea. */
const SNAP = 260;

export interface MateView {
  id: string;
  name: string;
  /** Latest state, or null until one arrives. */
  state: CrewState | null;
}

/** Things from the crew for the engine to act on. */
export type CrewInbox =
  | { t: "fx"; from: string; fx: CrewFx }
  | { t: "hit"; from: string; dmg: number; foot: boolean; fire: boolean }
  | { t: "down"; from: string; by: string | null; foot: boolean; bounty: number }
  | { t: "chat"; from: string; text: string }
  | { t: "callout"; from: string; c: number; x: number; z: number }
  | { t: "rtc"; from: string; data: RtcSignal }
  | { t: "world"; w: WorldSnap }
  | { t: "order"; from: string; o: CrewOrder }
  | { t: "reward"; gold: number; bounty: number; what: string }
  | { t: "joined"; name: string }
  | { t: "left"; name: string }
  | { t: "error"; message: string };

interface Sample {
  at: number;
  s: CrewState;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerpAngle = (a: number, b: number, t: number) => {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
};

export async function createCrew(mode: SeaMode = "fleet"): Promise<string> {
  const res = await fetch(`${gameServerUrl()}/sea/rooms?mode=${mode}`, { method: "POST" });
  const body = (await res.json()) as { code?: string; error?: string };
  if (!res.ok || !body.code) throw new Error(body.error ?? "Could not start a crew.");
  return body.code;
}

/** Checks a crew code before sailing off to join it. */
export async function checkCrew(code: string): Promise<void> {
  const res = await fetch(`${gameServerUrl()}/sea/rooms/${encodeURIComponent(code)}`);
  const body = (await res.json()) as { full?: boolean; error?: string };
  if (!res.ok) throw new Error(body.error ?? "No crew with that code.");
  if (body.full) throw new Error("That crew is full (8 captains).");
}

export class CrewLink {
  id: string | null = null;
  status: "connecting" | "open" | "closed" = "connecting";
  mates: CrewMate[] = [];
  /** Fleet (everyone their own ship) or crew (everyone on the captain's ship), and who the captain is. */
  mode: SeaMode = "fleet";
  host: string | null = null;
  /** The captain's latest world (crew mode, on the crew's side). */
  world: WorldSnap | null = null;
  inbox: CrewInbox[] = [];
  /** Local clock time (performance.now) when the crew's sea began; keeps the time of day in step. */
  epoch: number | null = null;
  private samples = new Map<string, Sample[]>();
  /** Voice chat's handler for its setup messages. */
  onRtc: ((from: string, data: RtcSignal) => void) | null = null;
  private ws: WebSocket;
  private closed = false;

  constructor(
    readonly code: string,
    name: string,
  ) {
    const url = `${gameServerUrl().replace(/^http/, "ws")}/sea/ws?code=${encodeURIComponent(code)}`;
    this.ws = new WebSocket(url);
    this.ws.onopen = () => {
      this.status = "open";
      this.send({ t: "hello", name });
    };
    this.ws.onmessage = (e) => {
      try {
        this.onMessage(JSON.parse(e.data as string) as CrewServerMessage);
      } catch {
        // Ignore anything garbled.
      }
    };
    this.ws.onclose = () => {
      this.status = "closed";
      if (!this.closed) this.inbox.push({ t: "error", message: "Lost the connection to your crew. You're sailing alone now." });
      this.mates = [];
      this.samples.clear();
    };
    this.ws.onerror = () => {
      if (!this.closed && this.status === "connecting") this.inbox.push({ t: "error", message: "Couldn't reach the game server, so you're sailing alone." });
    };
  }

  close() {
    this.closed = true;
    this.ws.close();
  }

  send(msg: CrewClientMessage) {
    if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  /** Everyone else in the crew, with where they are right now (smoothed). */
  others(now: number): MateView[] {
    return this.mates.filter((m) => m.id !== this.id).map((m) => ({ id: m.id, name: m.name, state: this.sample(m.id, now) }));
  }

  latest(id: string): CrewState | null {
    const list = this.samples.get(id);
    return list?.length ? list[list.length - 1].s : null;
  }

  private sample(id: string, now: number): CrewState | null {
    const list = this.samples.get(id);
    if (!list?.length) return null;
    const t = now - INTERP_MS;
    let i = list.length - 1;
    while (i > 0 && list[i - 1].at > t) i--;
    const b = list[i];
    const a = list[i - 1];
    if (!a || t >= b.at) return b.s;
    const f = Math.max(0, Math.min(1, (t - a.at) / Math.max(1, b.at - a.at)));
    return {
      ...b.s,
      ship: blendShip(a.s.ship, b.s.ship, f),
      hero: a.s.hero && b.s.hero ? blendHero(a.s.hero, b.s.hero, f) : b.s.hero,
    };
  }

  private onMessage(msg: CrewServerMessage) {
    switch (msg.t) {
      case "welcome":
        this.id = msg.id;
        this.epoch = performance.now() - msg.age;
        this.mode = msg.mode === "crew" ? "crew" : "fleet";
        break;
      case "roster": {
        const before = new Map(this.mates.map((m) => [m.id, m.name]));
        const after = new Set(msg.mates.map((m) => m.id));
        // Don't announce the people already here when you arrive.
        if (before.size > 0) {
          for (const m of msg.mates) if (!before.has(m.id) && m.id !== this.id) this.inbox.push({ t: "joined", name: m.name });
        }
        for (const [id, name] of before) {
          if (!after.has(id)) {
            this.inbox.push({ t: "left", name });
            this.samples.delete(id);
          }
        }
        this.mates = msg.mates;
        this.host = msg.host ?? null;
        break;
      }
      case "world":
        if (msg.from === this.host) this.world = msg.w;
        break;
      case "order":
        this.inbox.push({ t: "order", from: msg.from, o: msg.o });
        break;
      case "reward":
        this.inbox.push({ t: "reward", gold: msg.gold, bounty: msg.bounty, what: msg.what });
        break;
      case "state": {
        let list = this.samples.get(msg.from);
        if (!list) this.samples.set(msg.from, (list = []));
        list.push({ at: performance.now(), s: msg.s });
        if (list.length > 12) list.shift();
        break;
      }
      case "fx":
      case "hit":
      case "down":
      case "chat":
      case "callout":
        this.inbox.push(msg);
        break;
      case "rtc":
        // Voice chat handles these straight away (they're time-sensitive).
        this.onRtc?.(msg.from, msg.data);
        break;
      case "error":
        this.inbox.push({ t: "error", message: msg.message });
        break;
    }
  }
}

function blendShip(a: CrewShip, b: CrewShip, f: number): CrewShip {
  if (Math.hypot(b.x - a.x, b.z - a.z) > SNAP) return b;
  return { ...b, x: lerp(a.x, b.x, f), z: lerp(a.z, b.z, f), h: lerpAngle(a.h, b.h, f), spd: lerp(a.spd, b.spd, f) };
}

function blendHero(a: CrewHero, b: CrewHero, f: number): CrewHero {
  if (Math.hypot(b.x - a.x, b.z - a.z) > SNAP) return b;
  return { ...b, x: lerp(a.x, b.x, f), y: lerp(a.y, b.y, f), z: lerp(a.z, b.z, f), h: lerpAngle(a.h, b.h, f) };
}
