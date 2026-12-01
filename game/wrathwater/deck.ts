/**
 * Walking around your own ship. Leave the wheel and you're a person on deck:
 * the main deck, the stairs up to the stern castle, and the castle roof with
 * the wheel, all in the ship's own coordinates so you move with her as she
 * sails and rolls. Each rail is a cannon station.
 *
 * And the gangplank: whenever the ship is stopped beside an island, a plank
 * reaches from the side facing land down onto the beach. Walk down it to go
 * ashore, and back up it to come aboard.
 */
import type { Sim } from "./sim";
import { ISLANDS, groundHeight } from "./world";

const WALK = 60;
const SPRINT = 95;

export interface DeckWalker {
  /** Ship coordinates: x toward the bow, z to starboard. */
  lx: number;
  lz: number;
  /** Height of your feet above the ship's waterline. */
  y: number;
  /** Which way you face, relative to the ship's bow. */
  heading: number;
  moving: boolean;
  /** On the gangplank: 0 at the ship, 1 on the beach (null when on deck). */
  plank: number | null;
  /** Up the main mast's rigging: how high above the deck (0 = on deck), and whether you're climbing. */
  climb?: number;
  climbing?: boolean;
}

export interface Plank {
  island: number;
  /** Where it leaves the ship (ship coordinates) and which side (1 starboard, -1 port). */
  lx: number;
  side: 1 | -1;
  /** Where it rests on the beach (world), and the ground's height there. */
  land: { x: number; z: number; y: number };
}

export class Deck {
  walker: DeckWalker | null = null;
  plank: Plank | null = null;

  constructor(private sim: Sim) {}

  /** Walking the deck (or the gangplank) rather than steering. */
  get walking() {
    return !!this.walker && this.sim.mode === "ship";
  }

  /** The ship's shape: deck height, the stern castle (where the wheel is), the stairs up to it. */
  layout() {
    const { length: L, beam: B } = this.sim.player.cls;
    const deck = 5 + B * 0.14;
    return {
      L,
      B,
      deck,
      roof: deck + 22,
      /** The front wall of the stern castle. */
      castle: -L * 0.28,
      /** Stairs up the castle's front on the starboard side. */
      stairs: { from: -L * 0.28, to: -L * 0.16, inner: B * 0.12 },
      wheel: { x: -L * 0.42 + 7.5, z: B * 0.05 },
      stand: { x: -L * 0.42, z: B * 0.05 },
      mast: this.mainMast(),
    };
  }

  /** The main mast (the one with the crow's nest): where it stands, and how high the nest is above the deck. */
  private mainMast() {
    const { length: L, masts } = this.sim.player.cls;
    const along = masts === 3 ? 0 : masts === 1 ? 0.05 : 0.2;
    const h = L * 0.88 * (masts === 2 ? 0.9 : 1);
    return { x: L * along, nest: h * 0.78 + 1 };
  }

  /** Up in the crow's nest: you can see much farther. */
  get inNest() {
    const w = this.walker;
    return !!w && !!w.climbing && (w.climb ?? 0) >= this.layout().mast.nest - 1;
  }

  /** Grab the rigging at the main mast and start climbing. */
  startClimb() {
    const w = this.walker;
    if (!w) return;
    const m = this.layout().mast;
    w.climbing = true;
    w.climb = Math.max(w.climb ?? 0, 0.5);
    w.lx = m.x - 4;
    w.lz = 0;
  }

  /** Climb by this much (up is positive): keys, or pulling yourself up hand over hand in VR. */
  climbBy(d: number) {
    const w = this.walker;
    if (!w?.climbing) return;
    const top = this.layout().mast.nest;
    w.climb = Math.max(0, Math.min(top, (w.climb ?? 0) + d));
    // Back down on the deck.
    if (w.climb <= 0) {
      w.climbing = false;
      w.climb = 0;
    }
  }

  /** Half the deck's width at this point along the ship (inside the bulwark). */
  halfWidth(lx: number) {
    const { L, B } = this.layout();
    const h = (L * 0.95) / 2;
    const w = (B * 0.86) / 2;
    const raw = lx <= 0.2 * h ? w * (0.78 + 0.22 * ((lx + h) / (1.2 * h))) : w * Math.max(0, 1 - ((lx - 0.2 * h) / (0.8 * h)) ** 2);
    return Math.max(2, raw - 3);
  }

  /** How high the deck is under this point: main deck, castle roof, or partway up the stairs. */
  heightAt(lx: number, lz: number) {
    const l = this.layout();
    if (lx < l.castle) return l.roof;
    if (lx < l.stairs.to && lz > l.stairs.inner) return l.deck + (l.roof - l.deck) * ((l.stairs.to - lx) / (l.stairs.to - l.stairs.from));
    return l.deck;
  }

  /** Ship coordinates → world (flat: the renderer adds the waves' roll). */
  toWorld(lx: number, lz: number) {
    const p = this.sim.player;
    const c = Math.cos(p.heading);
    const s = Math.sin(p.heading);
    return { x: p.x + c * lx - s * lz, z: p.z + s * lx + c * lz };
  }

  toLocal(x: number, z: number) {
    const p = this.sim.player;
    const c = Math.cos(p.heading);
    const s = Math.sin(p.heading);
    const dx = x - p.x;
    const dz = z - p.z;
    return { lx: c * dx + s * dz, lz: -s * dx + c * dz };
  }

  /** Leave the wheel: you're standing behind it on the castle roof (or, docking, at the top of the gangplank). */
  leaveHelm(atPlank = false) {
    const l = this.layout();
    this.walker = { lx: l.stand.x - 2, lz: l.stand.z, y: l.roof, heading: 0, moving: false, plank: null };
    if (atPlank && this.plank) {
      const { lx, side } = this.plank;
      this.walker = { lx, lz: side * this.halfWidth(lx) * 0.8, y: l.deck, heading: (side * Math.PI) / 2, moving: false, plank: null };
    }
    this.sim.events.push({ k: "deck", on: true });
  }

  takeHelm() {
    // Crew mode: only the captain steers.
    if (!this.walker || this.sim.puppet) return;
    this.walker = null;
    this.sim.events.push({ k: "deck", on: false });
  }

  /** Off the ship for good (sunk, respawned, or gone ashore). */
  clear() {
    this.walker = null;
  }

  /** Where the gangplank leaves the ship, in the world. */
  plankTop() {
    if (!this.plank) return null;
    const lz = this.plank.side * (this.halfWidth(this.plank.lx) + 3);
    return this.toWorld(this.plank.lx, lz);
  }

  /** The plank goes down whenever she's stopped beside an island (and comes up when she sails). */
  private updatePlank() {
    const p = this.sim.player;
    this.plank = null;
    if (p.sinking >= 0 || Math.abs(p.speed) > 8) return;
    const isl = ISLANDS.find((i) => Math.hypot(i.x - p.x, i.z - p.z) < i.radius + p.cls.beam + 80);
    if (!isl) return;
    const n = { x: -Math.sin(p.heading), z: Math.cos(p.heading) };
    const side: 1 | -1 = (isl.x - p.x) * n.x + (isl.z - p.z) * n.z >= 0 ? 1 : -1;
    // From the part of the ship nearest the island (on the main deck, clear of the castle and the bow).
    const { L } = this.layout();
    const along = (isl.x - p.x) * Math.cos(p.heading) + (isl.z - p.z) * Math.sin(p.heading);
    const lx = Math.max(-L * 0.2, Math.min(L * 0.25, along));
    const top = this.toWorld(lx, side * this.halfWidth(lx));
    // Down onto the beach, toward the middle of the island.
    const dx = top.x - isl.x;
    const dz = top.z - isl.z;
    const d = Math.hypot(dx, dz) || 1;
    for (const f of [0.97, 0.94, 0.9, 0.85, 0.8, 0.72]) {
      const x = isl.x + (dx / d) * isl.radius * f;
      const z = isl.z + (dz / d) * isl.radius * f;
      const g = groundHeight(x, z);
      if (g !== null) {
        this.plank = { island: isl.index, lx, side, land: { x, z, y: g } };
        return;
      }
    }
  }

  step(dt: number) {
    const sim = this.sim;
    this.updatePlank();
    const w = this.walker;
    if (!w || sim.mode !== "ship") return;
    if (sim.player.sinking >= 0) {
      this.walker = null;
      return;
    }
    const inp = sim.input;
    const p = sim.player;
    // Your walking, turned from the world into the ship's frame.
    const c = Math.cos(p.heading);
    const s = Math.sin(p.heading);
    const mlx = c * inp.moveX + s * inp.moveZ;
    const mlz = -s * inp.moveX + c * inp.moveZ;
    const len = Math.hypot(mlx, mlz);
    w.moving = len > 0.1;
    const speed = (inp.sprint ? SPRINT : WALK) * dt;

    if (w.plank !== null) {
      const pl = this.plank;
      // The ship's moved off: you're back on deck.
      if (!pl) {
        w.plank = null;
        return;
      }
      const top = this.plankTop()!;
      const ax = pl.land.x - top.x;
      const az = pl.land.z - top.z;
      const plen = Math.hypot(ax, az) || 1;
      // Only along the plank.
      const along = (inp.moveX * ax + inp.moveZ * az) / plen;
      w.plank += (along * speed) / plen;
      if (Math.abs(along) > 0.1) w.heading = Math.atan2(along > 0 ? az : -az, along > 0 ? ax : -ax) - p.heading;
      if (w.plank <= 0) {
        w.plank = null;
        w.lx = pl.lx;
        w.lz = pl.side * this.halfWidth(pl.lx) * 0.85;
        w.y = this.layout().deck;
      } else if (w.plank >= 1) {
        // Off the end and onto the beach.
        const heading = Math.atan2(az, ax);
        if (sim.shore.goAshore({ x: pl.land.x + (ax / plen) * 6, z: pl.land.z + (az / plen) * 6, heading })) this.walker = null;
        else w.plank = 0.99;
      }
      return;
    }

    if (w.climbing) {
      w.moving = false;
      if (Math.abs(inp.climb) > 0.1) this.climbBy(inp.climb * 34 * dt);
      return;
    }
    if (!w.moving) return;
    w.heading = Math.atan2(mlz, mlx);
    const step = (nx: number, nz: number) => {
      const lim = this.halfWidth(nx);
      const l = this.layout();
      if (nx < -l.L * 0.46 || nx > l.L * 0.44) return false;
      // Onto the gangplank, at the rail where it's tied on.
      const pl = this.plank;
      if (pl && Math.abs(w.y - l.deck) < 2 && Math.hypot(w.lx - pl.lx, w.lz - pl.side * this.halfWidth(pl.lx)) < 11) {
        const top = this.plankTop()!;
        const ax = pl.land.x - top.x;
        const az = pl.land.z - top.z;
        if ((inp.moveX * ax + inp.moveZ * az) / (Math.hypot(ax, az) || 1) > 0.5 * Math.max(0.01, Math.hypot(inp.moveX, inp.moveZ))) {
          w.plank = 0.001;
          return true;
        }
      }
      const cz = Math.max(-lim, Math.min(lim, nz));
      const y = this.heightAt(nx, cz);
      // The castle's front wall: only the stairs go up.
      if (Math.abs(y - w.y) > 4) return false;
      w.lx = nx;
      w.lz = cz;
      w.y = y;
      return true;
    };
    const ux = (mlx / Math.max(1, len)) * speed;
    const uz = (mlz / Math.max(1, len)) * speed;
    // Slide along walls: try the full move, then each half of it.
    if (!step(w.lx + ux, w.lz + uz) && !step(w.lx + ux, w.lz)) step(w.lx, w.lz + uz);
  }

  /** Where you are in the world (flat), for the map and the camera. */
  walkerWorld() {
    const w = this.walker;
    if (!w) return null;
    if (w.plank !== null && this.plank) {
      const top = this.plankTop()!;
      const pl = this.plank;
      return { x: top.x + (pl.land.x - top.x) * w.plank, z: top.z + (pl.land.z - top.z) * w.plank };
    }
    return this.toWorld(w.lx, w.lz);
  }

  /** What E does where you're standing on deck. */
  prompt(): { key: string; label: string; run: () => void } | null {
    const w = this.walker;
    if (!w || this.sim.mode !== "ship") return null;
    const l = this.layout();
    if (w.plank !== null) return { key: "plank", label: "Walk down the gangplank (or press E to hop ashore)", run: () => this.hopAshore() };
    if (w.climbing) {
      return this.inNest
        ? { key: "climb", label: "In the crow's nest: you can see much farther. S climbs down", run: () => this.climbBy(-1000) }
        : { key: "climb", label: "Climbing the rigging: W up, S down (E lets go)", run: () => this.climbBy(-1000) };
    }
    if (Math.abs(w.lx - l.mast.x) < 14 && Math.abs(w.lz) < 12 && w.y < l.deck + 2) return { key: "climb", label: "Climb the rigging to the crow's nest", run: () => this.startClimb() };
    if (Math.hypot(w.lx - l.wheel.x, w.lz - l.wheel.z) < 12 && w.y > l.roof - 1 && !this.sim.puppet) return { key: "helm", label: "Take the wheel", run: () => this.takeHelm() };
    const pl = this.plank;
    if (pl && Math.abs(w.lx - pl.lx) < 12 && Math.sign(w.lz) === pl.side && Math.abs(w.lz) > this.halfWidth(w.lx) * 0.5 && w.y < l.deck + 2) {
      return { key: "plank", label: `Go ashore on ${ISLANDS[pl.island].name} down the gangplank`, run: () => this.hopAshore() };
    }
    // At a rail on the main deck: that side's guns.
    if (w.y < l.deck + 2 && Math.abs(w.lz) > this.halfWidth(w.lx) * 0.55 && w.lx > l.castle) {
      const side = w.lz > 0 ? 1 : -1;
      const ready = this.sim.player.reload[side] <= 0;
      return {
        key: "guns",
        label: ready ? `Fire the ${side > 0 ? "starboard" : "port"} cannons` : "Cannons reloading...",
        // Crew mode: the order goes to the captain's ship.
        run: () => ready && (this.sim.orderFire ? this.sim.orderFire(side) : (this.sim.input.fire = side)),
      };
    }
    return null;
  }

  /** Straight down the gangplank and ashore. */
  hopAshore() {
    const pl = this.plank;
    if (!pl) return;
    const top = this.plankTop()!;
    if (this.sim.shore.goAshore({ x: pl.land.x, z: pl.land.z, heading: Math.atan2(pl.land.z - top.z, pl.land.x - top.x) })) this.walker = null;
  }

  /** Up the gangplank from the beach: you're on the plank, coming aboard. */
  boardFromPlank() {
    const pl = this.plank;
    if (!pl) return false;
    const top = this.plankTop()!;
    this.walker = { lx: pl.lx, lz: pl.side * this.halfWidth(pl.lx), y: this.layout().deck, heading: Math.atan2(top.z - pl.land.z, top.x - pl.land.x) - this.sim.player.heading, moving: true, plank: 0.97 };
    return true;
  }
}
