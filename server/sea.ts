/**
 * Wrathwater crews: a relay between friends sailing the same sea. Each player's
 * browser runs the game; the server passes positions, cannon fire and hits along.
 */
import type { ServerWebSocket } from "bun";
import { CALLOUTS, CHAT_MAX, CREW_MAX, type CrewClientMessage, type CrewServerMessage, type SeaMode } from "../shared/wrathwater";
import type { SocketData } from "./room";

interface Mate {
  id: string;
  ws: ServerWebSocket<SocketData>;
  name: string;
  ready: boolean;
  /** Rate limit: messages in the current one-second window. */
  window: number;
  count: number;
  /** When they last chatted, and last called out (no spamming). */
  lastChat: number;
  lastCallout: number;
}

/** More than this many messages a second from one player are dropped. */
const MAX_MSGS_PER_SEC = 90;
const MAX_HIT = 400;

function cleanName(raw: unknown) {
  const s = String(raw ?? "").replace(/[^\p{L}\p{N} _\-.']/gu, "").trim().slice(0, 20);
  return s || "Captain";
}

const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

export class SeaRoom {
  readonly mates = new Map<string, Mate>();
  readonly created = Date.now();
  emptySince = Date.now();

  /** Crew mode: the captain (the first to arrive; if they leave, the crew sail on alone). */
  host: string | null = null;

  constructor(
    readonly code: string,
    readonly mode: SeaMode = "fleet",
  ) {}

  get isFull() {
    return this.mates.size >= CREW_MAX;
  }

  join(ws: ServerWebSocket<SocketData>) {
    if (this.isFull) {
      ws.send(JSON.stringify({ t: "error", message: "That crew is full (8 captains).", fatal: true } satisfies CrewServerMessage));
      ws.close();
      return;
    }
    const id = ws.data.clientId;
    this.mates.set(id, { id, ws, name: "Captain", ready: false, window: 0, count: 0, lastChat: 0, lastCallout: 0 });
    this.sendTo(id, { t: "welcome", id, code: this.code, age: Date.now() - this.created, mode: this.mode });
  }

  leave(id: string) {
    if (!this.mates.delete(id)) return;
    if (this.host === id) this.host = null;
    if (this.mates.size === 0) this.emptySince = Date.now();
    this.broadcastRoster();
  }

  handle(id: string, raw: string | Buffer) {
    const mate = this.mates.get(id);
    if (!mate) return;
    const sec = Math.floor(Date.now() / 1000);
    if (mate.window !== sec) {
      mate.window = sec;
      mate.count = 0;
    }
    if (++mate.count > MAX_MSGS_PER_SEC) return;

    let msg: CrewClientMessage;
    try {
      msg = JSON.parse(typeof raw === "string" ? raw : raw.toString()) as CrewClientMessage;
    } catch {
      return;
    }
    if (!msg || typeof msg !== "object") return;

    switch (msg.t) {
      case "hello":
        mate.name = cleanName(msg.name);
        mate.ready = true;
        if (this.mode === "crew" && !this.host) this.host = id;
        this.broadcastRoster();
        break;
      case "state":
        if (!mate.ready || !msg.s || typeof msg.s !== "object" || !msg.s.ship || !finite(msg.s.ship.x) || !finite(msg.s.ship.z)) return;
        this.broadcast({ t: "state", from: id, s: msg.s }, id);
        break;
      case "fx":
        if (!mate.ready || !msg.fx || typeof msg.fx !== "object") return;
        this.broadcast({ t: "fx", from: id, fx: msg.fx }, id);
        break;
      case "hit": {
        if (!mate.ready || typeof msg.to !== "string" || msg.to === id || !finite(msg.dmg)) return;
        const dmg = Math.max(0, Math.min(MAX_HIT, msg.dmg));
        this.sendTo(msg.to, { t: "hit", from: id, dmg, foot: !!msg.foot, fire: !!msg.fire });
        break;
      }
      case "chat": {
        if (!mate.ready || typeof msg.text !== "string" || Date.now() - mate.lastChat < 400) return;
        // Plain text only: no control characters, and not too long.
        const text = msg.text.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, CHAT_MAX);
        if (!text) return;
        mate.lastChat = Date.now();
        this.broadcast({ t: "chat", from: id, text }, id);
        break;
      }
      case "callout":
        if (!mate.ready || !Number.isInteger(msg.c) || msg.c < 0 || msg.c >= CALLOUTS.length || !finite(msg.x) || !finite(msg.z) || Date.now() - mate.lastCallout < 400) return;
        mate.lastCallout = Date.now();
        this.broadcast({ t: "callout", from: id, c: msg.c, x: msg.x, z: msg.z }, id);
        break;
      case "rtc": {
        // Voice chat setup: straight to the one player it's for, and only small messages.
        if (!mate.ready || typeof msg.to !== "string" || msg.to === id || !this.mates.has(msg.to) || !msg.data || typeof msg.data !== "object") return;
        if (JSON.stringify(msg.data).length > 16_000) return;
        const kind = (msg.data as { kind?: unknown }).kind;
        if (kind !== "ready" && kind !== "offer" && kind !== "answer" && kind !== "ice" && kind !== "bye") return;
        this.sendTo(msg.to, { t: "rtc", from: id, data: msg.data });
        break;
      }
      case "world":
        // Only the captain's game runs the world.
        if (this.mode !== "crew" || this.host !== id || !msg.w || typeof msg.w !== "object") return;
        if (JSON.stringify(msg.w).length > 40_000) return;
        this.broadcast({ t: "world", from: id, w: msg.w }, id);
        break;
      case "order":
        if (this.mode !== "crew" || !this.host || this.host === id || !mate.ready || !msg.o || typeof msg.o !== "object") return;
        if (msg.o.k === "fire" && (msg.o.side === 1 || msg.o.side === -1)) this.sendTo(this.host, { t: "order", from: id, o: { k: "fire", side: msg.o.side } });
        break;
      case "reward":
        if (this.mode !== "crew" || this.host !== id || !finite(msg.gold) || !finite(msg.bounty)) return;
        this.broadcast(
          { t: "reward", from: id, gold: Math.max(0, Math.min(50_000, msg.gold)), bounty: Math.max(0, Math.min(2_000_000_000, msg.bounty)), what: String(msg.what ?? "").slice(0, 60) },
          id,
        );
        break;
      case "down":
        if (!mate.ready) return;
        this.broadcast(
          {
            t: "down",
            from: id,
            by: typeof msg.by === "string" && this.mates.has(msg.by) && msg.by !== id ? msg.by : null,
            foot: !!msg.foot,
            bounty: finite(msg.bounty) ? Math.max(0, msg.bounty) : 0,
          },
          id,
        );
        break;
    }
  }

  private broadcastRoster() {
    const mates = [...this.mates.values()].filter((m) => m.ready).map((m) => ({ id: m.id, name: m.name }));
    this.broadcast({ t: "roster", mates, host: this.host });
  }

  private sendTo(id: string, msg: CrewServerMessage) {
    this.mates.get(id)?.ws.send(JSON.stringify(msg));
  }

  private broadcast(msg: CrewServerMessage, except?: string) {
    const text = JSON.stringify(msg);
    for (const m of this.mates.values()) {
      if (m.id !== except && m.ready) m.ws.send(text);
    }
  }
}
