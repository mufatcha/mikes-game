/**
 * Wrathwater's settings, kept in this browser: graphics (quality preset,
 * resolution, view distance, field of view, particles, bloom, shadows, a
 * frame counter), controls (every keyboard key, mouse sensitivity, invert
 * look) and sound (overall, effects, and the sea).
 */

export type Quality = "low" | "medium" | "high" | "ultra";

/** Things you can do with a key. Each has up to two keys. */
export type KeyAction =
  | "forward"
  | "back"
  | "left"
  | "right"
  | "sprint"
  | "interact"
  | "board"
  | "firePort"
  | "fireStarboard"
  | "fireLook"
  | "weaponNext"
  | "power"
  | "switchMove"
  | "awaken"
  | "bomb"
  | "tonic"
  | "smoke"
  | "eat"
  | "map"
  | "inventory"
  | "view"
  | "centerCamera"
  | "chat"
  | "callout"
  | "talk";

export const KEY_ACTIONS: { id: KeyAction; label: string; where: "both" | "foot" | "sea" }[] = [
  { id: "forward", label: "Walk forward / more sail", where: "both" },
  { id: "back", label: "Walk back / less sail", where: "both" },
  { id: "left", label: "Walk left / steer left", where: "both" },
  { id: "right", label: "Walk right / steer right", where: "both" },
  { id: "sprint", label: "Sprint", where: "foot" },
  { id: "interact", label: "Use, loot, rob (hold)", where: "foot" },
  { id: "board", label: "Board your ship / go ashore", where: "both" },
  { id: "firePort", label: "Fire left broadside", where: "sea" },
  { id: "fireStarboard", label: "Fire right broadside", where: "sea" },
  { id: "fireLook", label: "Fire the side you face", where: "sea" },
  { id: "weaponNext", label: "Next weapon", where: "foot" },
  { id: "power", label: "Devil Fruit power", where: "both" },
  { id: "switchMove", label: "Switch fruit move", where: "both" },
  { id: "awaken", label: "Awaken", where: "both" },
  { id: "bomb", label: "Throw a powder bomb", where: "foot" },
  { id: "tonic", label: "Drink a tonic", where: "foot" },
  { id: "smoke", label: "Smoke bomb", where: "both" },
  { id: "eat", label: "Eat", where: "both" },
  { id: "map", label: "World map", where: "both" },
  { id: "inventory", label: "Inventory", where: "both" },
  { id: "view", label: "First / third person", where: "both" },
  { id: "centerCamera", label: "Look straight ahead", where: "sea" },
  { id: "chat", label: "Chat with friends", where: "both" },
  { id: "callout", label: "Callout wheel (quick shouts)", where: "both" },
  { id: "talk", label: "Push to talk (voice chat)", where: "both" },
];

export const DEFAULT_KEYS: Record<KeyAction, string[]> = {
  forward: ["KeyW", "ArrowUp"],
  back: ["KeyS", "ArrowDown"],
  left: ["KeyA", "ArrowLeft"],
  right: ["KeyD", "ArrowRight"],
  sprint: ["ShiftLeft", "ShiftRight"],
  interact: ["KeyE"],
  board: ["KeyF"],
  firePort: ["KeyQ"],
  fireStarboard: ["KeyE"],
  fireLook: ["Space"],
  weaponNext: ["KeyQ"],
  power: ["KeyR"],
  switchMove: ["KeyT"],
  awaken: ["KeyV"],
  bomb: ["KeyG"],
  tonic: ["KeyH"],
  smoke: ["KeyX"],
  eat: ["KeyN"],
  map: ["KeyM"],
  inventory: ["KeyI", "Tab"],
  view: ["KeyP"],
  centerCamera: ["KeyC"],
  chat: ["Enter", "KeyY"],
  callout: ["KeyZ"],
  talk: ["KeyB"],
};

export interface WwSettings {
  quality: Quality;
  /** Fraction of full resolution the 3D view is drawn at. */
  renderScale: number;
  /** How far you can see (multiplies the haze and how far out islands load). */
  viewDistance: number;
  /** Field of view in first person, degrees (third person is a little narrower). */
  fov: number;
  /** How many particles effects make, 0.25..1. */
  particles: number;
  bloom: boolean;
  shadows: boolean;
  /** Realistic graphics: surface detail (wood grain, stone, weathering), ambient occlusion, finer water and a film grade. */
  realistic: boolean;
  /** VR comfort: snap or smooth turning, walking or teleporting, a dark vignette while moving, and the deck rolling with the waves. */
  vrTurn: "snap" | "smooth";
  vrMove: "smooth" | "teleport";
  vrVignette: boolean;
  vrRoll: boolean;
  showFps: boolean;
  sensitivity: number;
  invertY: boolean;
  volume: number;
  sfx: number;
  ambience: number;
  music: number;
  keys: Record<KeyAction, string[]>;
}

/** What each quality preset sets. */
export const PRESETS: Record<Quality, Pick<WwSettings, "renderScale" | "viewDistance" | "particles" | "bloom" | "shadows">> = {
  low: { renderScale: 0.6, viewDistance: 0.7, particles: 0.35, bloom: false, shadows: false },
  medium: { renderScale: 0.85, viewDistance: 0.9, particles: 0.65, bloom: true, shadows: false },
  high: { renderScale: 1, viewDistance: 1, particles: 1, bloom: true, shadows: true },
  ultra: { renderScale: 1.25, viewDistance: 1.3, particles: 1, bloom: true, shadows: true },
};

export function defaultSettings(): WwSettings {
  // Phones and tablets start on Medium; computers on High.
  let touch = false;
  try {
    touch = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
  } catch {
    // No way to tell: assume a computer.
  }
  const quality: Quality = touch ? "medium" : "high";
  return {
    quality,
    ...PRESETS[quality],
    fov: 72,
    realistic: false,
    vrTurn: "snap",
    vrMove: "smooth",
    vrVignette: true,
    vrRoll: true,
    showFps: false,
    sensitivity: 1,
    invertY: false,
    volume: 1,
    sfx: 1,
    ambience: 1,
    music: 0.6,
    keys: structuredClone(DEFAULT_KEYS),
  };
}

const KEY = "ww.settings";
const clamp = (v: unknown, lo: number, hi: number, d: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d;
};

export function loadSettings(): WwSettings {
  const d = defaultSettings();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return d;
    const s = JSON.parse(raw) as Partial<WwSettings>;
    const keys = { ...d.keys };
    for (const a of Object.keys(DEFAULT_KEYS) as KeyAction[]) {
      const k = s.keys?.[a];
      if (Array.isArray(k) && k.every((x) => typeof x === "string")) keys[a] = k.slice(0, 2);
    }
    return {
      quality: s.quality && s.quality in PRESETS ? s.quality : d.quality,
      renderScale: clamp(s.renderScale, 0.5, 1.5, d.renderScale),
      viewDistance: clamp(s.viewDistance, 0.6, 1.4, d.viewDistance),
      fov: clamp(s.fov, 55, 100, d.fov),
      particles: clamp(s.particles, 0.2, 1, d.particles),
      bloom: s.bloom ?? d.bloom,
      shadows: s.shadows ?? d.shadows,
      realistic: s.realistic === true,
      vrTurn: s.vrTurn === "smooth" ? "smooth" : "snap",
      vrMove: s.vrMove === "teleport" ? "teleport" : "smooth",
      vrVignette: s.vrVignette ?? d.vrVignette,
      vrRoll: s.vrRoll ?? d.vrRoll,
      showFps: s.showFps ?? d.showFps,
      sensitivity: clamp(s.sensitivity, 0.2, 3, d.sensitivity),
      invertY: !!s.invertY,
      volume: clamp(s.volume, 0, 1, d.volume),
      sfx: clamp(s.sfx, 0, 1, d.sfx),
      ambience: clamp(s.ambience, 0, 1, d.ambience),
      music: clamp(s.music, 0, 1, d.music),
      keys,
    };
  } catch {
    return d;
  }
}

const listeners = new Set<(s: WwSettings) => void>();

export function saveSettings(s: WwSettings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Storage blocked: they just won't stick.
  }
  for (const fn of listeners) fn(s);
}

/** Hear about settings changes (the running game applies them straight away). */
export function onSettings(fn: (s: WwSettings) => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** A key's name for the screen: "KeyW" → "W", "ArrowUp" → "↑". */
export function keyName(code: string) {
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  if (code.startsWith("Numpad")) return `Num ${code.slice(6)}`;
  const names: Record<string, string> = {
    ArrowUp: "↑",
    ArrowDown: "↓",
    ArrowLeft: "←",
    ArrowRight: "→",
    ShiftLeft: "Left Shift",
    ShiftRight: "Right Shift",
    ControlLeft: "Left Ctrl",
    ControlRight: "Right Ctrl",
    AltLeft: "Left Alt",
    AltRight: "Right Alt",
    Space: "Space",
    Tab: "Tab",
    Enter: "Enter",
    Backquote: "`",
    Minus: "-",
    Equal: "=",
    BracketLeft: "[",
    BracketRight: "]",
    Semicolon: ";",
    Quote: "'",
    Comma: ",",
    Period: ".",
    Slash: "/",
    Backslash: "\\",
    CapsLock: "Caps Lock",
  };
  return names[code] ?? code;
}
