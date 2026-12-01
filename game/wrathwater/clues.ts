/**
 * The trail of clues to the lost Ithren tribe. Five clues, read in order:
 * carved stones on four islands, and a stone tablet you dive for in a wreck.
 * Each one is a riddle about where the next is, and once you've read it the
 * chart marks the spot. The last points to Veilhollow, hidden in the fog
 * east of the volcano, where the tribe still lives.
 */
import { WRECKS } from "./extras";
import { HAVEN, ISLANDS, LOST_ISLAND, LOST_TRIBE, groundHeight, type Island } from "./world";

export interface Clue {
  /** On an island (a carved standing stone), or in a wreck (a tablet you dive for). */
  island: number | null;
  wreck: number | null;
  x: number;
  z: number;
  /** Where the clue is, in plain words (for the chart and the journal). */
  place: string;
  /** What the clue says. */
  text: string;
}

const byName = (name: string) => ISLANDS.find((i) => i.name === name)!;

/** A clear spot on an island for a standing stone: partway up from the beach, toward `angle`. */
function stoneSpot(isl: Island, angle: number, f: number) {
  for (let k = 0; k < 24; k++) {
    const a = angle + k * 0.5;
    const x = isl.x + Math.cos(a) * isl.radius * f;
    const z = isl.z + Math.sin(a) * isl.radius * f;
    const near = (p: { x: number; z: number }, r: number) => Math.hypot(p.x - x, p.z - z) < r;
    if (groundHeight(x, z) === null) continue;
    if (isl.buildings.some((b) => near(b, Math.max(b.w, b.d) * 0.7 + 12))) continue;
    if (isl.palms.some((p) => near(p, 10)) || isl.rocks.some((p) => near(p, 14))) continue;
    return { x, z };
  }
  return { x: isl.x, z: isl.z };
}

const KRAKENS_TOOTH = byName("Kraken's Tooth");
const DRUMHOLLOW = byName("Drumhollow");
const CINDERMAW = ISLANDS.find((i) => i.kind === "volcano")!;
const DROWNED_CROWN = WRECKS.find((w) => w.name === "the Drowned Crown") ?? WRECKS[0];

const stone = (isl: Island, angle: number, f: number, place: string, text: string): Clue => ({ island: isl.index, wreck: null, ...stoneSpot(isl, angle, f), place, text });

export const CLUES: Clue[] = [
  stone(
    HAVEN,
    2.2,
    0.45,
    "the old carved stone on Blackwater Cove's hill",
    `"We were the ${LOST_TRIBE.slice(4)}, and we did not drown. Seek us where the Kraken's Tooth bites the sky." (Kraken's Tooth, the strange purple island.)`,
  ),
  stone(
    KRAKENS_TOOTH,
    0.4,
    0.55,
    `a standing stone on ${KRAKENS_TOOTH.name}`,
    `"Our second word sank with the Drowned Crown. Go down into the dark and read it." (Stop at the wreck of the Drowned Crown and dive.)`,
  ),
  {
    island: null,
    wreck: DROWNED_CROWN.id,
    x: DROWNED_CROWN.x,
    z: DROWNED_CROWN.z,
    place: `the wreck of ${DROWNED_CROWN.name} (dive)`,
    text: `"Beyond the wall of storms our drums still beat in the hollow, though other hands hold them now." (Drumhollow, a tribal island in the Tempest Reach: you'll need a ship that can cross the Stormwall. Its warriors guard the stone.)`,
  },
  stone(
    DRUMHOLLOW,
    1.3,
    0.2,
    `a stone by the totem on ${DRUMHOLLOW.name}`,
    `"Where the mountain bleeds fire, the last stone at its foot remembers the way." (Mount Cindermaw, the volcano.)`,
  ),
  stone(
    CINDERMAW,
    3.6,
    0.82,
    `a stone at the foot of ${CINDERMAW.name}`,
    `"East of the fire, in the fog that never lifts, the ${LOST_TRIBE.slice(4)} still keep the old fires burning. Come and be welcome." (${LOST_ISLAND.name}, now on your chart.)`,
  ),
];

/** The clue you're looking for next (or null once you've read them all). */
export function nextClue(read: number): Clue | null {
  return CLUES[read] ?? null;
}

/** How close you have to be to read a standing stone. */
export const CLUE_REACH = 16;
