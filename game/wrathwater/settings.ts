/**
 * Wrathwater settings: key bindings, graphics, mouse and sound. Kept in this
 * browser only. The engine listens for changes and applies them right away.
 */

export type WwAction =
  | "forward"
  | "back"
  | "left"
  | "right"
  | "sprint"
  | "interact"
  | "shore"
  | "fireLeft"
  | "fireRight"
  | "fireAimed"
  | "recenter"
  | "nextWeapon"
  | "power"
  | "nextMove"
  | "awaken"
  | "bomb"
  | "tonic"
  | "smoke"
  | "eat"
  | "inventory"
  | "map"
  | "view";

/** Which part of the game a key works in: two actions can share a key if they're never used in the same place. */
export type BindScope = "both" | "sea" | "foot";

export const WW_ACTIONS: { id: WwAction; label: string; group: string; scope: BindScope }[] = [
  { id: "forward", label: "Forward (at sea: more sail)", group: "Moving", scope: "both" },
  { id: "back", label: "Back (at sea: less sail)", group: "Moving", scope: "both" },
  { id: "left", label: "Left (at sea: steer to port)", group: "Moving", scope: "both" },
  { id: "right", label: "Right (at sea: steer to starboard)", group: "Moving", scope: "both" },
  { id: "sprint", label: "Sprint", group: "Moving", scope: "foot" },
  { id: "shore", label: "Go ashore / board your ship", group: "Moving", scope: "both" },
  { id: "fireLeft", label: "Fire port broadside (left)", group: "At sea", scope: "sea" },
  { id: "fireRight", label: "Fire starboard broadside (right)", group: "At sea", scope: "sea" },
  { id: "fireAimed", label: "Fire the side you're looking at", group: "At sea", scope: "sea" },
  { id: "recenter", label: "Center the camera", group: "At sea", scope: "sea" },
  { id: "interact", label: "Use / loot / rob (hold)", group: "On foot", scope: "foot" },
  { id: "nextWeapon", label: "Next weapon", group: "On foot", scope: "foot" },
  { id: "power", label: "Devil Fruit power", group: "Powers and items", scope: "both" },
  { id: "nextMove", label: "Switch fruit move", group: "Powers and items", scope: "both" },
  { id: "awaken", label: "Awaken", group: "Powers and items", scope: "both" },
  { id: "bomb", label: "Throw a powder bomb", group: "Powers and items", scope: "both" },
  { id: "tonic", label: "Drink a healing tonic", group: "Powers and items", scope: "both" },
  { id: "smoke", label: "Smoke bomb", group: "Powers and items", scope: "both" },
  { id: "eat", label: "Eat", group: "Powers and items", scope: "both" },
  { id: "inventory", label: "Inventory", group: "Menus and view", scope: "both" },
  { id: "map", label: "World map", group: "Menus and view", scope: "both" },
  { id: "view", label: "First / third person", group: "Menus and view", scope: "both" },
];

export const DEFAULT_KEYS: Record<WwAction, string> = {
  forward: "KeyW",
  back: "KeyS",
  left: "KeyA",
  right: "KeyD",
  sprint: "ShiftLeft",
  shore: "KeyF",
  fireLeft: "KeyQ",
  fireRight: "KeyE",
  fireAimed: "Space",
  recenter: "KeyC",
  interact: "KeyE",
  nextWeapon: "KeyQ",
  power: "KeyR",
  nextMove: "KeyT",
  awaken: "KeyV",
  bomb: "KeyG",
  tonic: "KeyH",
  smoke: "KeyX",
  eat: "KeyN",
  inventory: "KeyI",
  map: "KeyM",
  view: "KeyP",
};

/** Keys you can't bind: Escape always opens the menu, and the number keys pick weapons. */
export const RESERVED_KEYS = ["Escape", "Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9", "Digit0"];

export type Resolution = "native" | "1" | "0.75" | "0.5";
export const RESOLUTIONS: [Resolution, string][] = [
  ["native", "Native (sharpest)"],
  ["1", "Standard"],
  ["0.75", "75%"],
  ["0.5", "50% (fastest)"],
];

export interface WwSettings {
  keys: Record<WwAction, string>;
  resolution: Resolution;
  /** The glow around lanterns, fire and the sun. */
  bloom: boolean;
  /** Smooth edges. Takes effect the next time you set sail. */
  antialias: boolean;
  /** How far you can see before the haze, 0.6 .. 1.25 of normal. */
  viewDistance: number;
  /** Field of view in third person, degrees (first person adds a little). */
  fov: number;
  /** Mouse look speed, 0.2 .. 3 of normal. */
  sensitivity: number;
  invertY: boolean;
  /** Master volume 0 .. 1. */
  volume: number;
  showFps: boolean;
}

export const DEFAULT_SETTINGS: WwSettings = {
  keys: { ...DEFAULT_KEYS },
  resolution: "native",
  bloom: true,
  antialias: true,
  viewDistance: 1,
  fov: 60,
  sensitivity: 1,
  invertY: false,
  volume: 1,
  showFps: false,
};

export type GraphicsPreset = "low" | "medium" | "high";
export const PRESETS: Record<GraphicsPreset, Pick<WwSettings, "resolution" | "bloom" | "antialias" | "viewDistance">> = {
  low: { resolution: "0.75", bloom: false, antialias: false, viewDistance: 0.7 },
  medium: { resolution: "1", bloom: true, antialias: false, viewDistance: 1 },
  high: { resolution: "native", bloom: true, antialias: true, viewDistance: 1.2 },
};

const KEY = "ww.settings.v1";
const listeners = new Set<() => void>();
let cached: WwSettings | null = null;

const num = (v: unknown, lo: number, hi: number, fallback: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
};

function load(): WwSettings {
  let raw: Partial<WwSettings> = {};
  try {
    raw = JSON.parse(localStorage.getItem(KEY) ?? "{}") ?? {};
  } catch {
    // Storage blocked or garbled: defaults.
  }
  const keys = { ...DEFAULT_KEYS };
  for (const a of WW_ACTIONS) {
    const k = raw.keys?.[a.id];
    if (typeof k === "string" && k && !RESERVED_KEYS.includes(k)) keys[a.id] = k;
  }
  const d = DEFAULT_SETTINGS;
  return {
    keys,
    resolution: RESOLUTIONS.some(([r]) => r === raw.resolution) ? (raw.resolution as Resolution) : d.resolution,
    bloom: typeof raw.bloom === "boolean" ? raw.bloom : d.bloom,
    antialias: typeof raw.antialias === "boolean" ? raw.antialias : d.antialias,
    viewDistance: num(raw.viewDistance, 0.6, 1.25, d.viewDistance),
    fov: num(raw.fov, 45, 100, d.fov),
    sensitivity: num(raw.sensitivity, 0.2, 3, d.sensitivity),
    invertY: typeof raw.invertY === "boolean" ? raw.invertY : d.invertY,
    volume: num(raw.volume, 0, 1, d.volume),
    showFps: typeof raw.showFps === "boolean" ? raw.showFps : d.showFps,
  };
}

/** The current settings (always a complete, valid set). */
export function getWwSettings(): WwSettings {
  if (!cached) cached = typeof window === "undefined" ? DEFAULT_SETTINGS : load();
  return cached;
}

export function saveWwSettings(patch: Partial<WwSettings>) {
  cached = { ...getWwSettings(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(cached));
  } catch {
    // Storage blocked: the change lasts until the page closes.
  }
  for (const fn of listeners) fn();
}

export function setWwKey(action: WwAction, code: string) {
  if (RESERVED_KEYS.includes(code)) return;
  saveWwSettings({ keys: { ...getWwSettings().keys, [action]: code } });
}

export function resetWwKeys() {
  saveWwSettings({ keys: { ...DEFAULT_KEYS } });
}

export function resetWwSettings() {
  saveWwSettings({ ...DEFAULT_SETTINGS, keys: { ...DEFAULT_KEYS } });
}

export function subscribeWwSettings(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Other actions on the same key that are used in the same place (a real clash). */
export function keyClashes(keys: Record<WwAction, string>, action: WwAction): WwAction[] {
  const me = WW_ACTIONS.find((a) => a.id === action)!;
  return WW_ACTIONS.filter((a) => {
    if (a.id === action || keys[a.id] !== keys[action]) return false;
    return a.scope === "both" || me.scope === "both" || a.scope === me.scope;
  }).map((a) => a.id);
}

/** Renderer pixel ratio for a resolution setting. */
export function pixelRatioFor(r: Resolution) {
  const native = Math.min(typeof window === "undefined" ? 1 : window.devicePixelRatio || 1, 2);
  return r === "native" ? native : Math.min(native, Number(r));
}
