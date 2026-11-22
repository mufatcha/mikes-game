/**
 * Who sails with you: your race (chosen when the voyage starts), each of your
 * crewmates (a name, a race and a look you can change), and your crew's
 * emblem on your sails and flag.
 *
 * Races:
 *  - Human: shrewd. More gold and more XP. Each human crewmate: +1% gold.
 *  - Merfolk: born to the sea. Swim twice as fast, ship 8% faster. Each: +1% ship speed.
 *  - Stoneborn: skin like rock. +30 health, take 15% less damage. Each: +2% hull.
 *  - Skyborn: light and keen-eyed. Run 12% faster, map shows 30% farther. Each: guns reload 1% faster.
 *  - Beastkin: fierce. Blades and fists hit 20% harder. Each: broadsides +1% damage.
 */

export type RaceId = "human" | "merfolk" | "stoneborn" | "skyborn" | "beastkin";

export interface RaceDef {
  id: RaceId;
  name: string;
  /** What being one does for you. */
  you: string;
  /** What each crewmate of this race adds to your ship. */
  crew: string;
  skin: string;
  /** A look of their own: merfolk fins, skyborn feathers, beastkin ears, stoneborn's craggy brow. */
  feature: "none" | "fins" | "feathers" | "ears" | "stone";
}

export const RACES: Record<RaceId, RaceDef> = {
  human: { id: "human", name: "Human", you: "+10% gold and +10% XP", crew: "+1% gold each", skin: "#d9a17a", feature: "none" },
  merfolk: { id: "merfolk", name: "Merfolk", you: "Swim twice as fast; your ship sails 8% faster", crew: "+1% ship speed each", skin: "#7fb8b0", feature: "fins" },
  stoneborn: { id: "stoneborn", name: "Stoneborn", you: "+30 health and take 15% less damage", crew: "+2% hull each", skin: "#8d8a85", feature: "stone" },
  skyborn: { id: "skyborn", name: "Skyborn", you: "Run 12% faster; your map shows 30% farther", crew: "Guns reload 1% faster each", skin: "#f2d6b3", feature: "feathers" },
  beastkin: { id: "beastkin", name: "Beastkin", you: "Blades and fists hit 20% harder", crew: "+1% broadside damage each", skin: "#a06a42", feature: "ears" },
};
export const RACE_IDS = Object.keys(RACES) as RaceId[];

/** What your own race does, as multipliers. */
export function raceFx(race: RaceId) {
  return {
    gold: race === "human" ? 1.1 : 1,
    xp: race === "human" ? 1.1 : 1,
    swim: race === "merfolk" ? 2 : 1,
    shipSpeed: race === "merfolk" ? 1.08 : 1,
    health: race === "stoneborn" ? 30 : 0,
    armor: race === "stoneborn" ? 0.85 : 1,
    run: race === "skyborn" ? 1.12 : 1,
    sight: race === "skyborn" ? 1.3 : 1,
    melee: race === "beastkin" ? 1.2 : 1,
  };
}

export type HatStyle = "bandana" | "cap" | "tricorn" | "none";
export const HAT_STYLES: HatStyle[] = ["bandana", "tricorn", "cap", "none"];
export const COAT_COLORS = ["#7f1d1d", "#1e3a5f", "#14532d", "#3f3f46", "#78350f", "#581c87", "#0f766e", "#e7e5e4"];

export interface Mate {
  id: number;
  name: string;
  race: RaceId;
  coat: string;
  hat: HatStyle;
}

/** What your crewmates of each race add to your ship (capped so a huge crew can't break it). */
export function crewFx(mates: Mate[]) {
  const n = (r: RaceId) => Math.min(20, mates.filter((m) => m.race === r).length);
  return {
    gold: 1 + n("human") * 0.01,
    speed: 1 + n("merfolk") * 0.01,
    hull: 1 + n("stoneborn") * 0.02,
    reload: 1 - n("skyborn") * 0.01,
    damage: 1 + n("beastkin") * 0.01,
  };
}

const FIRST = [
  "Ned", "Bess", "Morwen", "Silas", "Tobin", "Hattie", "Gus", "Lark", "Cormac", "Wynn", "Juno", "Rafe", "Odessa", "Pike", "Nell", "Barnaby",
  "Isla", "Thorne", "Fenn", "Marlo", "Sable", "Quill", "Dorrie", "Hamish", "Ivy", "Corwin", "Tess", "Bram", "Wren", "Ozzie",
];
const LAST = ["Saltjaw", "Blackwater", "Rigger", "Halyard", "Gullwing", "Bilge", "Crowsfoot", "Tideborne", "Ashby", "Marrow", "Keel", "Driftwood", "Brine", "Squall", "Hook"];

/** A new sailor signing on: a random name, race and look. */
export function newMate(id: number): Mate {
  const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
  return { id, name: `${pick(FIRST)} ${pick(LAST)}`, race: pick(RACE_IDS), coat: pick(COAT_COLORS), hat: pick(HAT_STYLES) };
}

/**
 * Keep the named crew in step with how many sailors you have: new hands get
 * names, and when sailors are lost the last ones to join go first.
 */
export function syncMates(save: { crew: number; mates: Mate[] }) {
  if (save.mates.length === save.crew) return false;
  while (save.mates.length < save.crew) {
    const id = save.mates.reduce((m, x) => Math.max(m, x.id), 0) + 1;
    save.mates.push(newMate(id));
  }
  if (save.mates.length > save.crew) save.mates.length = Math.max(0, save.crew);
  return true;
}

export function cleanMates(raw: unknown): Mate[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((m): m is Mate => !!m && typeof m === "object" && typeof (m as Mate).name === "string")
    .map((m, i) => ({
      id: Number(m.id) || i + 1,
      name: String(m.name).slice(0, 24),
      race: RACE_IDS.includes(m.race) ? m.race : "human",
      coat: typeof m.coat === "string" && /^#[0-9a-f]{6}$/i.test(m.coat) ? m.coat : COAT_COLORS[0],
      hat: HAT_STYLES.includes(m.hat) ? m.hat : "bandana",
    }))
    .slice(0, 200);
}

// ---------------------------------------------------------------- your emblem

export type EmblemShape = "skull" | "swords" | "anchor" | "kraken" | "star" | "rose" | "sun";
export const EMBLEM_SHAPES: { id: EmblemShape; name: string }[] = [
  { id: "skull", name: "Skull & bones" },
  { id: "swords", name: "Crossed swords" },
  { id: "anchor", name: "Anchor" },
  { id: "kraken", name: "Kraken" },
  { id: "star", name: "Star" },
  { id: "rose", name: "Rose" },
  { id: "sun", name: "Burning sun" },
];
export const EMBLEM_COLORS = ["#ece6d8", "#facc15", "#dc2626", "#22c55e", "#38bdf8", "#a855f7", "#111111", "#f97316"];
export const SAIL_COLORS = ["#1a1716", "#7f1d1d", "#1e3a5f", "#14532d", "#3b0764", "#e7e5e4", "#78350f", "#334155"];

export interface Emblem {
  shape: EmblemShape;
  /** The emblem's color and the sails' color. */
  fg: string;
  bg: string;
}

export const DEFAULT_EMBLEM: Emblem = { shape: "skull", fg: "#ece6d8", bg: "#1a1716" };

export function cleanEmblem(raw: unknown): Emblem {
  const e = (raw ?? {}) as Partial<Emblem>;
  const hex = (c: unknown, d: string) => (typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c) ? c : d);
  return {
    shape: EMBLEM_SHAPES.some((s) => s.id === e.shape) ? (e.shape as EmblemShape) : DEFAULT_EMBLEM.shape,
    fg: hex(e.fg, DEFAULT_EMBLEM.fg),
    bg: hex(e.bg, DEFAULT_EMBLEM.bg),
  };
}

/** Draw an emblem shape centred at (cx, cy), about `s` across. */
export function drawEmblem(g: CanvasRenderingContext2D, cx: number, cy: number, s: number, shape: EmblemShape, color: string) {
  g.save();
  g.fillStyle = color;
  g.strokeStyle = color;
  g.lineCap = "round";
  g.lineJoin = "round";
  const r = s / 2;
  switch (shape) {
    case "skull": {
      // Skull.
      g.beginPath();
      g.arc(cx, cy - r * 0.15, r * 0.55, 0, Math.PI * 2);
      g.fill();
      g.fillRect(cx - r * 0.3, cy + r * 0.25, r * 0.6, r * 0.3);
      g.fillStyle = "rgba(0,0,0,0.85)";
      g.beginPath();
      g.arc(cx - r * 0.22, cy - r * 0.2, r * 0.13, 0, Math.PI * 2);
      g.arc(cx + r * 0.22, cy - r * 0.2, r * 0.13, 0, Math.PI * 2);
      g.fill();
      // Crossed bones.
      g.lineWidth = r * 0.14;
      g.beginPath();
      g.moveTo(cx - r * 0.85, cy + r * 0.45);
      g.lineTo(cx + r * 0.85, cy + r * 0.95);
      g.moveTo(cx + r * 0.85, cy + r * 0.45);
      g.lineTo(cx - r * 0.85, cy + r * 0.95);
      g.stroke();
      break;
    }
    case "swords":
      g.lineWidth = r * 0.12;
      for (const sgn of [-1, 1]) {
        g.beginPath();
        g.moveTo(cx - sgn * r * 0.8, cy - r * 0.8);
        g.lineTo(cx + sgn * r * 0.6, cy + r * 0.6);
        g.stroke();
        // Guard and grip.
        g.beginPath();
        g.moveTo(cx + sgn * r * 0.45, cy + r * 0.75);
        g.lineTo(cx + sgn * r * 0.75, cy + r * 0.45);
        g.stroke();
        g.beginPath();
        g.arc(cx + sgn * r * 0.8, cy + r * 0.8, r * 0.1, 0, Math.PI * 2);
        g.fill();
      }
      break;
    case "anchor":
      g.lineWidth = r * 0.14;
      g.beginPath();
      g.arc(cx, cy - r * 0.7, r * 0.16, 0, Math.PI * 2);
      g.stroke();
      g.beginPath();
      g.moveTo(cx, cy - r * 0.55);
      g.lineTo(cx, cy + r * 0.8);
      g.moveTo(cx - r * 0.45, cy - r * 0.3);
      g.lineTo(cx + r * 0.45, cy - r * 0.3);
      g.stroke();
      g.beginPath();
      g.arc(cx, cy + r * 0.2, r * 0.65, Math.PI * 0.15, Math.PI * 0.85);
      g.stroke();
      break;
    case "kraken":
      // A round head with eight curling arms.
      g.beginPath();
      g.ellipse(cx, cy - r * 0.35, r * 0.4, r * 0.48, 0, 0, Math.PI * 2);
      g.fill();
      g.lineWidth = r * 0.1;
      for (let i = 0; i < 8; i++) {
        const a = Math.PI * (0.1 + (i / 7) * 0.8);
        g.beginPath();
        g.moveTo(cx + Math.cos(a) * r * 0.25, cy);
        g.quadraticCurveTo(cx + Math.cos(a) * r * 0.9, cy + r * 0.3, cx + Math.cos(a) * r * 0.75, cy + r * 0.85);
        g.stroke();
      }
      break;
    case "star": {
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const rr = i % 2 ? r * 0.38 : r * 0.9;
        g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
      }
      g.closePath();
      g.fill();
      break;
    }
    case "rose":
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        g.beginPath();
        g.ellipse(cx + Math.cos(a) * r * 0.35, cy - r * 0.15 + Math.sin(a) * r * 0.35, r * 0.3, r * 0.2, a, 0, Math.PI * 2);
        g.fill();
      }
      g.lineWidth = r * 0.1;
      g.beginPath();
      g.moveTo(cx, cy + r * 0.2);
      g.lineTo(cx, cy + r * 0.95);
      g.stroke();
      break;
    case "sun":
      g.beginPath();
      g.arc(cx, cy, r * 0.42, 0, Math.PI * 2);
      g.fill();
      g.lineWidth = r * 0.1;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        g.beginPath();
        g.moveTo(cx + Math.cos(a) * r * 0.55, cy + Math.sin(a) * r * 0.55);
        g.lineTo(cx + Math.cos(a + 0.15) * r * 0.92, cy + Math.sin(a + 0.15) * r * 0.92);
        g.stroke();
      }
      break;
  }
  g.restore();
}
