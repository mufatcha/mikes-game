/** Runs a Wrathwater session: game loop, controls, camera, minimap, autosave. React shows the HUD and menus. */
import * as THREE from "three";
import {
  BOSS_NAME,
  ESCORT_COST,
  ESCORT_CREW,
  MAX_ESCORTS,
  STRUCTURES,
  STRUCTURE_IDS,
  flagshipCrew,
  fleetRoom,
  type StructureId,
  HUNTERS_BY_STARS,
  SHIP_TIERS,
  UPGRADES,
  fullyUpgraded,
  hireCost,
  manning,
  rankFor,
  shipTier,
  shortBerries,
  upgradeCost,
  upgradeMax,
  type UpgradeId,
} from "./data";
import { STORE_NAMES } from "./foot";
import type { PanelRow } from "./panel";
import { giverName, makeQuest, type Quest } from "./quests";
import { HOME_BUILDINGS, HOME_ISLAND, HOME_PRICE, type HomeBuildingId } from "./home";
import { keyName, loadSettings, onSettings, type KeyAction, type WwSettings } from "./settings";
import type { MusicMood } from "./audio";
import { newMate, raceFx, type HatStyle, type Mate } from "./crew";
import { MONSTER_KINDS, TIER_INFO, type WeatherKind } from "./hazards";
import { CLUES } from "./clues";
import { VoiceChat } from "./voice";
import { CALLOUTS, CHAT_MAX } from "@/shared/wrathwater";
import { DIVE_TIME, MUTAGEN_PRICE, MUTATIONS, POTIONS, POTION_IDS, WRECKS, type PotionId } from "./extras";
import { SeaAudio } from "./audio";
import { CREW_STATE_HZ } from "@/shared/wrathwater";
import { CrewLink, type CrewInbox } from "./net";
import {
  FRUITS,
  FRUIT_SELL_PRICE,
  MATERIAL_NAMES,
  RECIPES,
  SHOT_RECIPE,
  WEAPONS,
  WEAPON_ORDER,
  STRETCH,
  STRETCH_MOVES,
  fruitInfo,
  FOODS,
  ITEMS,
  SKILL_IDS,
  SKILL_MAX,
  SKILLS,
  FOOD_IDS,
  ITEM_IDS,
  levelFromXp,
  xpForLevel,
  skillEffects,
  type FoodId,
  type ItemId,
  type SkillId,
  type FruitId,
  type MaterialId,
  type WeaponId,
} from "./items";
import { SeaRenderer, VR_SWING, type CameraView } from "./render";
import { LEVER_IN, LEVER_LENGTH, LEVER_OUT, WHEEL_LOCK, helmLayout } from "./models";
import { connectedPad, padDown } from "@/lib/gamepad";
import { SAVE_KEY, writeSave, type SaveData } from "./save";
import { AWAKEN_COOLDOWN, AWAKEN_TIME, Sim, type Ship, type Side, type SimEvent } from "./sim";
import {
  FORTRESS,
  FORTRESS_NAME,
  HAVEN,
  HAVEN_SAFE_RADIUS,
  ISLANDS,
  REACH_X,
  groundHeight,
  waveState,
  STORMWALL,
  WORLD_HALF,
  WORLD_MAX_X,
  WORLD_MIN_X,
  doorAxis,
  edgeDistance,
  inReach,
  inStormwall,
  type IslandKind,
  type ServiceKind,
} from "./world";

const STEP = 1 / 60;
/**
 * Quartermaster Bess, your old first mate and the only other survivor when
 * Cinder Mawgrave burned your ship, talks you through the tutorial.
 */
/** The HUD's name for each kind of weather. */
const WEATHER_NAMES: Record<WeatherKind, string> = { hurricane: "Hurricane", storm: "Storm", hail: "Hail", squall: "Squall", rain: "Rain", fog: "Fog", clear: "" };

/** Quartermaster Bess, at your side through the tutorial: one line for each step. */
const BESS_LINES = [
  "She's no beauty, but she floats. Let's get some wind in her.",
  "Easy on the wheel, now. Feel how she turns.",
  "That's Skarn's lookout boat. If it gets back to him, he'll know we're coming. Sink it.",
  "No more lookout. Now: to the dock, and let's take our cove back.",
  "Skarn's thugs are squeezing the shopkeepers. Show them whose cove this is.",
  "The Shipwright's free of them. He'll fix this tub up for us now. Go on in.",
  "Before we go for Skarn: check your kit. Skills, items, food, it's all in your pack.",
  "There he is, outside the tavern: Skarn Vell, Mawgrave's tithe-collector. End it.",
  "Blackwater Cove is ours! Old Marla by the tavern has work for us. Gold buys crew, and crew buys revenge.",
  "We've a home port again. Grow your name, get us a Brigantine, and we cross the Stormwall. Mawgrave's waiting.",
];

/** Story moments later on: what Bess says, and when. */
const STORY_BEATS: { id: string; when: (e: WrathwaterEngine) => boolean; line: string }[] = [
  { id: "firstSink", when: (e) => e.sim.save.sunk >= 1, line: "First blood. Mawgrave's men will hear of it." },
  { id: "level5", when: (e) => levelFromXp(e.sim.save.xp).level >= 5, line: "You fight like your old self again, Captain." },
  { id: "brigantine", when: (e) => e.sim.save.shipTier >= 2, line: "A Brigantine! She'll ride out the Stormwall. Mawgrave and our crew are out east, past it." },
  { id: "reach", when: (e) => e.sim.save.reachSeen, line: "The Tempest Reach. Keep the guns loaded: nothing out here is friendly, and the sea least of all." },
  { id: "raiders", when: (e) => e.sim.ships.some((s) => s.cls.id === "raider" && s.sinking >= 0 && s.hitByPlayer), line: "One of his raiders, sunk! We're getting close. The smoke on the horizon: that's Mount Cindermaw." },
  {
    id: "clueStart",
    when: (e) => e.sim.save.coveFreed && e.sim.save.tutorial < 0 && e.sim.save.clues === 0,
    line: "Marla says that carved stone on the hill has stood there since before the cove had a name. Strange marks on it. Might be worth a look (it's marked on your chart).",
  },
  { id: "crown", when: (e) => e.sim.save.bossDefeated, line: "It's over. He's gone, and the crew are free. ...Well, Captain? The sea's still out there." },
];

/** Steps in the tutorial, counting the "that's the basics" card at the end. */
const TUTORIAL_STEPS = 10;
const MOUSE_SENSITIVITY = 0.0026;
/** Thumbstick look speed, radians per second at full tilt. */
const STICK_LOOK = 2.8;
const VIEW_KEY = "ww.view";

/** Game actions any controller can trigger: keyboard, gamepad, touch buttons or VR hands. */
export type Action =
  | "power"
  | "switchMove"
  | "awaken"
  | "interact"
  | "board"
  | "inventory"
  | "pause"
  | "weaponNext"
  | "weaponPrev"
  | "fireLook"
  | "firePort"
  | "fireStarboard"
  | "sailsUp"
  | "sailsDown"
  | "view"
  | "bomb"
  | "tonic"
  | "smoke"
  | "eat"
  | "map";

/** A VR hand holding the wheel (and the angle it was at last frame), or a sail lever. */
type HelmGrab = { kind: "wheel"; last: number } | { kind: "lever"; i: number; start: number };

/** Held buttons from touch, gamepad or VR. */
interface Held {
  attack: boolean;
  aim: boolean;
  interact: boolean;
  sprint: boolean;
}
const NO_HELD: Held = { attack: false, aim: false, interact: false, sprint: false };

export interface CompassMarker {
  label: string;
  kind: IslandKind;
  /** Bearing relative to where the camera faces, radians (0 = straight ahead). */
  bearing: number;
  distance: number;
}

export interface HudState {
  mode: "ship" | "foot";
  captain: string;
  bounty: number;
  rankTitle: string;
  /** Pirate (a bounty on your head) or Marine (merit). */
  side: "pirate" | "marine";
  nextRank: { title: string; bounty: number } | null;
  gold: number;
  hp: number;
  maxHp: number;
  heroHp: number;
  heroMaxHp: number;
  sails: number;
  knots: number;
  stars: number;
  hunted: boolean;
  reload: { port: number; starboard: number };
  landing: string | null;
  /** A beaten ship alongside you that you can board and loot. */
  boardable: string | null;
  /** A sunken ship under you: what pressing F would do there. */
  wreck: string | null;
  /** A dive under way: who's down there, and how far along. */
  dive: { diver: string; progress: number } | null;
  /** Cinder Mawgrave's Cinderwake, when she's near: for the health bar. */
  boss: { name: string; hp: number; max: number } | null;
  /** Escort ships sailing with you, and how many you own. */
  fleet: { escorts: number; owned: number };
  inHaven: boolean;
  /** You: level, XP into it, unspent skill points. */
  level: { level: number; into: number; need: number; points: number };
  /** How full you are (0..100), and what's affecting you right now. */
  hunger: number;
  status: { text: string; tone: "good" | "bad" }[];
  /** Bombs, tonics, smoke bombs; how much food you have and how much has spoiled. */
  items: Record<ItemId, number>;
  food: { count: number; spoiled: number };
  /** The quest you're on. */
  quest: { title: string; progress: number; count: number } | null;
  /** Frames a second, when the counter is switched on in Settings. */
  fps: number | null;
  /** The tutorial step to show (null once it's done or skipped). */
  tutorial: { step: number; total: number; text: string; line: string } | null;
  /** Your ship's size and how well she's manned (people aboard counts you). */
  ship: { name: string; tier: number; people: number; min: number; full: number; short: boolean };
  aimSide: Side | null;
  nearStorm: boolean;
  /** Crossing the Stormwall into (or out of) the Tempest Reach. */
  stormwall: "danger" | "rough" | null;
  pointerLocked: boolean;
  /** Seen through your own eyes (P switches). */
  firstPerson: boolean;
  /** Playing with a controller, touch or VR, so no mouse capture is needed. */
  noMouse: boolean;
  inVr: boolean;
  weapon: { id: WeaponId; name: string; ready: number; ammo: number | null };
  fruit: {
    id: FruitId;
    name: string;
    power: string;
    ready: number;
    /** The Stretch Fruit's moves (T switches, R uses the selected one). */
    moves?: { name: string; ready: number; selected: boolean }[];
    bouncing?: boolean;
  } | null;
  /** The Kill Order Fruit's awakened form, once you know its real name. */
  awaken: { active: number; ready: number } | null;
  prompt: { label: string; key: string; hold: number; progress: number } | null;
  hidden: boolean;
  compass: { heading: number; markers: CompassMarker[] };
  night: number;
  /** Sailing with friends: the invite code and who's out there. */
  friends: {
    code: string;
    connected: boolean;
    mates: { id: string; name: string; bounty: number; you: boolean; ashore: boolean; down: boolean; talking?: boolean }[];
    /** Voice chat: your microphone's on; open mic; the push-to-talk key. */
    voice: boolean;
    openMic: boolean;
    talkKey: string;
  } | null;
}

export interface Notice {
  id: number;
  text: string;
  tone: "gold" | "bounty" | "danger" | "info";
}

/** Typing this (W W S S A D A D) opens the cheat menu. */
const CHEAT_CODE = ["KeyW", "KeyW", "KeyS", "KeyS", "KeyA", "KeyD", "KeyA", "KeyD"];
export interface EngineCallbacks {
  onHud(hud: HudState): void;
  onNotice(n: Notice): void;
  /** Your ship went down, or you fell in battle ashore. */
  onSunk(onFoot: boolean): void;
  onKing(): void;
  onPauseRequest(): void;
  /** You walked into one of Blackwater Cove's stores. */
  onService(kind: ServiceKind): void;
  onFruit(fruit: FruitId): void;
  onInventory(): void;
  /** W W S S A D A D was typed: open the cheat menu. */
  onCheatMenu(): void;
  onHurt(): void;
  /** You opened the vault and read the fruit's real name. */
  onTrueName(): void;
  /** Open the world map. */
  onMap(): void;
  /** Multiplayer: a chat line arrived (or you sent one), open the chat box to type, open the callout wheel. */
  onChat?(line: { name: string; text: string; you: boolean; callout?: boolean }): void;
  onChatOpen?(): void;
  onCalloutWheel?(): void;
  /** You beat Cinder Mawgrave: the Tempest Crown. */
  onVictory(): void;
  /** At your island's signpost: open its menu. */
  onHome(): void;
  /** A quest giver offers you a quest (accept or turn it down). */
  onQuestOffer(q: Quest): void;
  /** Your progress was replaced from another tab (a save code was loaded there): this game stopped saving. */
  onSaveReplaced(): void;
}

export class WrathwaterEngine {
  readonly sim: Sim;
  private renderer: SeaRenderer;
  private audio = new SeaAudio();
  /** At sea the camera turns with the ship; on foot it's free. */
  private shipYaw = 0;
  private footYaw = 0;
  private pitch = 0.26;
  private shipDistance = 330;
  /** The last few keys pressed, to spot the cheat code. */
  private typed: string[] = [];
  private footDistance = 55;
  private aimSide: Side | null = null;
  private keys = new Set<string>();
  /** First person by default; P switches to the camera behind you. */
  firstPerson = true;
  /** What you last played with. Only the mouse needs capturing. */
  private inputMode: "mouse" | "touch" | "pad" | "vr" = "mouse";
  /** Touch controls: the move stick (x right, y forward), and held buttons. */
  private touchMove = { x: 0, y: 0 };
  private touchHeld: Held = { ...NO_HELD };
  /** Gamepad state, read every frame. */
  private padMove = { x: 0, y: 0 };
  private padHeld: Held = { ...NO_HELD };
  private padPrev: boolean[] = [];
  private padSprint = false;
  private padStickY = 0;
  /** VR: turning with the right stick, and the hands' buttons last frame. */
  private vrTurn = 0;
  private vrPrev: { left: boolean[]; right: boolean[] } = { left: [], right: [] };
  /** VR: the hand holding your backpack (pulled off your back with a grip), if any. */
  private packHand: "left" | "right" | null = null;
  /** VR: a swing only counts once your hand has slowed down after the last one. */
  private swingArmed = true;
  private vrSnapped = false;
  private vrHudTimer = 0;
  private lastHud: HudState | null = null;
  private lastNotice = "";
  /** Your ship's wheel angle (radians) and the three sail levers: angle, and whether each is pulled out. */
  private helmWheel = 0;
  private leverAngle = [LEVER_IN, LEVER_IN, LEVER_IN];
  private leverOut = [false, false, false];
  /** VR: what each hand is holding at the helm. */
  private vrGrab: { left: HelmGrab | null; right: HelmGrab | null } = { left: null, right: null };
  private vrSqueeze = { left: false, right: false };
  /** The cannon buttons: how far each is pushed in (0..1), and whether a hand was touching it last frame. */
  private buttonPush = [0, 0];
  private buttonTouch = { left: [false, false], right: [false, false] };
  private mouseLeft = false;
  private mouseRight = false;
  private sails = 0;
  private last = 0;
  private acc = 0;
  private paused = false;
  private hudTimer = 0;
  private saveTimer = 0;
  /** Your settings (graphics, keys, sound), and a smoothed frame rate for the counter. */
  private settings: WwSettings = loadSettings();
  private unsubSettings: (() => void) | null = null;
  private fps = 60;
  private moodTimer = 0;

  /** Boss, battle, the Reach, ashore, night or calm sailing. */
  private pickMood(): MusicMood {
    const sim = this.sim;
    const p = sim.player;
    if (sim.boss && Math.hypot(sim.boss.x - p.x, sim.boss.z - p.z) < 2500) return "boss";
    // A hard or deadly sea monster up beside you, or Skarn Vell in a fight: boss music too.
    const bigMonster = sim.hazards.monsters.some((m) => {
      const k = MONSTER_KINDS[m.kind];
      return (k.tier === "hard" || k.tier === "deadly") && m.state !== "dead" && m.rise > 0.3 && Math.hypot(m.x - p.x, m.z - p.z) < 1500;
    });
    if (bigMonster) return "boss";
    if (sim.mode === "foot" && sim.shore.walkers.some((w) => w.skarn && w.dead < 0)) return "boss";
    const fighting =
      sim.ships.some((s) => s !== p && !s.escort && s.sinking < 0 && (s.ai.angered || s.ai.hunter || s.cls.id === "raider") && Math.hypot(s.x - p.x, s.z - p.z) < 1100) ||
      (sim.mode === "foot" && sim.shore.walkers.some((w) => w.dead < 0 && w.engaged !== undefined && sim.time - w.engaged < 4));
    if (fighting) return "battle";
    if (inReach(p.x)) return "reach";
    if (sim.mode === "foot") return "ashore";
    return this.renderer.night > 0.5 ? "night" : "calm";
  }
  /** What this game last saved, so a save written by another tab can be spotted. */
  private lastWritten: string | null = (() => {
    try {
      return localStorage.getItem(SAVE_KEY);
    } catch {
      return null;
    }
  })();
  /** Set once another tab replaced your progress: from then on this game never saves over it. */
  private saveLocked = false;
  private stepTimer = 0;
  private noticeId = 0;
  private lastNoAmmo = -99;
  private cleanup: (() => void) | null = null;
  private downReported = false;
  /** Friends sailing the same sea, or null when sailing alone. */
  readonly friends: CrewLink | null;
  /** Voice chat with friends (off until you turn your microphone on). */
  readonly voice: VoiceChat | null;
  private worldTimer = 0;
  /** VR: the spyglass is up; where a teleport would land; each hand's height while climbing; time to the next sea rumble. */
  private spyglass = false;
  private vrAim: { x: number; z: number } | null = null;
  private vrClimbHand: Record<"left" | "right", number | null> = { left: null, right: null };
  private vrRumble = 0;

  /** VR: a rumble in both hands. */
  private buzz(strength: number, ms: number) {
    if (!this.renderer.inVr) return;
    this.renderer.vrBuzz("left", strength, ms);
    this.renderer.vrBuzz("right", strength, ms);
  }

  /** VR teleport walking: to that spot, if you can stand there. */
  private teleport(x: number, z: number) {
    const sim = this.sim;
    if (sim.mode === "foot" && sim.shore.hero) {
      const h = sim.shore.hero;
      if (groundHeight(x, z) !== null && Math.hypot(x - h.x, z - h.z) < 120) {
        h.x = x;
        h.z = z;
      }
      return;
    }
    const w = sim.deck.walker;
    if (!w || w.plank !== null || w.climbing) return;
    const l = sim.deck.toLocal(x, z);
    const lim = sim.deck.halfWidth(l.lx);
    const lz = Math.max(-lim, Math.min(lim, l.lz));
    // Only on the same level (the castle roof and the main deck are separate).
    if (Math.abs(sim.deck.heightAt(l.lx, lz) - w.y) > 4 || l.lx < -sim.deck.layout().L * 0.46 || l.lx > sim.deck.layout().L * 0.44) return;
    w.lx = l.lx;
    w.lz = lz;
  }
  /** Crew mode: you started the sea, so it's your ship and your world. */
  get isCaptain() {
    const l = this.friends;
    return !!l && l.mode === "crew" && !!l.id && l.host === l.id;
  }
  /** Crew mode: you're crew on someone else's ship. */
  get isCrew() {
    const l = this.friends;
    return !!l && l.mode === "crew" && !!l.host && l.host !== l.id;
  }
  /** Callouts: pings on the minimap and compass for a few seconds. */
  private pings: { x: number; z: number; until: number; label: string }[] = [];
  private friendsTimer = 0;

  constructor(
    private container: HTMLElement,
    private minimap: HTMLCanvasElement,
    save: SaveData,
    private cb: EngineCallbacks,
    friendsCode?: string,
  ) {
    this.sim = new Sim(save);
    this.renderer = new SeaRenderer(container);
    this.friends = friendsCode ? new CrewLink(friendsCode, save.captain) : null;
    this.voice = this.friends ? new VoiceChat(this.friends) : null;
    this.attachInput();
    try {
      const v = localStorage.getItem(VIEW_KEY);
      if (v) this.firstPerson = v !== "third";
    } catch {
      // Storage blocked: first person.
    }
    this.applySettings(this.settings);
    this.unsubSettings = onSettings((s) => this.applySettings(s));
    this.last = performance.now();
    // The renderer runs the loop, so it keeps going inside a VR headset.
    this.renderer.setLoop(this.frame);
    this.notice(`Welcome aboard, Captain ${save.captain}. Make a name for yourself.`, "info");
    if (friendsCode) this.notice(`Sailing with friends (code ${friendsCode}). Other captains show up on your minimap in purple. No fighting in Blackwater Cove.`, "info");
    // Handy for poking at the game from the browser console while developing.
    if (process.env.NODE_ENV === "development") {
      Object.assign(window, { wrathwater: this, wrathwaterIslands: ISLANDS, wrathwaterWrecks: WRECKS });
    }
  }

  /** Put new settings into effect straight away. */
  applySettings(s: WwSettings) {
    this.settings = s;
    this.renderer.applySettings(s);
    this.audio.setVolumes(s.volume, s.sfx, s.ambience);
    this.audio.setMusicVolume(s.music);
  }

  /** Is this key bound to that action? */
  private isKey(code: string, a: KeyAction) {
    return this.settings.keys[a].includes(code);
  }

  /** Is any key for that action held down? */
  private keyHeld(a: KeyAction) {
    return this.settings.keys[a].some((k) => this.keys.has(k));
  }

  dispose() {
    this.unsubSettings?.();
    this.renderer.setLoop(null);
    this.renderer.endVr();
    this.cleanup?.();
    this.voice?.close();
    this.friends?.close();
    this.save();
    this.audio.dispose();
    this.renderer.dispose();
  }

  setPaused(paused: boolean) {
    this.paused = paused;
    this.keys.clear();
    this.mouseLeft = this.mouseRight = false;
    if (paused) this.releasePointer();
    this.audio.setAmbience(paused ? 0.3 : 1);
  }

  save() {
    if (this.saveLocked) return;
    writeSave(this.sim.save);
    this.lastWritten = JSON.stringify(this.sim.save);
  }

  /**
   * Another tab changed the saved voyage (most likely by loading a save code).
   * Stop saving here, or this game's older progress would overwrite it a few
   * seconds later.
   */
  private checkReplaced() {
    if (this.saveLocked || this.lastWritten === null) return;
    let now: string | null = null;
    try {
      now = localStorage.getItem(SAVE_KEY);
    } catch {
      return;
    }
    if (now === this.lastWritten) return;
    this.saveLocked = true;
    this.cb.onSaveReplaced();
  }

  // ---------------------------------------------------------------- cheats (W W S S A D A D)

  /** +1,000 gold, +50 shot and +20 of every material. */
  cheatSupplies() {
    const s = this.sim.save;
    s.gold += 1000;
    s.ammo += 50;
    for (const m of Object.keys(s.materials) as MaterialId[]) s.materials[m] += 20;
    this.notice("Cheat: +1,000 gold, +50 shot and +20 of every material.", "gold");
    this.save();
  }

  /** Every weapon, and every fruit to carry. */
  cheatArmory() {
    const s = this.sim.save;
    s.weapons = WEAPON_ORDER.filter((w) => w !== "fists");
    for (const f of Object.keys(FRUITS) as FruitId[]) {
      if (!s.fruitsFound.includes(f)) s.fruitsFound.push(f);
      if (!s.heldFruits.includes(f) && s.fruit !== f) s.heldFruits.push(f);
    }
    this.notice("Cheat: every weapon unlocked, and every fruit in your bag.", "gold");
    this.save();
  }

  /** No more wanted stars. */
  cheatClearWanted() {
    this.sim.clearWanted();
    this.notice("Cheat: the Marines have forgotten all about you.", "info");
  }

  /** +50,000,000 bounty, to climb the ranks. */
  cheatBounty() {
    this.sim.addBounty(50_000_000, 0, 0);
    this.notice("Cheat: +50,000,000 bounty.", "bounty");
    this.save();
  }

  /** All three Vault Warden keys, so the vault at the fortress will open. */
  cheatVaultKeys() {
    const towns = ISLANDS.filter((i) => i.warden).map((i) => i.index);
    this.sim.save.vaultKeys = [...new Set([...this.sim.save.vaultKeys, ...towns])];
    this.notice(`Cheat: all 3 Vault Warden keys. The vault is at ${FORTRESS_NAME}, far to the southeast.`, "bounty");
    this.save();
  }

  /** Learn the Stretch Fruit's real name (and get the fruit) without cracking the vault. */
  cheatTrueName() {
    const s = this.sim.save;
    s.trueName = true;
    if (!s.fruitsFound.includes("gomu")) {
      s.fruitsFound.push("gomu");
      s.heldFruits.push("gomu");
    }
    this.save();
    this.releasePointer();
    this.cb.onTrueName();
  }

  /** Nothing can hurt you or your ship (press again to turn it off). Returns whether it's on. */
  cheatGod() {
    this.sim.god = !this.sim.god;
    this.notice(this.sim.god ? "Cheat: God mode on. Nothing can hurt you." : "Cheat: God mode off.", "info");
    return this.sim.god;
  }

  get godMode() {
    return this.sim.god;
  }

  /** Every ship upgrade at its top level, and the hull fully repaired. */
  cheatShip() {
    const s = this.sim.save;
    for (const u of UPGRADES) s.upgrades[u.id] = upgradeMax(u, s.shipTier);
    this.sim.refreshPlayerStats();
    this.sim.repairPlayer();
    this.notice("Cheat: your ship is fully upgraded and repaired.", "gold");
    this.save();
  }

  /**
   * Max level: enough XP for a skill point for every level of every skill
   * (spend them in the inventory), or with `trainAll` every skill maxed too.
   */
  cheatMaxLevel(trainAll: boolean) {
    const s = this.sim.save;
    const target = 1 + SKILL_IDS.length * SKILL_MAX;
    let xp = 0;
    for (let l = 1; l < target; l++) xp += xpForLevel(l);
    s.xp = Math.max(s.xp, xp);
    if (trainAll) for (const k of SKILL_IDS) s.skills[k] = SKILL_MAX;
    const h = this.sim.shore.hero;
    if (h) {
      h.maxHp = skillEffects(s.skills).maxHp;
      h.hp = h.maxHp;
    }
    this.notice(
      trainAll ? `Cheat: level ${target} with every skill maxed.` : `Cheat: level ${target}, with ${this.skillPoints} skill points to spend (I).`,
      "gold",
    );
    this.save();
  }

  /** Sail to Mount Cindermaw and bring out the Cinderwake. */
  cheatBoss() {
    const v = ISLANDS.find((i) => i.kind === "volcano");
    if (!v) return;
    this.sim.save.bossDefeated = false;
    this.sim.save.reachSeen = true;
    this.sim.sailTo(v.index);
    this.sim.summonBoss();
  }

  /** The next size of ship up, and a full crew to sail her. */
  cheatBiggerShip() {
    const s = this.sim.save;
    s.shipTier = Math.min(SHIP_TIERS.length, s.shipTier + 1);
    s.crew = shipTier(s.shipTier).crewFull - 1;
    this.sim.refreshPlayerStats();
    this.sim.repairPlayer();
    this.notice(`Cheat: you're now sailing a ${shipTier(s.shipTier).name} with a full crew.`, "gold");
    this.save();
  }

  private shakeRam() {
    this.audio.thud(1);
  }

  // ---------------------------------------------------------------- the tutorial

  /** What the tutorial has seen you do. */
  private tut = { steer: 0, walked: 0, attacked: false, visited: false, inventory: false, quest: false, doneAt: -1, lastX: 0, lastZ: 0, lookoutSunk: false };
  /** Skarn's lookout boat, while the tutorial wants you to sink it. */
  private lookout: Ship | null = null;

  /** The tutorial's hint for a step, in the words of whatever you're playing with. */
  private tutorialText(step: number) {
    const m = this.renderer.inVr ? "vr" : this.inputMode;
    const pick = (keys: string, pad: string, touch: string, vr: string) => (m === "pad" ? pad : m === "touch" ? touch : m === "vr" ? vr : keys);
    const name = giverName(0);
    switch (step) {
      case 0:
        return pick("Raise your sails: press W. Each press lets out more sail.", "Raise your sails: push the left stick up.", "Raise your sails: tap Sails +.", "Pull a sail lever beside the wheel toward you.");
      case 1:
        return pick("Steer with A and D.", "Steer with the left stick.", "Steer with the stick on the left.", "Grab the wheel with a grip and turn it.");
      case 2: {
        // Nobody can fire in Blackwater Cove's safe waters.
        const out = this.sim.inHaven
          ? "Skarn's lookout boat (the red dot on your map) is just outside the safe waters. Sail out to it and sink it with broadsides: "
          : "Sink Skarn's lookout boat (red on your map) with broadsides: ";
        return out + pick("Q fires left, E fires right.", "LB fires left, RB fires right.", "tap Port or Starbd.", "poke the PORT or STARBOARD cannon button.");
      }
      case 3:
        return pick(
          "Sail back to the Blackwater Cove dock and slow down. Press F to leave the wheel, then walk down the gangplank onto the island.",
          "Sail back to the Blackwater Cove dock and slow down. Press B to leave the wheel, then walk down the gangplank onto the island.",
          "Sail back to the Blackwater Cove dock and slow down. Tap Ashore to leave the wheel, then walk down the gangplank onto the island.",
          "Sail back to the Blackwater Cove dock and slow down. Press A to leave the wheel, then walk down the gangplank onto the island.",
        );
      case 4: {
        const left = this.sim.shore.thugsLeft;
        const n = left ? ` (${left} left)` : "";
        return pick(
          `Beat Skarn's thugs by the shop doors${n}: walk with WASD, attack with a left click.`,
          `Beat Skarn's thugs by the shop doors${n}: walk with the left stick, attack with RT.`,
          `Beat Skarn's thugs by the shop doors${n}: walk with the stick, tap Attack.`,
          `Beat Skarn's thugs by the shop doors${n}: walk with the left stick and swing your sword for real.`,
        );
      }
      case 5:
        return pick("Walk up to the Shipwright's door and tap E to go in.", "Walk up to the Shipwright's door and press A to go in.", "Walk up to the Shipwright's door and tap Use.", "Walk up to the Shipwright's door and squeeze the right grip to walk in.");
      case 6:
        return pick(
          "Open your inventory with I: skills, items and food are in there.",
          "Open your inventory with the View button: skills, items and food are in there.",
          "Open your inventory with the 🎒 button: skills, items and food are in there.",
          "Reach over your shoulder and squeeze a grip to grab your backpack.",
        );
      case 7:
        return "Go to the tavern and defeat Skarn Vell (and his two bodyguards). Take Blackwater Cove back!";
      case 8:
        return `Find ${name} by the tavern (the glowing !) and talk to them for a job.`;
      default:
        return "Blackwater Cove is yours: your safe harbor, where your ship is repaired for free. Board your ship and sail out: find treasure, level up, and make your name on the sea. Good luck, Captain.";
    }
  }

  /** The opening of the story has been read. */
  markIntroSeen() {
    this.sim.save.introSeen = true;
    this.save();
  }

  skipTutorial() {
    this.sim.save.tutorial = -1;
    // Skipping the story chapter: the cove's taken back off-screen.
    this.sim.save.coveFreed = true;
    this.save();
    this.pushHud();
  }

  private updateTutorial(dt: number) {
    const s = this.sim.save;
    if (s.tutorial < 0 || this.paused) return;
    const t = this.tut;
    const sim = this.sim;
    const h = sim.shore.hero;
    if (h) {
      if (t.lastX || t.lastZ) t.walked += Math.hypot(h.x - t.lastX, h.z - t.lastZ);
      t.lastX = h.x;
      t.lastZ = h.z;
      if (h.swing < 0.2) t.attacked = true;
    }
    if (sim.mode === "ship" && Math.abs(sim.player.rudder) > 0.5) t.steer += dt;
    // Skarn's lookout boat waits outside the cove until you sink it (it comes back if it drifts off).
    if (s.tutorial === 2 && !s.coveFreed && sim.mode === "ship") {
      const lo = this.lookout;
      if (!lo || (!sim.ships.includes(lo) && !t.lookoutSunk)) this.lookout = sim.spawnLookout();
      else if (lo.sinking >= 0 || lo.surrendered) t.lookoutSunk = lo.hitByPlayer || t.lookoutSunk || lo.surrendered === true;
    }
    const thugsCleared = sim.mode === "foot" && !!sim.shore.hero && !!ISLANDS[sim.shore.hero.island]?.haven && sim.shore.thugsLeft === 0;
    const done = [
      this.sails > 0,
      t.steer > 0.6,
      s.coveFreed || t.lookoutSunk,
      sim.mode === "foot",
      s.coveFreed || (thugsCleared && t.attacked),
      t.visited || !!sim.shore.inside,
      t.inventory || !!this.packHand,
      s.coveFreed,
      t.quest || !!s.quest,
    ];
    if (s.tutorial < done.length) {
      if (done[s.tutorial]) {
        s.tutorial++;
        this.audio.coin();
        this.save();
      }
      return;
    }
    // The last card stays up a little while, then the tutorial is over.
    if (t.doneAt < 0) t.doneAt = sim.time;
    if (sim.time - t.doneAt > 10) {
      s.tutorial = -1;
      this.save();
    }
  }

  // ---------------------------------------------------------------- you: XP, levels and skills

  /** Skill points to spend: one for every level past the first, minus those spent. */
  get skillPoints() {
    const spent = SKILL_IDS.reduce((n, k) => n + this.sim.save.skills[k], 0);
    return Math.max(0, levelFromXp(this.sim.save.xp).level - 1 - spent);
  }

  gainXp(n: number) {
    if (n <= 0) return;
    const before = levelFromXp(this.sim.save.xp).level;
    n = Math.round(n * raceFx(this.sim.save.race).xp);
    this.sim.save.xp += n;
    const after = levelFromXp(this.sim.save.xp).level;
    if (after > before) {
      this.audio.fanfare();
      this.notice(`Level ${after}! You have a skill point to spend: open your inventory (I) and train.`, "bounty");
      this.save();
    }
  }

  /** Put a skill point into a skill. */
  trainSkill(id: SkillId) {
    const s = this.sim.save;
    if (this.skillPoints <= 0 || s.skills[id] >= SKILL_MAX) return false;
    s.skills[id]++;
    // More health right away.
    const h = this.sim.shore.hero;
    if (h && id === "vitality") {
      h.maxHp = skillEffects(s.skills).maxHp + raceFx(s.race).health;
      h.hp = Math.min(h.maxHp, h.hp + 15);
    }
    this.afterPurchase();
    // Say exactly what changed, so you can tell it took.
    const fx = skillEffects(s.skills);
    const now = {
      vitality: `max health is now ${fx.maxHp + raceFx(s.race).health}`,
      strength: `blades and fists hit ${Math.round((fx.melee - 1) * 100)}% harder`,
      agility: `you run ${Math.round((fx.speed - 1) * 100)}% faster`,
      marksman: `guns hit ${Math.round((fx.gunDamage - 1) * 100)}% harder and are ready ${Math.round((1 - fx.gunCooldown) * 100)}% sooner`,
      mastery: `powers come back ${Math.round((1 - fx.fruitCooldown) * 100)}% sooner and hit ${Math.round((fx.fruitDamage - 1) * 100)}% harder`,
    }[id];
    this.notice(`${SKILLS[id].name} ${s.skills[id]}/${SKILL_MAX}: ${now}.`, "gold");
    return true;
  }

  // ---------------------------------------------------------------- items and food

  useItem(id: ItemId) {
    const why = this.sim.shore.useItem(id);
    if (why) this.notice(why, "info");
    else this.pushHud();
  }

  eatFood(index?: number) {
    if (!this.sim.save.food.length) {
      this.notice("You've no food. Buy some at a town's shop or the Blackwater Cove tavern.", "info");
      return false;
    }
    const ok = this.sim.eat(index);
    if (ok) this.save();
    return ok;
  }

  /** Buy food (fresh: it spoils after a while). */
  buyFood(id: FoodId, n = 1) {
    const s = this.sim.save;
    const def = FOODS[id];
    let bought = 0;
    while (bought < n && s.gold >= def.price) {
      s.gold -= def.price;
      s.food.push({ food: id, spoils: s.playTime + def.fresh * 60 });
      bought++;
    }
    if (bought) this.afterPurchase();
    return bought;
  }

  buyItem(id: ItemId) {
    const s = this.sim.save;
    if (s.gold < ITEMS[id].price) return false;
    s.gold -= ITEMS[id].price;
    s.items[id]++;
    this.afterPurchase();
    return true;
  }

  canMakeItem(id: ItemId) {
    const r = ITEMS[id].recipe;
    const m = this.sim.save.materials;
    return !!r && (Object.keys(r) as MaterialId[]).every((k) => m[k] >= (r[k] ?? 0));
  }

  /** Make a bomb or smoke bomb from materials (at the blacksmith, or from your inventory). */
  makeItem(id: ItemId) {
    if (!this.canMakeItem(id)) return false;
    const r = ITEMS[id].recipe!;
    const m = this.sim.save.materials;
    for (const k of Object.keys(r) as MaterialId[]) m[k] -= r[k] ?? 0;
    this.sim.save.items[id]++;
    this.afterPurchase();
    return true;
  }

  // ---------------------------------------------------------------- quests

  private talkToGiver(island: number) {
    const s = this.sim.save;
    const q = s.quest;
    const name = giverName(island);
    if (!q) {
      const offer = makeQuest(island, s.side, levelFromXp(s.xp).level);
      // There are no menus in VR: take it straight away.
      if (this.renderer.inVr) return this.acceptQuest(offer);
      this.releasePointer();
      this.cb.onQuestOffer(offer);
      return;
    }
    if (q.kind === "bring" && q.giver === island && q.material) {
      const have = s.materials[q.material];
      if (have >= q.count) {
        s.materials[q.material] -= q.count;
        this.completeQuest();
      } else this.notice(`"I still need ${q.count - have} more ${MATERIAL_NAMES[q.material].toLowerCase()}." (${name})`, "info");
      return;
    }
    this.notice(`"You've already got a job: ${q.title}. Come back when it's done." (${name})`, "info");
  }

  acceptQuest(q: Quest) {
    this.sim.save.quest = q;
    this.notice(`New quest: ${q.title}. Reward: ${q.gold} gold and ${q.xp} XP.`, "gold");
    this.save();
  }

  abandonQuest() {
    if (!this.sim.save.quest) return;
    this.notice(`You gave up on: ${this.sim.save.quest.title}.`, "info");
    this.sim.save.quest = null;
    this.save();
  }

  private questStep() {
    const q = this.sim.save.quest;
    if (!q) return;
    q.progress++;
    if (q.progress >= q.count) this.completeQuest();
    else this.notice(`Quest: ${q.title} (${q.progress}/${q.count})`, "info");
  }

  private completeQuest() {
    const s = this.sim.save;
    const q = s.quest;
    if (!q) return;
    s.quest = null;
    s.questsDone++;
    s.gold += q.gold;
    this.audio.fanfare();
    this.notice(`Quest complete: ${q.title}! +${q.gold} gold, +${q.xp} XP`, "bounty");
    this.gainXp(q.xp);
    this.save();
  }

  // ---------------------------------------------------------------- your crew

  /** Change a crewmate's name or look. */
  editMate(id: number, patch: Partial<Pick<Mate, "name" | "coat" | "hat">>) {
    const m = this.sim.save.mates.find((x) => x.id === id);
    if (!m) return;
    if (patch.name !== undefined) m.name = patch.name.slice(0, 24) || m.name;
    if (patch.coat) m.coat = patch.coat;
    if (patch.hat) m.hat = patch.hat as HatStyle;
    this.save();
  }

  /** Let a crewmate go. */
  dismissMate(id: number) {
    const s = this.sim.save;
    const i = s.mates.findIndex((x) => x.id === id);
    if (i < 0) return;
    const [m] = s.mates.splice(i, 1);
    s.crew = s.mates.length;
    this.sim.refreshPlayerStats();
    this.notice(`${m.name} takes their pay and goes ashore.`, "info");
    this.save();
  }

  /** Change your crew's emblem. */
  setEmblem(e: Partial<SaveData["emblem"]>) {
    Object.assign(this.sim.save.emblem, e);
    this.save();
  }

  /** A fresh random crewmate (used by the cheat menu's full crew). */
  get randomMate(): Mate {
    return newMate(Date.now());
  }

  // ---------------------------------------------------------------- your island

  buyHome() {
    const s = this.sim.save;
    if (s.home.owned || s.gold < HOME_PRICE) return false;
    s.gold -= HOME_PRICE;
    s.home.owned = true;
    s.home.lastTick = s.playTime;
    this.afterPurchase();
    this.audio.fanfare();
    this.notice(`${HOME_ISLAND.name} is yours! Use the signpost to build on it.`, "bounty");
    return true;
  }

  canBuildHome(id: HomeBuildingId) {
    const s = this.sim.save;
    return s.home.owned && !s.home.built.includes(id) && s.gold >= HOME_BUILDINGS[id].cost;
  }

  buildHome(id: HomeBuildingId) {
    if (!this.canBuildHome(id)) return false;
    const s = this.sim.save;
    s.gold -= HOME_BUILDINGS[id].cost;
    s.home.built.push(id);
    this.afterPurchase();
    this.notice(`Built a ${HOME_BUILDINGS[id].name} on ${HOME_ISLAND.name}. ${HOME_BUILDINGS[id].effect}`, "gold");
    return true;
  }

  /** Take what the farm, mine and workshop have made. */
  collectHome() {
    const s = this.sim.save;
    const st = s.home.stock;
    const food = Math.floor(st.food);
    const iron = Math.floor(st.iron);
    const powder = Math.floor(st.powder);
    const wood = Math.floor(st.wood);
    if (!food && !iron && !powder && !wood) return false;
    for (let i = 0; i < food; i++) s.food.push({ food: i % 2 ? "fish" : "fruit", spoils: s.playTime + (i % 2 ? 15 : 8) * 60 });
    s.materials.iron += iron;
    s.materials.powder += powder;
    s.materials.wood += wood;
    st.food -= food;
    st.iron -= iron;
    st.powder -= powder;
    st.wood -= wood;
    this.afterPurchase();
    this.notice(`Collected ${[food && `${food} food`, iron && `${iron} iron`, powder && `${powder} gunpowder`, wood && `${wood} timber`].filter(Boolean).join(", ")}.`, "gold");
    return true;
  }

  /** Move gold into (positive) or out of (negative) your island's vault. */
  vaultMove(amount: number) {
    const s = this.sim.save;
    if (!s.home.built.includes("vault")) return;
    const n = amount > 0 ? Math.min(amount, s.gold) : -Math.min(-amount, s.home.vault);
    s.gold -= n;
    s.home.vault += n;
    this.afterPurchase();
  }

  // ---------------------------------------------------------------- bigger ships and crew

  /** The next size of ship the shipwright can build you (null once you have the biggest). */
  get nextShip() {
    return SHIP_TIERS[this.sim.save.shipTier] ?? null;
  }

  /** Every upgrade maxed for your ship's size, so the shipwright will build you the next one. */
  get shipMaxed() {
    return fullyUpgraded(this.sim.save.upgrades, this.sim.save.shipTier);
  }

  canBuyShip() {
    const n = this.nextShip;
    return !!n && this.shipMaxed && this.sim.save.gold >= n.cost;
  }

  /** Have the shipwright build you the next size of ship (your upgrades carry over). */
  buyShip() {
    const n = this.nextShip;
    if (!n || !this.canBuyShip()) return false;
    const s = this.sim.save;
    s.gold -= n.cost;
    s.shipTier = n.tier;
    this.sim.refreshPlayerStats();
    this.sim.repairPlayer();
    this.afterPurchase();
    this.audio.fanfare();
    this.notice(
      `Your new ${n.name} is ready! She needs ${n.crewMin} aboard to sail well and is at her best with ${n.crewFull} (you count). Hire crew at the Blackwater Cove tavern. Every upgrade can now go ${upgradeMax(UPGRADES[0], n.tier)} levels.`,
      "bounty",
    );
    return true;
  }

  /** The most sailors you can hire for your ship (she holds this many plus you). */
  get crewRoom() {
    return fleetRoom(this.sim.save.shipTier, this.sim.save.escorts);
  }

  // ---------------------------------------------------------------- your deck and your fleet

  /** Deck slots your ship has, and how many are used. */
  get deckSlots() {
    return { total: shipTier(this.sim.save.shipTier).slots, used: this.sim.save.structures.length };
  }

  canBuild(id: StructureId) {
    const s = this.sim.save;
    return !s.structures.includes(id) && this.deckSlots.used < this.deckSlots.total && s.gold >= STRUCTURES[id].cost;
  }

  /** Have the shipwright build something on your deck. */
  buildStructure(id: StructureId) {
    if (!this.canBuild(id)) return false;
    const s = this.sim.save;
    s.gold -= STRUCTURES[id].cost;
    s.structures.push(id);
    this.sim.refreshPlayerStats();
    this.afterPurchase();
    this.notice(`The shipwright builds a ${STRUCTURES[id].name} on your deck. ${STRUCTURES[id].effect}`, "gold");
    return true;
  }

  /** Take something off your deck to free its slot (you get half back). */
  scrapStructure(id: StructureId) {
    const s = this.sim.save;
    if (!s.structures.includes(id)) return false;
    s.structures = s.structures.filter((x) => x !== id);
    s.gold += Math.round(STRUCTURES[id].cost / 2);
    this.sim.refreshPlayerStats();
    this.afterPurchase();
    return true;
  }

  canBuyEscort() {
    return this.sim.save.escorts < MAX_ESCORTS && this.sim.save.gold >= ESCORT_COST;
  }

  /** Add an escort brig to your fleet (it needs crew to sail). */
  buyEscort() {
    if (!this.canBuyEscort()) return false;
    const s = this.sim.save;
    s.gold -= ESCORT_COST;
    s.escorts++;
    this.afterPurchase();
    this.notice(`An escort brig joins your fleet. Each holds ${ESCORT_CREW} sailors and needs at least 2 to sail: hire crew at the tavern.`, "gold");
    return true;
  }

  /** Sign sailors on at the tavern: up to `n`, as many as fit and you can pay for. Returns how many joined. */
  hireCrew(n = 1) {
    const s = this.sim.save;
    const cost = hireCost(s.shipTier);
    let hired = 0;
    while (hired < n && s.crew < this.crewRoom && s.gold >= cost) {
      s.gold -= cost;
      s.crew++;
      hired++;
    }
    if (!hired) return 0;
    this.sim.refreshPlayerStats();
    this.afterPurchase();
    const m = manning(s.shipTier, flagshipCrew(s.shipTier, s.crew));
    this.notice(`${hired === 1 ? "A sailor signs on" : `${hired} sailors sign on`}. ${m.people} aboard${m.short ? `: still short-handed (she needs ${shipTier(s.shipTier).crewMin})` : ""}.`, "gold");
    return hired;
  }

  // ---------------------------------------------------------------- VR boards: store price boards and your backpack

  /** What the price board says in the store you're standing in. */
  private storeRows(kind: ServiceKind): { title: string; subtitle: string; rows: PanelRow[] } {
    const s = this.sim.save;
    const leave: PanelRow = { text: "Leave", sub: "Back out through the door", color: "#86efac", act: () => this.sim.shore.leaveStore() };
    const t = shipTier(s.shipTier);
    const g = (n: number) => `${n.toLocaleString("en-US")} g`;
    if (kind === "shipwright") {
      const rows: PanelRow[] = UPGRADES.map((u) => {
        const lvl = s.upgrades[u.id];
        const max = upgradeMax(u, s.shipTier);
        const cost = upgradeCost(u, lvl);
        const maxed = lvl >= max;
        return { text: u.name, sub: `${u.description} · level ${lvl}/${max}`, right: maxed ? "MAX" : g(cost), disabled: maxed || s.gold < cost, act: () => this.buyUpgrade(u.id) };
      });
      const n = this.nextShip;
      if (n)
        rows.push({
          text: `Build a ${n.name}`,
          sub: this.shipMaxed ? `Bigger and tougher: needs ${n.crewMin} to ${n.crewFull} aboard` : "Max every upgrade first",
          right: g(n.cost),
          color: "#fcd34d",
          disabled: !this.canBuyShip(),
          act: () => this.buyShip(),
        });
      else rows.push({ text: "Your Man-o'-War is the biggest ship there is", color: "#a1a1aa" });
      const slots = this.deckSlots;
      for (const id of STRUCTURE_IDS) {
        const has = s.structures.includes(id);
        if (has) continue;
        rows.push({ text: `Build: ${STRUCTURES[id].name}`, sub: `${STRUCTURES[id].effect} (deck ${slots.used}/${slots.total})`, right: g(STRUCTURES[id].cost), disabled: !this.canBuild(id), act: () => this.buildStructure(id) });
      }
      rows.push({
        text: `Buy an escort brig (${s.escorts}/${MAX_ESCORTS})`,
        sub: `Sails with you and fights; holds ${ESCORT_CREW} more crew`,
        right: g(ESCORT_COST),
        disabled: !this.canBuyEscort(),
        act: () => this.buyEscort(),
      });
      rows.push(leave);
      return { title: "Shipwright", subtitle: `${s.gold.toLocaleString("en-US")} gold · your ${t.name}`, rows };
    }
    if (kind === "blacksmith") {
      const rows: PanelRow[] = RECIPES.map((r) => {
        const owned = s.weapons.includes(r.weapon);
        const mats = (Object.keys(r.materials) as MaterialId[]).map((m) => `${r.materials[m]} ${MATERIAL_NAMES[m].toLowerCase()}`).join(", ");
        return { text: `Forge a ${WEAPONS[r.weapon].name}`, sub: owned ? "You have one" : mats, right: owned ? "Owned" : g(r.gold), disabled: !this.canCraft(r.weapon), act: () => this.craft(r.weapon) };
      });
      rows.push({ text: `Make ${SHOT_RECIPE.rounds} shot`, sub: "1 iron and 2 gunpowder", right: `${s.ammo} shot`, disabled: !this.canMakeShot(), act: () => this.makeShot() });
      for (const id of ["bomb", "smoke"] as const) {
        const r = ITEMS[id].recipe!;
        rows.push({
          text: `Make a ${ITEMS[id].name}`,
          sub: (Object.keys(r) as MaterialId[]).map((k) => `${r[k]} ${MATERIAL_NAMES[k].toLowerCase()}`).join(", "),
          right: `have ${s.items[id]}`,
          disabled: !this.canMakeItem(id),
          act: () => this.makeItem(id),
        });
      }
      rows.push(leave);
      const m = s.materials;
      return { title: "Blacksmith", subtitle: `${s.gold.toLocaleString("en-US")} gold · timber ${m.wood} · iron ${m.iron} · gunpowder ${m.powder}`, rows };
    }
    if (kind === "shop") {
      const rows: PanelRow[] = [
        ...this.foodRows(FOOD_IDS),
        ...ITEM_IDS.map((id) => ({
          text: `Buy a ${ITEMS[id].name}`,
          sub: `have ${s.items[id]}`,
          right: g(ITEMS[id].price),
          disabled: s.gold < ITEMS[id].price,
          act: () => this.buyItem(id),
        })),
        leave,
      ];
      return { title: "General Store", subtitle: `${s.gold.toLocaleString("en-US")} gold · you're ${Math.round(s.hunger)}% full`, rows };
    }
    if (kind === "market") {
      const rows: PanelRow[] = s.heldFruits.map((f) => ({ text: `Sell the ${fruitInfo(f, s.trueName).name}`, right: g(FRUIT_SELL_PRICE), act: () => this.sellFruit(f) }));
      if (!rows.length) rows.push({ text: "Nothing the dealer wants", sub: `Spare Devil Fruits sell for ${FRUIT_SELL_PRICE} gold each`, color: "#a1a1aa" });
      rows.push(leave);
      return { title: "Black Market", subtitle: `${s.gold.toLocaleString("en-US")} gold · no questions asked`, rows };
    }
    // The tavern: hire crew.
    const cost = hireCost(s.shipTier);
    const room = this.crewRoom - s.crew;
    const m = manning(s.shipTier, flagshipCrew(s.shipTier, s.crew));
    const rows: PanelRow[] = [
      { text: `Aboard your ${t.name}: ${m.people}`, sub: `She needs ${t.crewMin}, best with ${t.crewFull} (you count)${m.short ? " · short-handed!" : ""}`, color: m.short ? "#fca5a5" : "#86efac" },
      { text: "Hire a sailor", sub: room > 0 ? `Room for ${room} more` : "No room: buy an escort brig or a bigger ship", right: g(cost), disabled: room <= 0 || s.gold < cost, act: () => this.hireCrew(1) },
      {
        text: "Hire a full crew",
        sub: room > 0 ? `${room} sailors` : "You have a full crew",
        right: g(cost * Math.max(1, room)),
        disabled: room <= 0 || s.gold < cost * room,
        act: () => this.hireCrew(room),
      },
      ...this.foodRows(["meat", "fish"]),
      leave,
    ];
    return { title: "The Rusty Anchor", subtitle: `${s.gold.toLocaleString("en-US")} gold · sailors looking for a ship`, rows };
  }

  /** Food for sale on a board. */
  private foodRows(ids: FoodId[]): PanelRow[] {
    const s = this.sim.save;
    return ids.map((id) => ({
      text: `Buy ${FOODS[id].name}`,
      sub: `fills ${FOODS[id].fill}% · fresh for ${FOODS[id].fresh} min`,
      right: `${FOODS[id].price} g`,
      disabled: s.gold < FOODS[id].price,
      act: () => this.buyFood(id),
    }));
  }

  /** What's in your backpack: weapons to take in hand, supplies, fruit to eat. */
  private packRows(): { title: string; subtitle: string; rows: PanelRow[] } {
    const s = this.sim.save;
    const held = this.sim.shore.hero?.weapon ?? s.equipped;
    const rows: PanelRow[] = [{ text: "Weapons (point and pull the trigger to take one)", header: true }];
    for (const w of ["fists", ...s.weapons] as WeaponId[]) {
      rows.push({ text: WEAPONS[w].name, right: w === held ? "In hand" : "", disabled: w === held, act: () => this.equip(w) });
    }
    rows.push({ text: "Supplies", header: true });
    const m = s.materials;
    rows.push({ text: `Timber ${m.wood} · Iron ${m.iron} · Gunpowder ${m.powder}`, right: `${s.ammo} shot` });
    if (this.canMakeShot()) rows.push({ text: `Make ${SHOT_RECIPE.rounds} shot`, sub: "1 iron and 2 gunpowder", right: "+5", act: () => this.makeShot() });
    for (const id of ITEM_IDS) {
      if (s.items[id] > 0) rows.push({ text: `Use a ${ITEMS[id].name}`, right: `${s.items[id]}`, act: () => this.useItem(id) });
    }
    if (s.food.length) {
      const off = s.food.filter((f) => f.spoils <= s.playTime).length;
      rows.push({
        text: `Eat (${Math.round(s.hunger)}% full)`,
        sub: `${s.food.length} food${off ? `, ${off} spoiled` : ""}: you eat the freshest`,
        act: () => this.eatFood(),
      });
    }
    const pts = this.skillPoints;
    if (pts > 0) {
      rows.push({ text: `Level ${levelFromXp(s.xp).level}: ${pts} skill point${pts === 1 ? "" : "s"}`, header: true });
      for (const k of SKILL_IDS) {
        rows.push({ text: `Train ${SKILLS[k].name}`, sub: SKILLS[k].per, right: `${s.skills[k]}/${SKILL_MAX}`, disabled: s.skills[k] >= SKILL_MAX, act: () => this.trainSkill(k) });
      }
    }
    if (s.vaultKeys.length) rows.push({ text: `Vault keys ${s.vaultKeys.length}/3`, color: "#fcd34d" });
    if (s.heldFruits.length || s.fruit) rows.push({ text: "Devil Fruits", header: true });
    if (s.fruit) rows.push({ text: `You ate the ${fruitInfo(s.fruit, s.trueName).name}`, color: "#e9d5ff" });
    for (const f of s.heldFruits) {
      rows.push({
        text: `Eat the ${fruitInfo(f, s.trueName).name}`,
        sub: s.fruit ? "A second fruit would kill you" : "You'll never swim again",
        disabled: !!s.fruit,
        act: () => this.eatFruit(f),
      });
    }
    return { title: "Backpack", subtitle: `${s.gold.toLocaleString("en-US")} gold · ${s.ammo} shot · ${shipTier(s.shipTier).name}`, rows };
  }

  /** Sail straight to an island. */
  cheatTravel(index: number) {
    const isl = ISLANDS[index];
    if (!isl) return;
    this.sim.sailTo(index);
    this.notice(`Cheat: you're off the coast of ${isl.name}.`, "info");
  }

  /** The islands you can sail to, for the cheat menu. */
  get islandList() {
    return ISLANDS.map((i) => ({ index: i.index, name: i.name, kind: i.kind }));
  }

  // ---------------------------------------------------------------- actions from menus

  buyUpgrade(id: UpgradeId) {
    const def = UPGRADES.find((u) => u.id === id)!;
    const level = this.sim.save.upgrades[id];
    if (level >= upgradeMax(def, this.sim.save.shipTier)) return false;
    const cost = upgradeCost(def, level);
    if (this.sim.save.gold < cost) return false;
    this.sim.save.gold -= cost;
    this.sim.save.upgrades[id] = level + 1;
    this.sim.refreshPlayerStats();
    this.sim.repairPlayer();
    this.afterPurchase();
    return true;
  }

  canCraft(weapon: WeaponId) {
    const r = RECIPES.find((x) => x.weapon === weapon);
    const s = this.sim.save;
    if (!r || s.weapons.includes(weapon) || s.gold < r.gold) return false;
    return (Object.keys(r.materials) as MaterialId[]).every((m) => s.materials[m] >= (r.materials[m] ?? 0));
  }

  craft(weapon: WeaponId) {
    if (!this.canCraft(weapon)) return false;
    const r = RECIPES.find((x) => x.weapon === weapon)!;
    const s = this.sim.save;
    s.gold -= r.gold;
    for (const m of Object.keys(r.materials) as MaterialId[]) s.materials[m] -= r.materials[m] ?? 0;
    s.weapons.push(weapon);
    this.sim.shore.equip(weapon);
    this.afterPurchase();
    this.notice(`Forged a ${WEAPONS[weapon].name}!`, "gold");
    return true;
  }

  equip(weapon: WeaponId) {
    this.sim.shore.equip(weapon);
    this.pushHud();
  }

  canMakeShot() {
    const m = this.sim.save.materials;
    return (Object.keys(SHOT_RECIPE.materials) as MaterialId[]).every((k) => m[k] >= (SHOT_RECIPE.materials[k] ?? 0));
  }

  /** Turn iron and gunpowder into lead shot for your guns. */
  makeShot() {
    if (!this.canMakeShot()) return false;
    const s = this.sim.save;
    for (const k of Object.keys(SHOT_RECIPE.materials) as MaterialId[]) s.materials[k] -= SHOT_RECIPE.materials[k] ?? 0;
    s.ammo += SHOT_RECIPE.rounds;
    this.afterPurchase();
    return true;
  }

  /** Eat a Devil Fruit you're carrying. A second fruit would kill you, so that's refused. */
  eatFruit(fruit: FruitId) {
    const s = this.sim.save;
    if (s.fruit || !s.heldFruits.includes(fruit)) return false;
    s.heldFruits = s.heldFruits.filter((f) => f !== fruit);
    s.fruit = fruit;
    this.sim.fruitCd = [0, 0, 0];
    this.sim.fruitMove = 0;
    this.audio.fanfare();
    const info = fruitInfo(fruit, s.trueName);
    this.notice(`You ate the ${info.name}! Press R to use ${info.power}. You can never swim again.`, "bounty");
    this.notice(`${fruit === "gomu" ? "Five" : "Three"} moves: press T to switch, R to use.`, "info");
    if (this.sim.canAwaken) this.notice("Its true power is yours: press V to awaken it.", "bounty");
    this.save();
    return true;
  }

  /** Sell a spare fruit to Blackwater Cove's black market. */
  sellFruit(fruit: FruitId) {
    const s = this.sim.save;
    if (!this.sim.inHaven || !s.heldFruits.includes(fruit)) return false;
    s.heldFruits = s.heldFruits.filter((f) => f !== fruit);
    s.gold += FRUIT_SELL_PRICE;
    this.afterPurchase();
    return true;
  }

  /** Drink a potion from your pack. */
  drinkPotion(id: PotionId) {
    const ok = this.sim.drinkPotion(id);
    if (ok) this.save();
    return ok;
  }

  /** Drink a mutagen: a permanent change. */
  drinkMutagen() {
    const m = this.sim.drinkMutagen();
    if (!m && this.sim.save.mutagens > 0) this.notice("Nothing left in you to change.", "info");
    return m;
  }

  buyPotion(id: PotionId) {
    const s = this.sim.save;
    if (s.gold < POTIONS[id].price) return false;
    s.gold -= POTIONS[id].price;
    s.potions[id]++;
    this.afterPurchase();
    return true;
  }

  buyMutagen() {
    const s = this.sim.save;
    if (s.gold < MUTAGEN_PRICE) return false;
    s.gold -= MUTAGEN_PRICE;
    s.mutagens++;
    this.afterPurchase();
    return true;
  }

  private afterPurchase() {
    this.save();
    this.audio.coin();
    this.pushHud();
  }

  respawn() {
    this.sim.respawnPlayer();
    this.sim.lastPvp = null;
    this.sails = 0;
    this.downReported = false;
    this.save();
    this.notice("Your crew dragged you back to Blackwater Cove. A quarter of your gold is gone.", "danger");
  }

  requestPointer() {
    this.audio.unlock();
    if (this.inputMode !== "mouse" || this.renderer.inVr || document.pointerLockElement === this.container) return;
    try {
      const r = this.container.requestPointerLock?.() as Promise<void> | undefined;
      r?.catch?.(() => {});
    } catch {
      // No mouse capture here (phones): the touch controls look around instead.
    }
  }

  private releasePointer() {
    if (document.pointerLockElement === this.container) document.exitPointerLock();
  }

  // ---------------------------------------------------------------- loop

  private frame = (now: number) => {
    const raw = Math.max(0, (now - this.last) / 1000);
    const dt = Math.min(0.1, raw);
    this.last = now;
    if (raw > 0) this.fps += (1 / raw - this.fps) * 0.05;
    this.pollPad(dt);
    this.pollVr(dt);
    this.updateHelm(dt);
    this.updateTutorial(dt);
    // Sailing with friends the sea never stops: menus just let go of the controls.
    const running = !this.paused || this.friends !== null;
    if (running) {
      this.syncFriends(now);
      this.acc += dt;
      let steps = 0;
      while (this.acc >= STEP && steps < 6) {
        this.acc -= STEP;
        steps++;
        this.applyControls();
        this.sim.step(STEP);
        this.consumeEvents();
        this.flushOutbox();
      }
      if (steps === 6) this.acc = 0;
      if (!this.paused) this.footsteps(dt);
      this.friendsTimer += dt;
      if (this.friends && this.friendsTimer >= 1 / CREW_STATE_HZ) {
        this.friendsTimer = 0;
        this.sendState();
        // Crew mode, captain: the world, for the crew to see.
        if (this.isCaptain && this.friends.mates.length > 1) {
          this.worldTimer = (this.worldTimer + 1) % 2;
          if (this.worldTimer === 0) this.friends.send({ t: "world", w: this.sim.worldSnap() });
        }
      }
    }
    const epoch = this.friends?.epoch;
    const dayTime = epoch != null ? (now - epoch) / 1000 : undefined;
    this.renderer.render(this.sim, this.cameraView(), running ? dt : 0, dayTime);
    this.vrHudTimer += dt;
    if (this.renderer.inVr && this.vrHudTimer > 0.2) {
      this.vrHudTimer = 0;
      this.drawVrHud();
      this.drawSeaMap(this.renderer.vrMap.canvas, 512, 1);
      this.renderer.vrMapDrawn();
    }
    this.drawMinimap();
    this.hudTimer += dt;
    if (this.hudTimer > 0.08) {
      this.hudTimer = 0;
      this.pushHud();
    }
    // Once a second, pick the music for what's going on.
    this.moodTimer += dt;
    if (this.moodTimer > 1) {
      this.moodTimer = 0;
      this.audio.setMood(this.pickMood());
      const done = this.sim.save.storyBeats;
      for (const b of STORY_BEATS) {
        if (done.includes(b.id) || !b.when(this)) continue;
        done.push(b.id);
        this.notice(`Bess: "${b.line}"`, "info");
        break;
      }
    }
    this.saveTimer += dt;
    if (this.saveTimer > 10) {
      this.saveTimer = 0;
      this.save();
    }
  };

  /** Map angle the camera looks along. */
  private get camYaw() {
    return this.walking ? this.footYaw : this.sim.player.heading + this.shipYaw;
  }

  /** On your feet: ashore, or walking your own deck. */
  private get walking() {
    return this.sim.mode === "foot" || this.sim.deck.walking;
  }

  /** F at sea: board a beaten ship, dive at a wreck, or leave the wheel (by the gangplank if you're docking). */
  private seaF() {
    const sim = this.sim;
    // Crew: the captain steers and docks; you're always on deck.
    if (sim.puppet) {
      if (!sim.deck.walker) sim.deck.leaveHelm();
      this.notice(`Captain ${this.mateName(this.friends?.host ?? null)} has the wheel. Man the guns at the rails (E), or walk down the gangplank when you're docked.`, "info");
      return;
    }
    if (sim.deck.walking) {
      sim.deck.takeHelm();
      return;
    }
    if (sim.boardShip()) this.sails = 0;
    else if (sim.shore.landingIsland()) {
      this.sails = 0;
      this.footYaw = this.camYaw;
      sim.deck.leaveHelm(true);
    } else if (sim.startDive()) this.sails = 0;
    else {
      this.footYaw = this.camYaw;
      sim.deck.leaveHelm();
    }
  }

  private cameraView(): CameraView {
    const s = Math.sin(this.shipYaw);
    this.aimSide = this.sim.mode === "ship" && !this.sim.deck.walking && Math.abs(s) > 0.45 ? (s > 0 ? 1 : -1) : null;
    return {
      yaw: this.camYaw,
      pitch: this.pitch,
      distance: this.walking ? this.footDistance : this.shipDistance,
      aimSide: this.aimSide,
      aiming: this.sim.mode === "foot" && (this.mouseRight || this.anyHeld("aim") || (WEAPONS[this.sim.save.equipped].kind === "gun" && this.mouseLeft)),
      firstPerson: this.firstPerson,
      vrYaw: (this.sim.mode === "ship" ? this.sim.player.heading : 0) + this.vrTurn,
      helm: {
        wheel: this.helmWheel,
        levers: this.leverAngle,
        buttons: ([-1, 1] as const).map((side, i) => ({ pushed: this.buttonPush[i], ready: this.sim.player.reload[side] <= 0 })),
      },
    };
  }

  private applyControls() {
    const k = this.keys;
    const inp = this.sim.input;
    inp.aimYaw = this.camYaw;
    if (this.sim.mode === "ship" && !this.sim.deck.walking) {
      let rudder = this.touchMove.x + this.padMove.x;
      if (this.keyHeld("left")) rudder -= 1;
      if (this.keyHeld("right")) rudder += 1;
      // In VR you steer with your hands on the wheel: it stays where you leave it.
      if (this.renderer.inVr) rudder = this.helmWheel / WHEEL_LOCK;
      inp.sails = this.sails;
      inp.rudder = Math.max(-1, Math.min(1, rudder));
      inp.moveX = inp.moveZ = 0;
    } else {
      let fwd = this.touchMove.y + this.padMove.y;
      let side = this.touchMove.x + this.padMove.x;
      if (this.keyHeld("forward")) fwd += 1;
      if (this.keyHeld("back")) fwd -= 1;
      if (this.keyHeld("left")) side -= 1;
      if (this.keyHeld("right")) side += 1;
      const c = Math.cos(this.footYaw);
      const s = Math.sin(this.footYaw);
      inp.climb = this.sim.deck.walker?.climbing ? fwd : 0;
      inp.moveX = c * fwd - s * side;
      inp.moveZ = s * fwd + c * side;
      const len = Math.hypot(inp.moveX, inp.moveZ);
      if (len > 1) {
        inp.moveX /= len;
        inp.moveZ /= len;
      }
      inp.sprint = this.keyHeld("sprint") || this.anyHeld("sprint");
      if (this.sim.mode === "ship") {
        // Walking the deck: nobody's on the wheel, so she holds her course under whatever sail she has.
        inp.sails = this.sails;
        inp.rudder = 0;
      } else {
        inp.attackHeld = this.mouseLeft || this.anyHeld("attack");
        inp.aiming = this.mouseRight || this.anyHeld("aim");
        if (inp.attackHeld) inp.attack = true;
      }
    }
    inp.interactHeld = (this.walking && this.keyHeld("interact")) || this.anyHeld("interact");
    void k;
    inp.firstPerson = this.firstPerson || this.renderer.inVr;
  }

  private anyHeld(b: keyof Held) {
    return this.touchHeld[b] || this.padHeld[b];
  }

  // ---------------------------------------------------------------- actions (keyboard, gamepad, touch, VR)

  /** Do one game action, the same way its key would. */
  press(a: Action) {
    if (this.paused && a !== "pause") return;
    const sim = this.sim;
    const foot = sim.mode === "foot";
    this.audio.unlock();
    switch (a) {
      case "power":
        sim.input.ability = true;
        break;
      case "switchMove":
        if (sim.save.fruit) sim.cycleMove();
        else this.press("weaponNext");
        break;
      case "bomb":
      case "tonic":
      case "smoke":
        this.useItem(a);
        break;
      case "eat":
        this.eatFood();
        break;
      case "map":
        this.releasePointer();
        this.cb.onMap();
        break;
      case "awaken":
        if (!sim.awaken() && sim.canAwaken && !sim.awakened) this.notice("The awakening is still resting.", "info");
        break;
      case "interact":
        if (sim.deck.walking) sim.deck.prompt()?.run();
        else sim.input.interact = true;
        break;
      case "board":
        if (foot) sim.shore.board();
        else this.seaF();
        break;
      case "inventory":
        this.releasePointer();
        this.tut.inventory = true;
        this.cb.onInventory();
        break;
      case "pause":
        this.cb.onPauseRequest();
        break;
      case "weaponNext":
      case "weaponPrev": {
        if (!foot) break;
        const owned = WEAPON_ORDER.filter((w) => w === "fists" || sim.save.weapons.includes(w));
        const step = a === "weaponNext" ? 1 : owned.length - 1;
        this.equip(owned[(owned.indexOf(sim.save.equipped) + step) % owned.length]);
        break;
      }
      case "fireLook":
        if (!foot && this.aimSide !== null) sim.input.fire = this.aimSide;
        break;
      case "firePort":
        if (!foot) {
          sim.input.fire = -1;
          this.buttonPush[0] = 1;
        }
        break;
      case "fireStarboard":
        if (!foot) {
          sim.input.fire = 1;
          this.buttonPush[1] = 1;
        }
        break;
      case "sailsUp":
        if (!foot) this.sails = Math.min(3, this.sails + 1);
        break;
      case "sailsDown":
        if (!foot) this.sails = Math.max(0, this.sails - 1);
        break;
      case "view":
        this.toggleView();
        break;
    }
  }

  /** P: first person or the camera behind you. */
  toggleView() {
    this.firstPerson = !this.firstPerson;
    this.pitch = this.firstPerson ? Math.min(this.pitch, 0.5) : Math.max(0.1, this.pitch);
    try {
      localStorage.setItem(VIEW_KEY, this.firstPerson ? "first" : "third");
    } catch {
      // Not saved.
    }
    this.notice(this.firstPerson ? "First person." : "Third person.", "info");
    this.pushHud();
  }

  /** Turn the view by an amount (mouse, touch drag or stick). */
  look(dx: number, dy: number) {
    dx *= this.settings.sensitivity;
    dy *= this.settings.sensitivity * (this.settings.invertY ? -1 : 1);
    if (this.walking) this.footYaw += dx;
    else {
      this.shipYaw += dx;
      while (this.shipYaw > Math.PI) this.shipYaw -= Math.PI * 2;
      while (this.shipYaw < -Math.PI) this.shipYaw += Math.PI * 2;
    }
    const lo = this.firstPerson ? -1.2 : -0.15;
    this.pitch = Math.max(lo, Math.min(this.firstPerson ? 1.3 : 1.25, this.pitch + dy));
  }

  // ---------------------------------------------------------------- touch

  /** Phones and tablets: the on-screen controls call these. */
  useTouch() {
    if (this.inputMode !== "touch") {
      this.inputMode = "touch";
      this.pushHud();
    }
  }
  setTouchMove(x: number, y: number) {
    this.useTouch();
    this.touchMove = { x, y };
  }
  setTouchHeld(b: keyof Held, on: boolean) {
    this.useTouch();
    this.touchHeld[b] = on;
    if (b === "attack" && on && this.sim.mode === "ship") this.press("fireLook");
  }
  touchLook(dxPixels: number, dyPixels: number) {
    this.useTouch();
    if (!this.paused) this.look(dxPixels * 0.006, dyPixels * 0.006);
  }

  // ---------------------------------------------------------------- gamepad

  /**
   * An Xbox / PlayStation style controller. Left stick moves (or steers, and
   * pushes the sails up and down), right stick looks. RT attacks or fires the
   * side you're looking at, LT aims. A: use / hold to rob. B: go ashore or
   * board. X: Devil Fruit power. Y: switch Stretch move. LB / RB: switch
   * weapon (fire port / starboard at sea). D-pad left: awaken. Left stick
   * click: sprint. Right stick click: first / third person. Start: pause.
   * Back / View: inventory.
   */
  private pollPad(dt: number) {
    const pad = connectedPad();
    if (!pad) {
      this.padPrev = [];
      this.padMove = { x: 0, y: 0 };
      this.padHeld = { ...NO_HELD };
      return;
    }
    const down = (i: number) => padDown(pad, i);
    const pressed = (i: number) => down(i) && !this.padPrev[i];
    const dz = (v: number) => (Math.abs(v) < 0.18 ? 0 : (v - Math.sign(v) * 0.18) / 0.82);
    const lx = dz(pad.axes[0] ?? 0);
    const ly = dz(pad.axes[1] ?? 0);
    const rx = dz(pad.axes[2] ?? 0);
    const ry = dz(pad.axes[3] ?? 0);
    const any = pad.buttons.some((b) => b.pressed) || Math.abs(lx) + Math.abs(ly) + Math.abs(rx) + Math.abs(ry) > 0;
    if (any && this.inputMode !== "pad" && !this.renderer.inVr) {
      this.inputMode = "pad";
      this.pushHud();
    }
    if (pressed(9)) this.press("pause");
    if (this.paused) {
      // Menus are driven by the site's own controller navigation.
      this.padPrev = pad.buttons.map((b) => b.pressed || b.value > 0.4);
      this.padHeld = { ...NO_HELD };
      this.padMove = { x: 0, y: 0 };
      return;
    }
    const foot = this.sim.mode === "foot";
    if (foot) {
      this.padMove = { x: lx, y: -ly };
      if (pressed(10)) this.padSprint = !this.padSprint;
      if (Math.hypot(lx, ly) < 0.2) this.padSprint = false;
    } else {
      this.padMove = { x: lx, y: 0 };
      this.padSprint = false;
      // Push the stick up or down to raise or lower the sails one step.
      const stepY = ly < -0.7 ? -1 : ly > 0.7 ? 1 : 0;
      if (stepY !== this.padStickY && stepY !== 0) this.press(stepY < 0 ? "sailsUp" : "sailsDown");
      this.padStickY = stepY;
    }
    this.padHeld = { attack: foot && down(7), aim: foot && down(6), interact: foot && down(0), sprint: this.padSprint };
    if (!this.paused && (rx || ry)) this.look(rx * STICK_LOOK * dt, ry * STICK_LOOK * 0.7 * dt);
    if (pressed(0)) this.press("interact");
    if (pressed(1)) this.press("board");
    if (pressed(2)) this.press("power");
    if (pressed(3)) this.press("switchMove");
    if (pressed(14)) this.press("awaken");
    if (pressed(11)) this.press("view");
    if (pressed(8)) this.press("inventory");
    if (foot) {
      // D-pad: up drinks a tonic, down throws a bomb, right eats.
      if (pressed(12)) this.press("tonic");
      if (pressed(13)) this.press("bomb");
      if (pressed(15)) this.press("eat");
      if (pressed(4)) this.press("weaponPrev");
      if (pressed(5)) this.press("weaponNext");
    } else {
      if (pressed(12)) this.press("sailsUp");
      if (pressed(13)) this.press("sailsDown");
      if (pressed(15)) this.press("eat");
      if (pressed(7)) this.press("fireLook");
      if (pressed(4)) this.press("firePort");
      if (pressed(5)) this.press("fireStarboard");
    }
    this.padPrev = pad.buttons.map((b) => b.pressed || b.value > 0.4);
  }

  // ---------------------------------------------------------------- VR

  /** Whether this browser can show the game in a VR headset. */
  static async vrAvailable() {
    try {
      return !!navigator.xr && (await navigator.xr.isSessionSupported("immersive-vr"));
    } catch {
      return false;
    }
  }

  get inVr() {
    return this.renderer.inVr;
  }

  /** Put on the headset. Must be called from a click or tap. */
  async enterVr() {
    if (!navigator.xr || this.renderer.inVr) return false;
    try {
      const session = await navigator.xr.requestSession("immersive-vr", { optionalFeatures: ["local-floor", "bounded-floor"] });
      session.addEventListener("end", () => {
        this.renderer.vrEnded();
        this.inputMode = "mouse";
        this.vrPrev = { left: [], right: [] };
        this.pushHud();
      });
      await this.renderer.startVr(session);
      this.audio.unlock();
      this.releasePointer();
      this.inputMode = "vr";
      this.vrTurn = this.sim.mode === "foot" ? this.footYaw : 0;
      this.notice("VR: at the helm, grab the wheel with a grip and turn it, squeeze the sail levers by its left handles, and poke the PORT / STARBOARD cannon buttons by its right handles. On foot: swing your weapon for real, left stick walks, right stick turns. Your map is on your left arm; reach over your shoulder and squeeze to grab your backpack. A boards, B uses your fruit, ☰ pauses.", "info");
      this.pushHud();
      return true;
    } catch {
      this.notice("Couldn't start VR on this device.", "danger");
      return false;
    }
  }

  exitVr() {
    this.renderer.endVr();
  }

  /**
   * VR hands (Meta Quest and similar). Left stick: walk (or steer, and push
   * up / down for the sails). Right stick: snap turn. Right trigger: attack
   * (or fire the side you face). Left trigger: aim. Right grip: hold to use
   * or rob. Left grip: sprint. A: go ashore / board. B: Devil Fruit power.
   * X: switch Stretch move (or weapon). Y: awaken. ☰: pause.
   */
  private pollVr(dt = 1 / 72) {
    if (!this.renderer.inVr) {
      this.renderer.setVrComfort(0, null);
      return;
    }
    const L = this.renderer.vrHand("left");
    const R = this.renderer.vrHand("right");
    const head = this.renderer.vrHeadYaw() ?? this.footYaw;
    // Look where your head looks; aim where your right hand points.
    if (this.walking) this.footYaw = head;
    else {
      let rel = head - this.sim.player.heading;
      while (rel > Math.PI) rel -= Math.PI * 2;
      while (rel < -Math.PI) rel += Math.PI * 2;
      this.shipYaw = rel;
    }
    const lb = L.gamepad?.buttons ?? [];
    const rb = R.gamepad?.buttons ?? [];
    const on = (b: readonly GamepadButton[], i: number) => !!b[i] && (b[i].pressed || b[i].value > 0.5);
    const was = (hand: "left" | "right", i: number) => !!this.vrPrev[hand][i];
    const pressed = (hand: "left" | "right", i: number) => on(hand === "left" ? lb : rb, i) && !was(hand, i);
    const lax = L.gamepad?.axes ?? [];
    const rax = R.gamepad?.axes ?? [];
    const dz = (v: number | undefined) => (!v || Math.abs(v) < 0.2 ? 0 : v);
    const lx = dz(lax[2]);
    const ly = dz(lax[3]);
    const rx = dz(rax[2]);
    // Turning: snap (30 degrees a flick) or smooth, as set in Settings.
    let turning = 0;
    if (this.settings.vrTurn === "smooth") {
      if (rx) {
        this.vrTurn += rx * 2.2 * dt;
        turning = Math.abs(rx);
      }
    } else if (Math.abs(rx) > 0.7 && !this.vrSnapped) {
      this.vrTurn += Math.sign(rx) * (Math.PI / 6);
      this.vrSnapped = true;
    } else if (Math.abs(rx) < 0.3) this.vrSnapped = false;
    // The spyglass: click the right stick to put it to your eye (in your left hand), again to put it away.
    if (pressed("right", 3)) {
      this.spyglass = !this.spyglass;
      this.renderer.vrBuzz("left", 0.3, 30);
    }
    this.renderer.showSpyglass(this.spyglass);
    let teleportAt: { x: number; y: number; z: number } | null = null;
    const menu = lb.slice(6).some((b) => b.pressed);
    if (menu && !this.vrPrev.left.slice(6).some(Boolean)) {
      this.exitVr();
      this.press("pause");
    }
    if (!this.paused) {
      const foot = this.walking;
      const deck = this.sim.deck;
      // Your backpack: reach back over your shoulder and squeeze a grip to pull it out; let go to put it away.
      for (const hand of ["left", "right"] as const) {
        if (!this.packHand && pressed(hand, 1) && this.renderer.vrHandAtBack(hand)) {
          this.packHand = hand;
          this.renderer.vrBuzz(hand, 0.5, 40);
          this.audio.coin();
        }
      }
      if (this.packHand && !on(this.packHand === "left" ? lb : rb, 1)) this.packHand = null;
      this.renderer.holdBackpack(this.packHand);
      if (this.packHand) {
        const p = this.packRows();
        this.renderer.packPanel.set(p.title, p.subtitle, p.rows);
      }
      const inside = foot ? this.sim.shore.inside : null;
      const board = this.renderer.storePanel;
      if (inside && board) {
        const p = this.storeRows(inside.kind);
        board.set(p.title, p.subtitle, p.rows);
      }
      // Point at a row (on the store's board or in your backpack) and pull the trigger.
      const pointer = this.packHand === "right" ? "left" : "right";
      const pointed = this.renderer.vrPointAt(pointer);
      if (pointed && pressed(pointer, 0)) {
        pointed.panel.rows[pointed.row]?.act?.();
        this.renderer.vrBuzz(pointer, 0.5, 30);
      }
      const rightBusy = (pointer === "right" && !!pointed) || this.packHand === "right" || !!inside;
      const leftBusy = (pointer === "left" && !!pointed) || this.packHand === "left";
      if (foot) {
        // Walk relative to where you're looking (or, teleporting, push the stick forward to aim and let go to jump there).
        this.padMove = { x: lx, y: -ly };
        if (this.settings.vrMove === "teleport") {
          this.padMove = { x: 0, y: 0 };
          const me = this.sim.mode === "foot" ? this.sim.shore.hero : null;
          const from = me ?? deck.walkerWorld();
          if (from && ly < -0.6) {
            const reach = 25 + 45 * Math.min(1, -ly);
            this.vrAim = { x: from.x + Math.cos(head) * reach, z: from.z + Math.sin(head) * reach };
          } else if (this.vrAim && ly > -0.3) {
            this.teleport(this.vrAim.x, this.vrAim.z);
            this.vrAim = null;
            this.renderer.vrBuzz("left", 0.3, 40);
          }
          if (this.vrAim) teleportAt = { ...this.vrAim, y: (this.sim.mode === "foot" ? groundHeight(this.vrAim.x, this.vrAim.z) : null) ?? (me?.y ?? 0) };
        }
        const moving = Math.hypot(this.padMove.x, this.padMove.y);
        // Climbing the rigging: grab it with a grip near the main mast, then pull yourself up hand over hand (or use the stick).
        if (deck.walker && this.sim.mode === "ship") {
          for (const hand of ["left", "right"] as const) {
            const at = this.renderer.vrHandOnShip(hand, this.sim);
            const held = on(hand === "left" ? lb : rb, 1);
            const mast = deck.layout().mast;
            if (at && held && Math.hypot(at.x - mast.x, at.z) < 12) {
              if (!deck.walker.climbing) {
                deck.startClimb();
                this.renderer.vrBuzz(hand, 0.4, 40);
              }
              const prev = this.vrClimbHand[hand];
              if (prev !== null) deck.climbBy(prev - at.y);
              this.vrClimbHand[hand] = at.y;
            } else this.vrClimbHand[hand] = null;
          }
          if (deck.walker.climbing) {
            this.sim.input.climb = -ly;
            this.padMove = { x: 0, y: 0 };
          }
          // Fire a cannon by hand: reach over a rail on the main deck and pull the trigger (the lanyard).
          const at = this.renderer.vrHandOnShip("right", this.sim);
          if (at && pressed("right", 0) && !deck.walker.climbing) {
            const l = deck.layout();
            if (Math.abs(at.z) > deck.halfWidth(at.x) * 0.6 && at.x > l.castle && at.x < l.L * 0.38 && at.y < l.deck + 22) {
              const side = at.z > 0 ? 1 : -1;
              if (this.sim.player.reload[side] <= 0) {
                if (this.sim.orderFire) this.sim.orderFire(side);
                else this.sim.input.fire = side;
                this.renderer.vrBuzz("right", 1, 160);
                this.renderer.vrBuzz("left", 0.6, 120);
              } else this.renderer.vrBuzz("right", 0.1, 20);
            }
          }
        }
        // Comfort: darken the edges while you move or turn.
        this.renderer.setVrComfort(this.settings.vrVignette ? Math.min(1, moving + turning) : 0, teleportAt);
        this.padHeld = {
          attack: on(rb, 0) && !rightBusy,
          aim: on(lb, 0) && !leftBusy,
          interact: on(rb, 1) && this.packHand !== "right",
          sprint: on(lb, 1) && this.packHand !== "left",
        };
        if ((on(rb, 0) && !rightBusy) || (on(lb, 0) && !leftBusy)) this.footYaw = R.yaw;
        // Swing your sword (or fist) for real: a full swing smashes a supply crate open or hits anyone in reach.
        const tip = this.renderer.vrTip;
        if (tip && !inside && this.packHand !== "right") {
          const need = this.sim.shore.hero?.weapon === "fists" ? VR_SWING.fist : VR_SWING.blade;
          if (!this.swingArmed && tip.speed < VR_SWING.rearm) this.swingArmed = true;
          if (this.swingArmed && tip.speed > need.speed && tip.arc > need.arc && tip.chord > need.chord) {
            this.swingArmed = false;
            const hit = this.sim.shore.swingAt(tip.pos.x, tip.pos.y, tip.pos.z);
            if (hit === "crate") this.renderer.vrBuzz("right", 1, 90);
            else if (hit === "hit") this.renderer.vrBuzz("right", 0.8, 70);
            else if (hit === "miss") this.renderer.vrBuzz("right", 0.15, 20);
          }
        }
      } else {
        // At the helm you steer with the wheel and set sail with the levers: grab them with a grip.
        this.padMove = { x: 0, y: 0 };
        this.padHeld = { ...NO_HELD };
        this.vrHelm(on(lb, 1) && this.packHand !== "left", on(rb, 1) && this.packHand !== "right");
        if (pressed("right", 0) && !rightBusy) this.press("fireLook");
        this.renderer.setVrComfort(this.settings.vrVignette ? Math.min(1, turning) : 0, null);
      }
      // The sea under you: a low rumble in rough weather.
      this.vrRumble -= dt;
      if (this.vrRumble <= 0 && this.sim.mode === "ship") {
        this.vrRumble = 0.6;
        const rough = Math.max(0, waveState.scale - 1.2);
        if (rough > 0.05) for (const h of ["left", "right"] as const) this.renderer.vrBuzz(h, Math.min(0.5, rough * 0.25), 120);
      }
      if (pressed("right", 1) && foot && this.packHand !== "right" && !deck.walker?.climbing) this.press("interact");
      if (pressed("right", 4)) this.press("board");
      if (pressed("right", 5)) this.press("power");
      if (pressed("left", 4)) this.press("switchMove");
      if (pressed("left", 5)) this.press("awaken");
      if (pressed("left", 3)) this.press("inventory");
    }
    this.vrPrev = { left: lb.map((b) => b.pressed || b.value > 0.5), right: rb.map((b) => b.pressed || b.value > 0.5) };
  }

  // ---------------------------------------------------------------- the helm (wheel and sail levers)

  /** Keep the wheel and levers in step with how you're sailing (unless a VR hand is holding them). */
  private updateHelm(dt: number) {
    for (let i = 0; i < 2; i++) this.buttonPush[i] = Math.max(0, this.buttonPush[i] - dt * 4);
    const vr = this.renderer.inVr && this.sim.mode === "ship";
    if (!vr) {
      // The wheel turns as you steer, and spins back when you let go.
      const want = this.sim.player.rudder * WHEEL_LOCK;
      const step = 5 * dt;
      this.helmWheel += Math.max(-step, Math.min(step, want - this.helmWheel));
      this.vrGrab = { left: null, right: null };
    }
    const count = this.leverOut.filter(Boolean).length;
    // Sails changed some other way (keys, a menu, going ashore): the levers follow.
    if (count !== this.sails) this.leverOut = [0, 1, 2].map((i) => i < this.sails);
    for (let i = 0; i < 3; i++) {
      const held = this.vrGrab.left?.kind === "lever" && this.vrGrab.left.i === i || (this.vrGrab.right?.kind === "lever" && this.vrGrab.right.i === i);
      if (held) continue;
      const want = this.leverOut[i] ? LEVER_OUT : LEVER_IN;
      this.leverAngle[i] += (want - this.leverAngle[i]) * Math.min(1, dt * 10);
    }
  }

  /**
   * VR at the helm: squeeze a grip near the wheel's rim to take hold, turn it
   * like a real wheel, and let go: it stays put. Squeeze near a lever's knob
   * and pull it toward you to let out a set of sails (push it away to take
   * them in). Each lever pulled out is one more set of sails.
   */
  private vrHelm(leftSqueeze: boolean, rightSqueeze: boolean) {
    const lay = helmLayout(this.sim.player.cls);
    for (const hand of ["left", "right"] as const) {
      const squeeze = hand === "left" ? leftSqueeze : rightSqueeze;
      const fresh = squeeze && !this.vrSqueeze[hand];
      this.vrSqueeze[hand] = squeeze;
      const pos = this.renderer.vrHandOnShip(hand, this.sim);
      let g = this.vrGrab[hand];
      // Cannon buttons: poke one with your hand, or squeeze a grip right next to it.
      if (pos && !g) {
        lay.buttons.forEach((b, i) => {
          const d = pos.distanceTo(b);
          const touching = d < 1.6;
          if ((touching && !this.buttonTouch[hand][i]) || (fresh && d < 2.6)) this.pressCannonButton(i, hand);
          this.buttonTouch[hand][i] = touching;
        });
        if (fresh && lay.buttons.some((b) => pos.distanceTo(b) < 2.6)) continue;
      }
      if (!squeeze || !pos) {
        if (g?.kind === "lever") {
          // Let go: it snaps to whichever end it's nearer. A quick squeeze without pulling just flips it.
          const moved = Math.abs(this.leverAngle[g.i] - g.start) > 0.15;
          if (!moved) this.leverAngle[g.i] = g.start > 0 ? LEVER_IN : LEVER_OUT;
          this.leverOut[g.i] = this.leverAngle[g.i] > 0;
          this.sails = this.leverOut.filter(Boolean).length;
          this.renderer.vrBuzz(hand, 0.4, 30);
        }
        this.vrGrab[hand] = null;
        continue;
      }
      const toWheel = pos.clone().sub(lay.wheel);
      const wheelAngle = Math.atan2(toWheel.z, toWheel.y);
      if (!g) {
        if (!fresh) continue;
        const radial = Math.hypot(toWheel.y, toWheel.z);
        // The nearest lever knob within reach wins; otherwise the wheel's rim (or a spoke handle).
        let best = 3;
        lay.levers.forEach((pivot, i) => {
          const a = this.leverAngle[i];
          const knob = pivot.clone().add(new THREE.Vector3(-Math.sin(a), Math.cos(a), 0).multiplyScalar(LEVER_LENGTH));
          const d = knob.distanceTo(pos);
          if (d < best) {
            best = d;
            g = { kind: "lever", i, start: this.leverAngle[i] };
          }
        });
        if (!g && Math.abs(toWheel.x) < 3 && radial > lay.wheelRadius - 2.5 && radial < lay.wheelRadius + 3) g = { kind: "wheel", last: wheelAngle };
        if (!g) continue;
        this.vrGrab[hand] = g;
        this.renderer.vrBuzz(hand, 0.6, 40);
      }
      if (g.kind === "wheel") {
        let da = wheelAngle - g.last;
        while (da > Math.PI) da -= Math.PI * 2;
        while (da < -Math.PI) da += Math.PI * 2;
        const before = this.helmWheel;
        this.helmWheel = Math.max(-WHEEL_LOCK, Math.min(WHEEL_LOCK, this.helmWheel + da));
        g.last = wheelAngle;
        // A click every eighth of a turn, and a thump at hard over.
        const notch = (a: number) => Math.round(a / (Math.PI / 4));
        if (notch(before) !== notch(this.helmWheel)) this.renderer.vrBuzz(hand, 0.25, 15);
        if (Math.abs(this.helmWheel) === WHEEL_LOCK && Math.abs(before) !== WHEEL_LOCK) this.renderer.vrBuzz(hand, 0.9, 60);
      } else {
        const pivot = lay.levers[g.i];
        const d = pos.clone().sub(pivot);
        const a = Math.max(LEVER_IN, Math.min(LEVER_OUT, Math.atan2(-d.x, Math.max(0.5, d.y))));
        const was = this.leverAngle[g.i] > 0;
        this.leverAngle[g.i] = a;
        // Sails go out (or in) as soon as the lever passes the middle.
        if (a > 0 !== was) {
          this.leverOut[g.i] = a > 0;
          this.sails = this.leverOut.filter(Boolean).length;
          this.renderer.vrBuzz(hand, 0.7, 50);
        }
      }
    }
  }

  /** Fire a broadside from the helm's cannon buttons (0: port, 1: starboard). */
  private pressCannonButton(i: number, hand: "left" | "right") {
    this.buttonPush[i] = 1;
    this.press(i === 0 ? "firePort" : "fireStarboard");
    this.renderer.vrBuzz(hand, 0.8, 60);
  }

  /** The wrist screen in VR. */
  private drawVrHud() {
    const h = this.lastHud;
    if (!h) return;
    const lines: { text: string; color?: string; size?: number }[] = [];
    lines.push({ text: `Captain ${h.captain} · ${h.rankTitle}`, color: "#fca5a5", size: 26 });
    lines.push({ text: `Bounty ${shortBerries(h.bounty)} · ${h.gold.toLocaleString("en-US")} gold`, color: "#fcd34d" });
    lines.push({ text: h.mode === "foot" ? `Health ${h.heroHp}/${h.heroMaxHp}` : `Hull ${h.hp}/${h.maxHp} · sails ${h.sails}/3`, color: "#86efac" });
    lines.push({ text: `${h.ship.name} · ${h.ship.people}/${h.ship.full} aboard${h.ship.short ? " · short-handed" : ""}`, color: h.ship.short ? "#fca5a5" : "#a1a1aa", size: 24 });
    lines.push({ text: h.stars > 0 ? `Wanted ${"★".repeat(h.stars)}` : "Not wanted", color: h.stars > 0 ? "#f87171" : "#a1a1aa" });
    if (h.fruit) lines.push({ text: `${h.fruit.power}${h.fruit.ready >= 0.999 ? " · ready" : ""}`, color: h.fruit.ready >= 0.999 ? "#e9d5ff" : "#71717a", size: 26 });
    if (h.prompt) lines.push({ text: `${h.prompt.label}${h.prompt.progress > 0 ? ` ${Math.round(h.prompt.progress * 100)}%` : ""}`, color: "#ffffff", size: 24 });
    else if (h.landing) lines.push({ text: `A: dock at ${h.landing}`, color: "#ffffff", size: 24 });
    if (h.tutorial) lines.push({ text: `Tutorial: ${h.tutorial.text}`, color: "#fcd34d", size: 20 });
    if (this.lastNotice) lines.push({ text: this.lastNotice, color: "#d4d4d8", size: 20 });
    this.renderer.drawVrHud(lines);
  }

  private footsteps(dt: number) {
    const h = this.sim.shore.hero;
    if (this.sim.mode !== "foot" || !h || !h.moving || h.dead >= 0) return;
    this.stepTimer += dt;
    const every = h.swimming ? 0.6 : this.sim.input.sprint ? 0.27 : 0.38;
    if (this.stepTimer > every) {
      this.stepTimer = 0;
      if (h.swimming) this.audio.splash(0.25);
      else this.audio.step();
    }
  }

  private consumeEvents() {
    const sim = this.sim;
    const events = sim.events;
    sim.events = [];
    this.renderer.handleEvents(events, sim);
    for (const e of events) {
      this.react(e);
      if (e.k === "power" && !e.remote) {
        sim.outbox.push({ k: "fx", fx: { k: "power", fruit: e.fruit, x: e.x, z: e.z, tx: e.tx, tz: e.tz, sea: !!e.atSea, move: e.move, awake: e.awake } });
      }
    }
  }

  // ---------------------------------------------------------------- friends (multiplayer)

  /** Send what you did this step to your friends (hits on the same captain are added up). */
  private flushOutbox() {
    const out = this.sim.outbox;
    if (!out.length) return;
    this.sim.outbox = [];
    const link = this.friends;
    if (!link) return;
    const hits = new Map<string, { to: string; dmg: number; foot: boolean; fire: boolean }>();
    for (const o of out) {
      if (o.k === "fx") {
        link.send({ t: "fx", fx: o.fx });
        continue;
      }
      const key = `${o.to}:${o.foot}`;
      const h = hits.get(key);
      if (h) {
        h.dmg += o.dmg;
        h.fire ||= o.fire;
      } else hits.set(key, { ...o });
    }
    for (const h of hits.values()) link.send({ t: "hit", to: h.to, dmg: Math.round(h.dmg * 10) / 10, foot: h.foot, fire: h.fire });
  }

  private sendState() {
    const sim = this.sim;
    const p = sim.player;
    const onDeck = sim.mode === "ship" ? sim.deck.walker : null;
    const deckAt = onDeck ? sim.deck.walkerWorld() : null;
    const pl = sim.deck.plank;
    const deckY = onDeck ? (onDeck.plank !== null && pl ? onDeck.y + (pl.land.y - onDeck.y) * onDeck.plank : onDeck.y + (onDeck.climb ?? 0)) : 0;
    const h =
      sim.mode === "foot"
        ? sim.shore.hero
        : onDeck && deckAt
          ? { x: deckAt.x, y: deckY, z: deckAt.z, heading: p.heading + onDeck.heading, weapon: sim.save.equipped, moving: onDeck.moving, swimming: false, dead: -1, hp: 100, maxHp: 100 }
          : null;
    const r = (n: number) => Math.round(n * 10) / 10;
    const a = (n: number) => Math.round(n * 1000) / 1000;
    this.friends?.send({
      t: "state",
      s: {
        ship: {
          x: r(p.x),
          z: r(p.z),
          h: a(p.heading),
          spd: r(p.speed),
          thr: a(p.throttle),
          rud: a(p.rudder),
          hp: Math.max(0, Math.ceil(p.hp)),
          max: Math.round(p.stats.hull),
          guns: p.stats.cannonsPerSide,
          sink: p.sinking < 0 ? -1 : r(p.sinking),
          tier: sim.save.shipTier,
        },
        hero: h
          ? {
              x: r(h.x),
              y: r(h.y),
              z: r(h.z),
              h: a(h.heading),
              w: h.weapon,
              mv: h.moving,
              swim: h.swimming,
              dead: h.dead < 0 ? -1 : r(h.dead),
              hp: Math.max(0, Math.ceil(h.hp)),
              max: h.maxHp,
            }
          : null,
        bounty: sim.save.bounty,
        stars: sim.stars,
        hidden: sim.hidden,
      },
    });
  }

  /** Put friends' ships and pirates where they are, and act on what they've sent. */
  private syncFriends(now: number) {
    const link = this.friends;
    if (!link) return;
    for (const m of link.inbox.splice(0)) this.onFriends(m);
    const sim = this.sim;
    // Crew mode: joining as crew turns your game into a mirror of the captain's; the captain leaving turns it back.
    if (this.isCrew && !sim.puppet) {
      sim.becomePuppet(link.host!);
      sim.orderFire = (side) => {
        link.send({ t: "order", o: { k: "fire", side } });
        this.notice(`"Fire the ${side > 0 ? "starboard" : "port"} guns!"`, "info");
      };
      this.notice(`You're crew aboard Captain ${this.mateName(link.host)}'s ship. They steer; you man the guns at the rails (E), fight ashore, and share every prize.`, "info");
    } else if (sim.puppet && !this.isCrew) {
      sim.stopPuppet();
      sim.orderFire = null;
      sim.deck.clear();
      this.notice("The captain has left the sea. You're sailing your own ship again.", "danger");
    }
    sim.shareWorld = this.isCaptain;
    sim.noPvp = link.mode === "crew";
    if (sim.puppet && link.world) sim.applyWorld(link.world);
    // As crew you're always on deck (or ashore): never at the wheel.
    if (sim.puppet && sim.mode === "ship" && !sim.deck.walker && sim.player.sinking < 0) sim.deck.leaveHelm();
    // The captain's deck: each friend aboard takes an AI crewmate's place.
    sim.humanCrew = link.mode === "crew" ? Math.max(0, link.mates.length - 1) : 0;
    const here = new Set<string>();
    for (const m of link.others(now)) {
      if (!m.state) continue;
      here.add(m.id);
      const label = `${m.name} · ${shortBerries(m.state.bounty)}`;
      if (link.mode === "crew") {
        // Nobody has a ship of their own: the captain's is yours (crew side), and the crew walk its deck.
        if (sim.puppet && m.id === link.host) sim.applyHostShip(m.state.ship);
        if (m.state.hero) sim.shore.placeRemote(m.id, label, m.state.hero);
        else sim.shore.removeRemote(m.id);
        continue;
      }
      sim.placeRemoteShip(m.id, label, m.state.ship, m.state.hidden);
      const me = sim.mode === "foot" && sim.shore.hero ? sim.shore.hero : sim.player;
      const them = m.state.hero ?? m.state.ship;
      this.voice?.setDistance(m.id, Math.hypot(them.x - me.x, them.z - me.z));
      if (m.state.hero) sim.shore.placeRemote(m.id, label, m.state.hero);
      else sim.shore.removeRemote(m.id);
    }
    for (const id of sim.ships.filter((s) => !s.mirror).map((s) => s.remote).filter((id) => id && !here.has(id))) sim.removeRemoteShip(id!);
    for (const id of sim.shore.remotes.map((w) => w.remote).filter((id) => id && !here.has(id))) sim.shore.removeRemote(id!);
  }

  private mateName(id: string | null) {
    return this.friends?.mates.find((m) => m.id === id)?.name ?? "A captain";
  }

  private onFriends(m: CrewInbox) {
    const sim = this.sim;
    switch (m.t) {
      case "fx": {
        const fx = m.fx;
        if (fx.k === "balls") sim.addRemoteBalls(m.from, fx.side, fx.b);
        else if (fx.k === "npcballs") {
          if (sim.puppet) sim.addMirrorBalls(fx.id, fx.side, fx.b);
        }
        else if (fx.k === "shots") sim.shore.addRemoteShots(m.from, fx.w, fx.aim, fx.b);
        else if (fx.k === "swing") sim.shore.remoteSwing(m.from);
        else if (fx.k === "power") {
          const at = sim.mode === "foot" && sim.shore.hero ? sim.shore.hero : sim.player;
          const fruit = fx.fruit as FruitId;
          if (FRUITS[fruit] && Number.isFinite(fx.x) && Number.isFinite(fx.z) && Math.hypot(fx.x - at.x, fx.z - at.z) < 2000) {
            sim.events.push({
              k: "power", fruit, x: fx.x, z: fx.z, tx: fx.tx, tz: fx.tz, atSea: fx.sea, remote: true,
              move: fx.move as Extract<SimEvent, { k: "power" }>["move"], awake: !!fx.awake,
            });
          }
        }
        break;
      }
      case "hit":
        if (m.foot) sim.shore.takeHit(m.from, m.dmg);
        else sim.takeShipHit(m.from, m.dmg, m.fire);
        break;
      case "down": {
        const victim = this.mateName(m.from);
        if (m.by && m.by === this.friends?.id) {
          // You did it: their bounty makes yours.
          const bounty = Math.round((m.foot ? 2_500_000 : 6_000_000) + m.bounty * (m.foot ? 0.05 : 0.12));
          const gold = m.foot ? 60 : 160;
          if (!m.foot) sim.save.sunk++;
          sim.addBounty(bounty, gold, 0);
          this.audio.coin();
          this.notice(
            `${m.foot ? `You cut down Captain ${victim}` : `You sank Captain ${victim}'s ship`}! +${shortBerries(bounty)} bounty · +${gold} gold`,
            "bounty",
          );
          this.save();
        } else if (m.by) {
          this.notice(`${this.mateName(m.by)} ${m.foot ? "cut down" : "sank"} Captain ${victim}${m.foot ? "" : "'s ship"}!`, "info");
        } else {
          this.notice(m.foot ? `Captain ${victim} fell ashore.` : `Captain ${victim}'s ship went down.`, "info");
        }
        break;
      }
      case "order":
        // A crew member at the rail calls for a broadside.
        if (this.isCaptain && m.o.k === "fire" && sim.mode === "ship" && sim.player.sinking < 0) {
          sim.input.fire = m.o.side;
          this.notice(`${this.mateName(m.from)} fires the ${m.o.side > 0 ? "starboard" : "port"} guns!`, "info");
        }
        break;
      case "reward":
        if (sim.puppet) {
          sim.addBounty(m.bounty, m.gold, 0);
          this.audio.coin();
          this.notice(`Your share of ${m.what}: +${m.gold.toLocaleString("en-US")} gold · +${shortBerries(m.bounty)}`, "bounty");
          this.save();
        }
        break;
      case "chat":
        this.audio.coin();
        this.cb.onChat?.({ name: this.mateName(m.from), text: m.text, you: false });
        break;
      case "callout": {
        const c = CALLOUTS[m.c];
        if (!c) break;
        const name = this.mateName(m.from);
        this.audio.siren();
        this.pings.push({ x: m.x, z: m.z, until: this.sim.time + 8, label: `${c.icon} ${name}` });
        this.cb.onChat?.({ name, text: `${c.icon} ${c.text}`, you: false, callout: true });
        this.notice(`${name}: ${c.icon} ${c.text}`, c.text === "Help!" ? "danger" : "info");
        break;
      }
      case "joined":
        this.audio.fanfare();
        this.notice(`Captain ${m.name} sailed into your sea.`, "info");
        break;
      case "left":
        this.notice(`Captain ${m.name} left your sea.`, "info");
        break;
      case "error":
        this.notice(m.message, "danger");
        break;
    }
  }

  /** Play a sound from where it happened: panned left or right of where you're looking. */
  private soundAt(x: number, z: number, play: () => void) {
    const me = this.sim.mode === "foot" && this.sim.shore.hero ? this.sim.shore.hero : (this.sim.deck.walkerWorld() ?? this.sim.player);
    const dx = x - me.x;
    const dz = z - me.z;
    const d = Math.hypot(dx, dz);
    // Right of the way you face is (-sin yaw, cos yaw); close sounds stay more central.
    const yaw = this.camYaw;
    const pan = d < 1 ? 0 : ((-Math.sin(yaw) * dx + Math.cos(yaw) * dz) / d) * Math.min(1, d / 120);
    this.audio.setPan(pan * 0.85);
    play();
    this.audio.setPan(0);
  }

  /** Send a chat line to everyone in your sea. */
  sendChat(text: string) {
    const t = text.trim().slice(0, CHAT_MAX);
    if (!t || !this.friends) return;
    this.friends.send({ t: "chat", text: t });
    this.cb.onChat?.({ name: this.sim.save.captain, text: t, you: true });
  }

  /** A quick shout, from where you are (it pings on everyone's minimap). */
  callout(i: number) {
    const c = CALLOUTS[i];
    if (!c || !this.friends) return;
    const me = this.sim.mode === "foot" && this.sim.shore.hero ? this.sim.shore.hero : this.sim.player;
    this.friends.send({ t: "callout", c: i, x: me.x, z: me.z });
    this.pings.push({ x: me.x, z: me.z, until: this.sim.time + 8, label: `${c.icon} You` });
    this.cb.onChat?.({ name: this.sim.save.captain, text: `${c.icon} ${c.text}`, you: true, callout: true });
  }

  /** Voice chat: microphone on or off, and open mic. */
  async setVoice(on: boolean) {
    if (!this.voice) return;
    if (on) {
      if (!(await this.voice.start())) this.notice(this.voice.error ?? "Voice chat couldn't start.", "danger");
      else this.notice(`Voice chat on. Hold ${keyName(this.settings.keys.talk[0] ?? "KeyB")} to talk${this.voice.openMic ? "" : " (or turn on open mic)"}.`, "info");
    } else this.voice.stop();
    this.pushHud();
  }

  setOpenMic(on: boolean) {
    this.voice?.setOpenMic(on);
    this.pushHud();
  }

  private friendsHud(): HudState["friends"] {
    const link = this.friends;
    if (!link) return null;
    const sim = this.sim;
    const mates: NonNullable<HudState["friends"]>["mates"] = [
      {
        id: link.id ?? "me",
        name: sim.save.captain,
        bounty: sim.save.bounty,
        you: true,
        ashore: sim.mode === "foot",
        down: sim.player.sinking >= 0 || (sim.shore.hero?.dead ?? -1) >= 0,
      },
    ];
    for (const m of link.mates) {
      if (m.id === link.id) continue;
      const s = link.latest(m.id);
      mates.push({
        id: m.id,
        name: m.name,
        bounty: s?.bounty ?? 0,
        you: false,
        ashore: !!s?.hero,
        down: !!s && (s.ship.sink >= 0 || (s.hero?.dead ?? -1) >= 0),
      });
    }
    for (const m of mates) {
      m.talking = m.you ? !!this.voice?.transmitting : !!this.voice?.speaking(m.id);
    }
    return { code: link.code, connected: link.status === "open", mates, voice: !!this.voice?.on, openMic: !!this.voice?.openMic, talkKey: keyName(this.settings.keys.talk[0] ?? "KeyB") };
  }

  private react(e: SimEvent) {
    const at = this.sim.mode === "foot" && this.sim.shore.hero ? this.sim.shore.hero : this.sim.player;
    const near = (x: number, z: number) => Math.max(0, 1 - Math.hypot(x - at.x, z - at.z) / 1800);
    switch (e.k) {
      case "fire":
        this.soundAt(e.x, e.z, () => this.audio.cannon(e.byPlayer ? 0.9 : near(e.x, e.z) * 0.8, e.count));
        // Your own broadside kicks through the deck.
        if (e.shipId === this.sim.player.id) this.buzz(0.6, 120);
        break;
      case "hit":
        if (e.onPlayer) this.buzz(0.9, 140);
        this.soundAt(e.x, e.z, () => this.audio.hit(e.onPlayer || e.byPlayer ? 0.7 : near(e.x, e.z) * 0.5));
        if (e.onPlayer) this.cb.onHurt();
        break;
      case "splash":
        this.soundAt(e.x, e.z, () => this.audio.splash(near(e.x, e.z) * 0.6));
        break;
      case "impact":
        this.soundAt(e.x, e.z, () => this.audio.hit(near(e.x, e.z) * 0.4));
        break;
      case "explosion":
        this.soundAt(e.x, e.z, () => this.audio.sink(near(e.x, e.z) * (e.radius > 300 ? 1 : 0.6)));
        break;
      case "sunk":
        this.soundAt(e.x, e.z, () => this.audio.sink(near(e.x, e.z)));
        if (e.byPlayer && this.isCaptain) this.friends!.send({ t: "reward", gold: e.gold, bounty: e.bounty, what: `sinking a ${e.name}` });
        if (e.byPlayer) {
          const gold = e.gold ? ` · +${e.gold} gold` : "";
          this.notice(`Sank a ${e.name}! +${shortBerries(e.bounty)} ${this.sim.save.side === "marine" ? "merit" : "bounty"}${gold}`, "bounty");
          this.gainXp(Math.min(300, 30 + Math.round(e.bounty / 300_000)));
          const q = this.sim.save.quest;
          if (q?.kind === "sink" && q.faction === e.faction) this.questStep();
        }
        break;
      case "crate":
        this.audio.coin();
        this.notice(`Treasure! +${e.gold} gold`, "gold");
        this.gainXp(5);
        break;
      case "ate":
        this.audio.coin();
        this.notice(
          e.poisoned
            ? `That ${e.name} had gone off. Food poisoning! You'll feel rotten for a while.`
            : e.spoiled
              ? `The ${e.name} tasted off... but you got away with it this time.`
              : `You eat the ${e.name}.`,
          e.poisoned ? "danger" : "info",
        );
        break;
      case "hunger":
        this.notice(e.level === "starving" ? "You're starving! Eat something (N), or you'll weaken." : "You're getting hungry. Eat something (N).", "danger");
        break;
      case "itemUsed":
        this.audio.coin();
        break;
      case "questGiver":
        this.tut.quest = true;
        this.talkToGiver(e.island);
        break;
      case "surrender":
        this.notice(`The ${e.name} strikes her colors! Come alongside slowly and press F to board and loot her.`, "gold");
        break;
      case "boarded": {
        this.audio.coin();
        this.audio.fanfare();
        const join = e.sailors ? ` ${e.sailors} of her crew join yours.` : "";
        this.notice(`You board the ${e.name}: +${e.gold} gold, ${e.wood} timber, ${e.iron} iron, ${e.powder} gunpowder, ${e.ammo} shot.${join} Then she's scuttled.`, "bounty");
        this.gainXp(40);
        break;
      }
      case "escortLost":
        this.audio.sink(1);
        this.notice(`One of your escorts went down${e.crew ? `, with ${e.crew} of your crew` : ""}.`, "danger");
        break;
      case "rammed":
        this.shakeRam();
        this.notice(`Rammed the ${e.name}! (${e.damage} damage)`, "gold");
        break;
      case "stormwall":
        this.audio.thunder(0.6);
        this.notice(
          e.small
            ? "The Stormwall! Your sloop can't take this: turn back, or push through fast. A Brigantine or bigger rides it out."
            : "Into the Stormwall. Hold on: beyond it lies the Tempest Reach.",
          e.small ? "danger" : "info",
        );
        break;
      case "weather": {
        const reach = inReach(this.sim.mode === "foot" && this.sim.shore.hero ? this.sim.shore.hero.x : this.sim.player.x);
        // Out in the Reach the sky turns every few seconds: shorter warnings.
        const text: Record<WeatherKind, string> = reach
          ? {
              hurricane: "The sky turns: HURRICANE! Even a Frigate takes a beating out here.",
              storm: "The sky turns: STORM. Lightning is hunting masts.",
              hail: "The sky turns: HAIL! Ice the size of fists is hammering your deck. Get indoors if you're ashore.",
              squall: "The sky turns: SQUALL! Gusts out of nowhere will slam your ship sideways and spin her.",
              rain: "The sky turns: driving rain.",
              fog: "The sky turns: thick fog.",
              clear: "",
            }
          : {
              hurricane: "HURRICANE! The wind will throw your ship about, lightning strikes everywhere, and anything smaller than a Frigate takes a beating. Find shelter or ride it out.",
              storm: "A storm is rolling in: rough seas and lightning. Marines can't see as far.",
              hail: "Hail!",
              squall: "A squall!",
              rain: "It's starting to rain.",
              fog: "Fog is closing in. Marines can't see as far either.",
              clear: "",
            };
        this.notice(text[e.kind], e.kind === "rain" || e.kind === "fog" ? "info" : "danger");
        if (e.kind === "hail" || e.kind === "squall") this.audio.thunder(0.6);
        break;
      }
      case "skarn":
        this.audio.alarm();
        this.notice("Skarn Vell kicks open the tavern door: \"So you're the one breaking my boys. Mawgrave pays me to keep this cove, and I'm keeping it.\"", "danger");
        break;
      case "coveFreed":
        this.audio.fanfare();
        this.notice("Skarn Vell is beaten! Blackwater Cove is free, and it's YOURS: your flag flies over it now. The townsfolk pay you 500 gold of Skarn's tithe back.", "bounty");
        this.gainXp(200);
        this.save();
        break;
      case "clue": {
        const c = CLUES[e.n - 1];
        this.audio.fanfare();
        this.notice(`Clue ${e.n} of ${CLUES.length} (${c.place}): ${c.text}`, "gold");
        this.gainXp(150);
        this.save();
        break;
      }
      case "tribeMet":
        this.audio.fanfare();
        this.notice(
          "Elder Saoka of the Ithren: \"Three hundred years we have hidden in this fog, and you followed our stones home. Take our gifts, and our blessing: your hull will hold, and your heart will too.\" (+15,000 gold, 2 mutagens, a potion of each kind, +10% hull and +25 health for good.)",
          "bounty",
        );
        this.gainXp(1500);
        this.save();
        break;
      case "gust":
        this.audio.thunder(0.25);
        break;
      case "rogueWave":
        this.buzz(1, 400);
        this.renderer.splashView(1);
        this.audio.splash(1);
        this.audio.thud(1);
        this.notice(`A ROGUE WAVE crashes over your deck!${e.lost ? " A sailor is washed overboard." : ""}`, "danger");
        break;
      case "vortex":
        this.audio.thunder(0.5);
        this.notice(
          e.what === "whirlpool"
            ? "A whirlpool is opening up ahead! Steer clear: it drags ships in, and its eye tears the hull apart."
            : "A waterspout is twisting across the sea toward you! Don't let it catch your ship.",
          "danger",
        );
        break;
      case "lightning":
        if (Math.hypot(e.x - this.sim.player.x, e.z - this.sim.player.z) < 60) this.buzz(0.7, 200);
        this.soundAt(e.x, e.z, () => this.audio.thunder(near(e.x, e.z) * 0.9 + 0.2));
        break;
      case "sirenSong":
        this.audio.siren();
        this.notice("A siren is singing... your ship drifts toward her rock and your crew lean over the rail. Blast her, or sail away!", "danger");
        break;
      case "monkey":
        if (e.what === "stole") {
          this.audio.swing(0.6);
          this.notice(`A monkey snatched ${e.gold ? `${e.gold} gold` : ""}${e.gold && e.item ? " and " : ""}${e.item ? `a ${e.item}` : ""}${!e.gold && !e.item ? "at your pockets (nothing in them)" : ""} and ran! Hit it before it gets away.`, "danger");
        } else if (e.what === "escaped") this.notice("The monkey got away into the trees with your loot.", "info");
        else if (e.what === "caught") {
          this.audio.coin();
          this.notice(`Got you! The monkey drops ${e.gold} gold${e.item ? ` and your ${e.item}` : ""}.`, "gold");
        } else if (e.what === "tamed") {
          this.audio.fanfare();
          this.notice("The monkey munches the fruit and climbs onto your shoulder. You've got a pet! It'll dig up coins now and then.", "gold");
        } else {
          this.audio.coin();
          this.notice(`Your monkey turned up ${e.gold} gold.`, "gold");
        }
        break;
      case "hide":
        if (e.on) this.notice(`You duck into the ${e.kind === "hay" ? "hay" : "bush"}. Nobody can see you in there. Move to come out.`, "info");
        break;
      case "train":
        this.notice(e.on ? "All aboard! The Port Sterling railway runs round the town. Press E to hop off." : "You hop off the train.", "info");
        break;
      case "dive": {
        const who = e.diver === "you" ? "You" : e.diver;
        if (e.what === "start") {
          this.audio.splash(0.8);
          this.notice(`${who} ${e.diver === "you" ? "dive" : "dives"} over the side, down to ${e.wreck}...`, "info");
        } else if (e.what === "aborted") this.notice("The dive's off: you sailed away and your diver swam back empty-handed.", "info");
        else if (e.what === "drowned") {
          this.audio.splash(0.5);
          this.notice(`${e.diver} went down to ${e.wreck} and never came back up.`, "danger");
        } else {
          this.audio.coin();
          const got = [`${e.gold} gold`, e.wood ? `${e.wood} wood` : "", e.iron ? `${e.iron} iron` : "", e.potion ? `a ${POTIONS[e.potion].name}` : "", e.mutagen ? "a glowing mutagen" : "", e.weapon ? `a ${WEAPONS[e.weapon].name}` : ""].filter(Boolean);
          this.notice(`${e.what === "short" ? "Out of breath! You grabbed what you could" : `${who} came up from ${e.wreck}`}: ${got.join(", ")}.`, "gold");
          this.save();
        }
        break;
      }
      case "potion":
        this.notice(e.on ? `${POTIONS[e.potion].name}: ${POTIONS[e.potion].effect.toLowerCase()} for ${POTIONS[e.potion].seconds} seconds.` : `${POTIONS[e.potion].name} has worn off.`, "info");
        break;
      case "mutation":
        this.audio.power("dark");
        this.notice(`The mutagen burns going down... and something in you changes. ${MUTATIONS[e.mutation].name}: ${MUTATIONS[e.mutation].effect}.`, "bounty");
        this.save();
        break;
      case "lured":
        this.notice("A sailor jumps overboard, spellbound by the siren's song!", "danger");
        break;
      case "sirenSilenced":
        this.audio.coin();
        this.notice("The siren is silenced. +150 gold", "gold");
        this.gainXp(60);
        break;
      case "rumble":
        this.notice("Mount Cindermaw rumbles...", "danger");
        break;
      case "eruption":
        this.audio.sink(0.9);
        this.notice("ERUPTION! Fire is raining down!", "danger");
        break;
      case "monster": {
        const k = MONSTER_KINDS[e.kind];
        if (e.what === "slain" && this.isCaptain) this.friends!.send({ t: "reward", gold: k.gold, bounty: k.bounty, what: `slaying ${k.name}` });
        if (e.what === "surface") {
          this.audio.roar(k.tier === "easy" ? 0.4 : k.tier === "deadly" ? 1 : 0.8);
          this.notice(`${k.name.toUpperCase()} (${TIER_INFO[k.tier].label})! A sea monster rises beside you. Hit it while it's up!`, "danger");
        } else if (e.what === "lash") {
          this.buzz(1, 250);
          this.renderer.splashView(0.8);
          this.audio.thud(1);
        } else {
          this.audio.fanfare();
          this.notice(`You slew ${k.name.startsWith("The ") ? k.name.charAt(0).toLowerCase() + k.name.slice(1) : k.name}! +${k.bounty.toLocaleString("en-US")} bounty and ${k.gold.toLocaleString("en-US")} gold.`, "bounty");
          this.gainXp(k.xp);
        }
        break;
      }
      case "bossAppears":
        this.audio.alarm();
        this.audio.roar(0.6);
        this.notice(`${BOSS_NAME} sails out of the volcano's smoke in the Cinderwake! Sink her to claim the Tempest Crown.`, "danger");
        break;
      case "bossPhase":
        this.audio.alarm();
        this.notice(
          e.phase === 1 ? `"To me, brothers!" ${BOSS_NAME} calls his brigs in.` : `${BOSS_NAME} goes berserk: the Cinderwake fires twice as fast!`,
          "danger",
        );
        break;
      case "homeSign": {
        const h = this.sim.save.home;
        if (!h.owned) {
          if (!this.buyHome()) this.notice(`You need ${HOME_PRICE.toLocaleString("en-US")} gold to buy ${HOME_ISLAND.name}.`, "info");
        } else {
          this.releasePointer();
          this.cb.onHome();
        }
        break;
      }
      case "bossDefeated":
        this.audio.fanfare();
        this.gainXp(3000);
        this.save();
        this.releasePointer();
        this.cb.onVictory();
        break;
      case "crewDown":
        this.notice("One of your crew has fallen.", "danger");
        break;
      case "deserted":
        this.audio.alarm();
        this.notice("You broke the law. You've deserted the Marines: you're a pirate now, and they'll hunt you like one!", "danger");
        this.save();
        break;
      case "scrape":
        this.notice("Ran aground! Mind the shallows.", "danger");
        break;
      case "rank":
        this.audio.fanfare();
        this.notice(`The world takes notice: you're now a ${e.title}!`, "bounty");
        break;
      case "king":
        this.audio.fanfare();
        this.save();
        this.releasePointer();
        this.cb.onKing();
        break;
      case "stars":
        if (e.stars > e.prev) {
          this.audio.alarm();
          const hunters = HUNTERS_BY_STARS[e.stars].length;
          this.notice(`Wanted level ${"★".repeat(e.stars)}: the Marines send ${hunters} ship${hunters === 1 ? "" : "s"} after you!`, "danger");
        } else if (e.stars === 0) {
          this.notice("You lost the Marines.", "info");
        }
        break;
      case "playerSunk":
      case "heroDown":
        if (!this.downReported) {
          this.downReported = true;
          this.audio.sink(1);
          this.save();
          if (this.friends) {
            const pvp = this.sim.lastPvp;
            const by = pvp && this.sim.time - pvp.at < 20 ? pvp.by : null;
            this.friends.send({ t: "down", by, foot: e.k === "heroDown", bounty: this.sim.save.bounty });
          }
          window.setTimeout(() => {
            this.releasePointer();
            this.cb.onSunk(e.k === "heroDown");
          }, 2600);
        }
        break;
      case "deck":
        if (e.on) {
          this.pitch = Math.min(this.pitch, 0.4);
          this.notice(
            this.sim.deck.plank
              ? "You leave the wheel. Walk down the gangplank to go ashore (W A S D). F takes the wheel again."
              : "You leave the wheel and walk the deck (W A S D). E at a rail fires that side's cannons; F takes the wheel again.",
            "info",
          );
        }
        break;
      case "ashore":
        this.footYaw = this.sim.shore.hero?.heading ?? this.footYaw;
        this.save();
        if (e.island === HAVEN.name) {
          this.notice("Docked at Blackwater Cove. The shipwright's crew patched your hull. Walk to the stores, then back to your ship (F) to set sail.", "info");
        } else {
          this.notice(`Docked at ${e.island}. Walk back to your ship and press F to set sail.`, "info");
        }
        break;
      case "service":
        this.tut.visited = true;
        if (this.renderer.inVr) {
          // In VR you walk right in (inside, the board on the wall does the shopping).
          if (!this.sim.shore.inside) this.sim.shore.enterStore(e.island, e.index);
          break;
        }
        this.releasePointer();
        this.cb.onService(e.building);
        break;
      case "store": {
        const b = this.sim.shore.insideBuilding;
        if (e.building && b) {
          // Face the counter.
          const want = doorAxis(b).angle + Math.PI;
          const head = this.renderer.vrHeadYaw();
          if (head !== null) {
            let d = want - head;
            while (d > Math.PI) d -= Math.PI * 2;
            while (d < -Math.PI) d += Math.PI * 2;
            this.vrTurn += d;
          }
          this.footYaw = want;
          this.notice(`You walk into the ${STORE_NAMES[e.building]}. Point at the board and pull the trigger to buy. Walk back to the door to leave.`, "info");
        }
        break;
      }
      case "crewLost":
        this.notice(`${e.lost} of your crew went down with her.`, "danger");
        break;
      case "board":
        this.shipYaw = 0;
        break;
      case "swing":
        this.soundAt(e.x, e.z, () => this.audio.swing(e.byHero ? 0.6 : near(e.x, e.z) * 0.5));
        break;
      case "gunshot":
        this.soundAt(e.x, e.z, () => this.audio.gun(e.byHero ? 0.7 : near(e.x, e.z) * 0.6, e.weapon === "musket"));
        break;
      case "noAmmo":
        this.audio.thud(0.25);
        if (this.sim.time - this.lastNoAmmo > 3) {
          this.lastNoAmmo = this.sim.time;
          this.notice("Out of shot! Loot crates, rob a shop or armory, or make more in the inventory (I).", "danger");
        }
        break;
      case "walkerHit":
        this.soundAt(e.x, e.z, () => this.audio.thud(near(e.x, e.z) * 0.7));
        break;
      case "walkerDown":
        if (e.bounty) this.gainXp(e.kind === "captain" ? 60 : e.kind === "marine" ? 20 : 15);
        if (e.kind === "bandit" && this.sim.save.quest?.kind === "bandits" && this.sim.save.quest.island === e.island) this.questStep();
        if (e.bounty) this.notice(`Defeated ${e.who ?? (e.kind === "bandit" ? "a bandit" : e.kind === "captain" ? "a Marine captain" : "a Marine")} · +${shortBerries(e.bounty)}${e.gold ? ` · +${e.gold} gold` : ""}`, "bounty");
        break;
      case "heroHit":
        if (this.renderer.inVr) for (const h of ["left", "right"] as const) this.renderer.vrBuzz(h, 0.8, 90);
        this.audio.thud(0.5);
        this.cb.onHurt();
        break;
      case "drowning":
        this.notice("You're sinking like a stone! Devil Fruit users can't swim. Get back to land!", "danger");
        break;
      case "power":
        this.audio.power(e.fruit);
        break;
      case "fruitFound":
        this.audio.fanfare();
        this.save();
        this.releasePointer();
        this.cb.onFruit(e.fruit);
        break;
      case "loot": {
        this.gainXp(e.kind === "buried" ? 30 : e.kind === "chest" ? 15 : 8);
        if (this.sim.save.quest?.kind === "treasure" && this.sim.save.quest.spot === e.spot) this.questStep();
        this.audio.coin();
        const parts = this.lootParts(e.gold, e.weapon, e, e.ammo);
        if (parts) this.notice(parts, "gold");
        break;
      }
      case "vaultKey":
        this.audio.fanfare();
        this.save();
        this.notice(
          e.keys >= 3
            ? `All 3 Vault Warden keys! The vault at ${FORTRESS_NAME}, far to the southeast, will open for you now.`
            : `You took a Vault Warden's key (${e.keys} of 3)! It's stamped "${FORTRESS_NAME}", far to the southeast.`,
          "bounty",
        );
        break;
      case "vaultOpened":
        this.audio.fanfare();
        this.save();
        this.releasePointer();
        this.cb.onTrueName();
        break;
      case "awakened":
        this.audio.power("gomu");
        this.notice(
          e.on
            ? `KILL ORDER AWAKENING! The secret form: every move is monstrous for ${AWAKEN_TIME} seconds.`
            : `The secret form fades. It rests for ${AWAKEN_COOLDOWN} seconds.`,
          e.on ? "bounty" : "info",
        );
        break;
      case "carrierSighted":
        this.notice("A pirate brig with an odd purple lantern is on the horizon.", "info");
        break;
      case "switchMove":
        this.audio.step();
        break;
      case "robbed": {
        this.gainXp(e.building === "vault" ? 500 : 40);
        this.audio.coin();
        this.audio.alarm();
        const what = {
          bank: "the bank",
          shop: "a shop",
          armory: "the armory",
          house: "a house",
          tavern: "the tavern",
          shipwright: "the shipwright",
          blacksmith: "the blacksmith",
          market: "the black market",
          vault: "the vault",
          hut: "a tribal hut",
        }[e.building];
        this.notice(`You robbed ${what} in ${e.town}! ${this.lootParts(e.gold, e.weapon, e, e.ammo)}`, "bounty");
        if (this.sim.time < this.sim.havenUnsafeUntil && e.town === HAVEN.name) {
          this.notice("Blackwater Cove isn't safe for you right now. The Marines are coming in.", "danger");
        }
        break;
      }
    }
  }

  private lootParts(gold: number, weapon: WeaponId | null, m: Record<MaterialId, number>, ammo: number) {
    const parts: string[] = [];
    if (gold) parts.push(`+${gold} gold`);
    if (ammo) parts.push(`+${ammo} shot`);
    for (const id of ["wood", "iron", "powder"] as MaterialId[]) if (m[id]) parts.push(`+${m[id]} ${MATERIAL_NAMES[id].toLowerCase()}`);
    if (weapon) parts.push(`a ${WEAPONS[weapon].name}!`);
    return parts.join(" · ");
  }

  private notice(text: string, tone: Notice["tone"]) {
    this.lastNotice = text;
    this.cb.onNotice({ id: ++this.noticeId, text, tone });
  }

  private pushHud() {
    const sim = this.sim;
    const p = sim.player;
    const rank = rankFor(sim.save.bounty, sim.save.side);
    const hero = sim.shore.hero;
    const at = sim.mode === "foot" && hero ? hero : p;
    const edge = edgeDistance(at.x, at.z);
    const weaponId = sim.save.equipped;
    const fruit = sim.save.fruit;
    const deckPrompt = sim.deck.prompt();
    const prompt = sim.mode === "foot" ? sim.shore.prompt() : deckPrompt ? { ...deckPrompt, hold: 0 } : null;
    const hold = sim.shore.hold;
    const landing = sim.mode === "ship" && !sim.puppet ? sim.shore.landingIsland() : null;
    const yaw = this.camYaw;
    const markers: CompassMarker[] = ISLANDS.filter((i) => (i !== FORTRESS || sim.fortressKnown) && (!i.lost || sim.save.clues >= CLUES.length)).map((i) => {
      let b = Math.atan2(i.z - at.z, i.x - at.x) - yaw;
      while (b > Math.PI) b -= Math.PI * 2;
      while (b < -Math.PI) b += Math.PI * 2;
      return { label: i.name, kind: i.kind, bearing: b, distance: Math.hypot(i.x - at.x, i.z - at.z) - i.radius };
    })
      .filter((m) => m.distance < 3200 && m.distance > -50)
      .sort((a, b) => a.distance - b.distance)
      // Nearest first, skipping any that would overlap one already shown.
      .filter((m, i, all) => all.slice(0, i).every((o) => Math.abs(o.bearing - m.bearing) > 0.32))
      .slice(0, 4);
    // The next clue on the trail to the lost tribe, however far (once the cove's yours).
    const clue = sim.save.coveFreed ? CLUES[sim.save.clues] : null;
    if (clue) {
      let b = Math.atan2(clue.z - at.z, clue.x - at.x) - yaw;
      while (b > Math.PI) b -= Math.PI * 2;
      while (b < -Math.PI) b += Math.PI * 2;
      markers.push({ label: `Clue ${sim.save.clues + 1}`, kind: "mystery", bearing: b, distance: Math.hypot(clue.x - at.x, clue.z - at.z) });
    }
    this.pings = this.pings.filter((pg) => pg.until > sim.time);
    for (const pg of this.pings) {
      let b = Math.atan2(pg.z - at.z, pg.x - at.x) - yaw;
      while (b > Math.PI) b -= Math.PI * 2;
      while (b < -Math.PI) b += Math.PI * 2;
      markers.push({ label: pg.label, kind: "haven", bearing: b, distance: Math.hypot(pg.x - at.x, pg.z - at.z) });
    }
    const hud: HudState = {
      mode: sim.mode,
      captain: sim.save.captain,
      bounty: sim.save.bounty,
      rankTitle: rank.title,
      side: sim.save.side,
      nextRank: rank.next,
      gold: sim.save.gold,
      hp: Math.max(0, Math.ceil(p.hp)),
      maxHp: Math.round(p.stats.hull),
      heroHp: hero ? Math.max(0, Math.ceil(hero.hp)) : 0,
      heroMaxHp: hero ? hero.maxHp : 1,
      sails: this.sails,
      knots: Math.round(p.speed / 6),
      stars: sim.stars,
      hunted: sim.ships.some((s) => s.ai.hunter && s.sinking < 0),
      reload: {
        port: 1 - p.reload[-1] / p.stats.reload,
        starboard: 1 - p.reload[1] / p.stats.reload,
      },
      landing: landing ? landing.name : null,
      boardable: sim.puppet ? null : (sim.boardable()?.cls.name ?? null),
      wreck: (() => {
        if (sim.mode !== "ship" || sim.puppet) return null;
        const w = sim.wreckHere();
        if (!w) return null;
        const name = w.wreck.name;
        if (w.spent) return `Nothing left aboard ${name} for now`;
        if (!w.slow) return `Slow down to dive to the wreck of ${name}`;
        if (sim.save.fruit) return sim.save.mates.length ? `Send a crewmate down to ${name} (you'd sink: Devil Fruit)` : `You can't swim (Devil Fruit), and you've no crew to send down`;
        return `Dive to the wreck of ${name}`;
      })(),
      dive: sim.dive ? { diver: sim.dive.diver, progress: sim.dive.t / Math.min(DIVE_TIME, sim.dive.breath) } : null,
      boss: (() => {
        const b = sim.boss;
        return b && Math.hypot(b.x - p.x, b.z - p.z) < 2500 ? { name: `${BOSS_NAME} · The Cinderwake`, hp: Math.max(0, Math.round(b.hp)), max: Math.round(b.stats.hull) } : null;
      })(),
      fleet: { escorts: sim.escortShips.length, owned: sim.save.escorts },
      inHaven: sim.inHaven,
      level: (() => {
        const l = levelFromXp(sim.save.xp);
        return { level: l.level, into: l.into, need: l.need, points: this.skillPoints };
      })(),
      hunger: Math.round(sim.save.hunger),
      status: [
        ...(sim.foodPoisoned ? [{ text: "Food poisoning", tone: "bad" as const }] : []),
        ...(sim.starving ? [{ text: "Starving", tone: "bad" as const }] : sim.save.hunger < 20 ? [{ text: "Hungry", tone: "bad" as const }] : []),
        ...(sim.ironSkin ? [{ text: "Iron Skin", tone: "good" as const }] : []),
        ...(sim.tailwind ? [{ text: "Tailwind", tone: "good" as const }] : []),
        ...(sim.hidden ? [{ text: sim.extras.hiding ? "Hiding" : "Hidden", tone: "good" as const }] : []),
        ...POTION_IDS.filter((id) => (sim.buffs[id] ?? 0) > sim.time).map((id) => ({
          text: `${POTIONS[id].name.replace(/^(Potion of |the )/, "").replace(/ (Draught|Elixir)$/, "")} ${Math.ceil((sim.buffs[id] ?? 0) - sim.time)}s`,
          tone: "good" as const,
        })),
        ...(sim.extras.riding ? [{ text: "On the train", tone: "good" as const }] : []),
        ...(sim.hazards.weather !== "clear" && sim.hazards.weatherAmount > 0.3
          ? [
              {
                text: WEATHER_NAMES[sim.hazards.weather],
                tone: (sim.hazards.weather === "rain" || sim.hazards.weather === "fog" ? "good" : "bad") as "bad" | "good",
              },
            ]
          : []),
      ],
      items: { ...sim.save.items },
      food: { count: sim.save.food.length, spoiled: sim.save.food.filter((f) => f.spoils <= sim.save.playTime).length },
      quest: sim.save.quest
        ? {
            title: sim.save.quest.title,
            progress: sim.save.quest.kind === "bring" && sim.save.quest.material ? Math.min(sim.save.quest.count, sim.save.materials[sim.save.quest.material]) : sim.save.quest.progress,
            count: sim.save.quest.count,
          }
        : null,
      fps: this.settings.showFps ? Math.round(this.fps) : null,
      tutorial:
        sim.save.tutorial >= 0
          ? { step: sim.save.tutorial, total: TUTORIAL_STEPS, text: this.tutorialText(sim.save.tutorial), line: BESS_LINES[Math.min(sim.save.tutorial, BESS_LINES.length - 1)] }
          : null,
      ship: (() => {
        const t = shipTier(sim.save.shipTier);
        const m = manning(t.tier, flagshipCrew(t.tier, sim.save.crew));
        return { name: t.name, tier: t.tier, people: m.people, min: t.crewMin, full: t.crewFull, short: m.short };
      })(),
      aimSide: this.aimSide,
      nearStorm: edge < 500,
      stormwall: sim.mode === "ship" && inStormwall(sim.player.x) ? (sim.save.shipTier < 2 ? "danger" : "rough") : null,
      pointerLocked: document.pointerLockElement === this.container,
      firstPerson: this.firstPerson,
      noMouse: this.inputMode !== "mouse",
      inVr: this.renderer.inVr,
      weapon: {
        id: weaponId,
        name: WEAPONS[weaponId].name,
        ready: hero ? 1 - hero.cooldown / WEAPONS[weaponId].cooldown : 1,
        ammo: WEAPONS[weaponId].kind === "gun" ? sim.save.ammo : null,
      },
      fruit: fruit
        ? {
            id: fruit,
            name: fruitInfo(fruit, sim.save.trueName).name,
            power: fruit === "gomu" ? STRETCH[sim.stretchMove].name : (sim.fruitMoves[sim.fruitMove]?.name ?? fruitInfo(fruit, sim.save.trueName).power),
            ready: fruit === "gomu" ? sim.moveReady(sim.stretchMove) : sim.fruitMoveReady(sim.fruitMove),
            moves:
              fruit === "gomu"
                ? STRETCH_MOVES.map((m) => ({ name: STRETCH[m].name, ready: sim.moveReady(m), selected: m === sim.stretchMove }))
                : sim.fruitMoves.map((m, i) => ({ name: m.name, ready: sim.fruitMoveReady(i), selected: i === sim.fruitMove })),
            bouncing: sim.bouncing,
          }
        : null,
      awaken: sim.canAwaken
        ? {
            active: sim.awakened ? (sim.awakenedUntil - sim.time) / AWAKEN_TIME : 0,
            ready: sim.awakened ? 1 : Math.min(1, 1 - (sim.awakenReadyAt - sim.time) / (AWAKEN_TIME + AWAKEN_COOLDOWN)),
          }
        : null,
      prompt: prompt
        ? hold && prompt.robAlt && hold.key === prompt.robAlt.key
          ? { label: hold.label, key: prompt.key, hold: hold.needed, progress: hold.progress / hold.needed }
          : { label: prompt.label, key: prompt.key, hold: prompt.hold, progress: hold && hold.key === prompt.key ? hold.progress / hold.needed : 0 }
        : null,
      hidden: sim.hidden,
      compass: { heading: yaw, markers },
      night: this.renderer.night,
      friends: this.friendsHud(),
    };
    this.lastHud = hud;
    this.cb.onHud(hud);
  }

  // ---------------------------------------------------------------- minimap

  private drawMinimap() {
    const c = this.minimap;
    const size = c.clientWidth;
    if (!size) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (c.width !== Math.round(size * dpr)) {
      c.width = Math.round(size * dpr);
      c.height = Math.round(size * dpr);
    }
    this.drawSeaMap(c, size, dpr);
  }

  /**
   * The whole sea on one map: every island you know of with its name, the
   * Stormwall and the Tempest Reach (once you've crossed), your ship, your
   * fleet, and where your quest is.
   */
  drawWorldMap(c: HTMLCanvasElement) {
    const g = c.getContext("2d")!;
    const sim = this.sim;
    const W = c.width;
    const H = c.height;
    const reach = sim.save.reachSeen;
    const maxX = reach ? WORLD_MAX_X : REACH_X;
    const spanX = maxX - WORLD_MIN_X;
    const spanZ = WORLD_HALF * 2;
    const k = Math.min((W - 40) / spanX, (H - 40) / spanZ);
    const ox = (W - spanX * k) / 2;
    const oz = (H - spanZ * k) / 2;
    const toMap = (x: number, z: number) => [ox + (x - WORLD_MIN_X) * k, oz + (z + WORLD_HALF) * k] as const;
    g.fillStyle = "#0b1d2a";
    g.fillRect(0, 0, W, H);
    g.fillStyle = "#0e3446";
    g.fillRect(ox, oz, (REACH_X - WORLD_MIN_X) * k, spanZ * k);
    if (reach) {
      g.fillStyle = "#1a2a3a";
      g.fillRect(ox + (REACH_X - WORLD_MIN_X) * k, oz, (WORLD_MAX_X - REACH_X) * k, spanZ * k);
      const [sx] = toMap(REACH_X - STORMWALL, 0);
      g.fillStyle = "rgba(148,163,184,0.35)";
      g.fillRect(sx, oz, STORMWALL * 2 * k, spanZ * k);
      g.fillStyle = "rgba(226,232,240,0.7)";
      g.font = "bold 13px sans-serif";
      g.textAlign = "center";
      g.fillText("THE TEMPEST REACH", ox + ((REACH_X + WORLD_MAX_X) / 2 - WORLD_MIN_X) * k, oz + 20);
    }
    g.strokeStyle = "rgba(239,68,68,0.6)";
    g.lineWidth = 2;
    g.strokeRect(ox, oz, spanX * k, spanZ * k);
    const [hx, hz] = toMap(HAVEN.x, HAVEN.z);
    g.strokeStyle = "rgba(250,204,21,0.5)";
    g.setLineDash([4, 4]);
    g.beginPath();
    g.arc(hx, hz, HAVEN_SAFE_RADIUS * k, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
    const q = sim.save.quest;
    const questIsland = q ? (q.island ?? q.giver) : -1;
    for (const isl of ISLANDS) {
      if (isl === FORTRESS && !sim.fortressKnown) continue;
      if (isl.reach && !reach) continue;
      if (isl.lost && sim.save.clues < CLUES.length) continue;
      const [x, z] = toMap(isl.x, isl.z);
      g.fillStyle =
        isl.haven ? "#ca8a04" : isl.kind === "town" ? "#a8906a" : isl.kind === "fortress" ? "#991b1b" : isl.kind === "volcano" ? "#7c2d12" : isl.kind === "tribe" ? "#4d7c0f" : isl.kind === "mystery" ? "#7e5aa6" : "#8b7a55";
      g.beginPath();
      g.arc(x, z, Math.max(4, isl.radius * k), 0, Math.PI * 2);
      g.fill();
      if (isl === HOME_ISLAND && sim.save.home.owned) {
        g.strokeStyle = "#4ade80";
        g.lineWidth = 3;
        g.beginPath();
        g.arc(x, z, Math.max(9, isl.radius * k + 7), 0, Math.PI * 2);
        g.stroke();
      }
      if (isl.index === questIsland) {
        g.strokeStyle = "#fbbf24";
        g.lineWidth = 2;
        g.beginPath();
        g.arc(x, z, Math.max(8, isl.radius * k + 5), 0, Math.PI * 2);
        g.stroke();
      }
      g.fillStyle = "rgba(255,255,255,0.85)";
      g.font = `${isl.haven || isl.kind === "town" || isl.kind === "volcano" ? "bold " : ""}11px sans-serif`;
      g.textAlign = "center";
      g.fillText(isl.name, x, z - Math.max(6, isl.radius * k) - 4);
    }
    // The next clue: a glowing question mark.
    const clue = sim.save.coveFreed ? CLUES[sim.save.clues] : null;
    if (clue && (reach || clue.x < REACH_X)) {
      const [x, z] = toMap(clue.x, clue.z);
      g.fillStyle = "#22d3ee";
      g.strokeStyle = "#000";
      g.lineWidth = 3;
      g.font = "bold 22px serif";
      g.textAlign = "center";
      g.strokeText("?", x, z + 7);
      g.fillText("?", x, z + 7);
      g.font = "bold 10px sans-serif";
      g.fillText(`Clue ${sim.save.clues + 1} of ${CLUES.length}`, x, z + 20);
    }
    // Every sea monster, colored by how hard it is (the Reach's once you've been there).
    for (const m of sim.hazards.monsters) {
      const kd = MONSTER_KINDS[m.kind];
      if (kd.reach && !reach) continue;
      const [x, z] = toMap(m.x, m.z);
      const col = TIER_INFO[kd.tier].color;
      g.textAlign = "center";
      if (m.state === "dead") {
        g.strokeStyle = "rgba(148,163,184,0.7)";
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(x - 5, z - 5);
        g.lineTo(x + 5, z + 5);
        g.moveTo(x + 5, z - 5);
        g.lineTo(x - 5, z + 5);
        g.stroke();
        g.fillStyle = "rgba(148,163,184,0.8)";
        g.font = "10px sans-serif";
        g.fillText(`${kd.name} (slain)`, x, z + 16);
        continue;
      }
      const r = 5 + ({ easy: 0, medium: 1.5, hard: 3, deadly: 5 } as const)[kd.tier];
      g.fillStyle = col;
      g.strokeStyle = "#000";
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(x, z - r);
      g.lineTo(x + r, z);
      g.lineTo(x, z + r);
      g.lineTo(x - r, z);
      g.closePath();
      g.fill();
      g.stroke();
      g.font = "bold 10px sans-serif";
      g.fillText(kd.name, x, z + r + 11);
      g.fillStyle = "rgba(255,255,255,0.75)";
      g.font = "9px sans-serif";
      g.fillText(`${TIER_INFO[kd.tier].label} · ${kd.gold.toLocaleString("en-US")} g`, x, z + r + 21);
    }
    for (const s of sim.ships) {
      if (!s.escort || s.sinking >= 0) continue;
      const [x, z] = toMap(s.x, s.z);
      g.fillStyle = "#e5e7eb";
      g.fillRect(x - 2, z - 2, 4, 4);
    }
    const me = sim.mode === "foot" && sim.shore.hero ? sim.shore.hero : sim.player;
    const [px, pz] = toMap(me.x, me.z);
    g.save();
    g.translate(px, pz);
    g.rotate(sim.mode === "foot" && sim.shore.hero ? sim.shore.hero.heading : sim.player.heading);
    g.fillStyle = "#ffffff";
    g.strokeStyle = "#000000";
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(11, 0);
    g.lineTo(-8, 7);
    g.lineTo(-4, 0);
    g.lineTo(-8, -7);
    g.closePath();
    g.stroke();
    g.fill();
    g.restore();
  }

  /** The round sea map around you (the minimap, and in VR the map on your forearm). */
  private drawSeaMap(c: HTMLCanvasElement, size: number, dpr: number) {
    const g = c.getContext("2d")!;
    const sim = this.sim;
    const hero = sim.mode === "foot" ? sim.shore.hero : null;
    const me = hero ?? sim.player;
    const R = size / 2;
    // A lookout tower lets you see farther.
    const span = (hero ? 700 : 2600) * (sim.built("lookout") ? 1.6 : 1) * raceFx(sim.save.race).sight * (sim.deck.inNest ? 2 : 1);
    const k = R / span;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, size, size);
    g.save();
    g.beginPath();
    g.arc(R, R, R - 1, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = "rgba(6,22,32,0.85)";
    g.fillRect(0, 0, size, size);
    const toMap = (x: number, z: number) => [R + (x - me.x) * k, R + (z - me.z) * k] as const;

    const [hx, hz] = toMap(HAVEN.x, HAVEN.z);
    g.strokeStyle = "rgba(250,204,21,0.35)";
    g.setLineDash([4, 4]);
    g.beginPath();
    g.arc(hx, hz, HAVEN_SAFE_RADIUS * k, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
    for (const isl of ISLANDS) {
      if (isl === FORTRESS && !sim.fortressKnown) continue;
      if (isl.lost && sim.save.clues < CLUES.length) continue;
      const [x, z] = toMap(isl.x, isl.z);
      g.fillStyle = isl.haven ? "#a16207" : isl.kind === "town" ? "#8b7355" : isl.kind === "mystery" ? "#6b4f8a" : isl.kind === "fortress" ? "#7f1d1d" : "#7c6a48";
      g.beginPath();
      g.arc(x, z, Math.max(2, isl.radius * k), 0, Math.PI * 2);
      g.fill();
      if (hero) {
        for (const b of isl.buildings) {
          const [bx, bz] = toMap(b.x - b.w / 2, b.z - b.d / 2);
          g.fillStyle = b.kind === "bank" ? "#facc15" : b.kind === "armory" ? "#94a3b8" : "#3f3a35";
          g.fillRect(bx, bz, b.w * k, b.d * k);
        }
        for (const s of isl.spots) {
          if ((sim.shore.spentUntil.get(s.id) ?? 0) > sim.time) continue;
          if (s.kind === "fruit" && sim.save.fruitsFound.length >= 5) continue;
          const [sx, sz] = toMap(s.x, s.z);
          g.fillStyle = s.kind === "fruit" ? "#c084fc" : s.kind === "buried" ? "#ef4444" : "#facc15";
          g.fillRect(sx - 2.5, sz - 2.5, 5, 5);
        }
      }
    }
    const [ex0, ez0] = toMap(WORLD_MIN_X, -WORLD_HALF);
    g.strokeStyle = "rgba(239,68,68,0.6)";
    g.strokeRect(ex0, ez0, (WORLD_MAX_X - WORLD_MIN_X) * k, WORLD_HALF * 2 * k);
    // The Stormwall.
    const [sx0] = toMap(REACH_X - STORMWALL, 0);
    g.fillStyle = "rgba(100,116,139,0.35)";
    g.fillRect(sx0, ez0, STORMWALL * 2 * k, WORLD_HALF * 2 * k);
    if (!hero) {
      for (const cr of sim.crates) {
        const [x, z] = toMap(cr.x, cr.z);
        g.fillStyle = "#facc15";
        g.fillRect(x - 2, z - 2, 4, 4);
      }
      // Callouts: a pulsing ring where they were shouted.
      for (const pg of this.pings) {
        const [x, z] = toMap(pg.x, pg.z);
        const pulse = (sim.time * 2) % 1;
        g.strokeStyle = `rgba(250, 204, 21, ${1 - pulse})`;
        g.lineWidth = 2;
        g.beginPath();
        g.arc(Math.max(6, Math.min(size - 6, x)), Math.max(6, Math.min(size - 6, z)), 4 + pulse * 10, 0, Math.PI * 2);
        g.stroke();
      }
      // Sea monsters nearby: a diamond in their difficulty's color.
      for (const m of sim.hazards.monsters) {
        if (m.state === "dead") continue;
        const [x, z] = toMap(m.x, m.z);
        if (Math.hypot(x - R, z - R) > R) continue;
        const kd = MONSTER_KINDS[m.kind];
        const r = kd.tier === "deadly" ? 7 : kd.tier === "hard" ? 6 : 5;
        g.fillStyle = TIER_INFO[kd.tier].color;
        g.strokeStyle = "#000";
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(x, z - r);
        g.lineTo(x + r, z);
        g.lineTo(x, z + r);
        g.lineTo(x - r, z);
        g.closePath();
        g.fill();
        g.stroke();
      }
    }
    for (const s of sim.ships) {
      if (s.sinking >= 0) continue;
      const [x, z] = toMap(s.x, s.z);
      if (s === sim.player) {
        if (!hero) continue;
        g.fillStyle = "#ffffff";
        g.fillRect(x - 3, z - 3, 6, 6);
        continue;
      }
      if (s.remote && !s.mirror) {
        // A friend: a purple arrow pointing where they sail.
        g.save();
        g.translate(x, z);
        g.rotate(s.heading);
        g.fillStyle = "#c084fc";
        g.beginPath();
        g.moveTo(6, 0);
        g.lineTo(-4, 4);
        g.lineTo(-4, -4);
        g.closePath();
        g.fill();
        g.restore();
        continue;
      }
      g.fillStyle = { merchant: "#e7d7b0", pirate: "#ef4444", marine: "#60a5fa", player: "#fff" }[s.faction];
      g.beginPath();
      g.arc(x, z, 3.2, 0, Math.PI * 2);
      g.fill();
      if (s.ai.hunter) {
        g.strokeStyle = "#f87171";
        g.lineWidth = 1.5;
        g.beginPath();
        g.arc(x, z, 6, 0, Math.PI * 2);
        g.stroke();
      }
    }
    for (const w of sim.shore.remotes) {
      if (w.dead >= 0) continue;
      const [x, z] = toMap(w.x, w.z);
      g.fillStyle = "#c084fc";
      g.beginPath();
      g.arc(x, z, 3, 0, Math.PI * 2);
      g.fill();
    }
    if (hero) {
      for (const w of sim.shore.walkers) {
        if (w.dead >= 0) continue;
        const [x, z] = toMap(w.x, w.z);
        g.fillStyle = w.kind === "bandit" ? "#f97316" : "#60a5fa";
        g.beginPath();
        g.arc(x, z, 2.5, 0, Math.PI * 2);
        g.fill();
      }
    }
    g.restore();

    g.save();
    g.translate(R, R);
    g.rotate(hero ? hero.heading : sim.player.heading);
    g.fillStyle = "#ffffff";
    g.beginPath();
    g.moveTo(8, 0);
    g.lineTo(-6, 5);
    g.lineTo(-3, 0);
    g.lineTo(-6, -5);
    g.closePath();
    g.fill();
    g.restore();
    g.strokeStyle = "rgba(255,255,255,0.25)";
    g.lineWidth = 2;
    g.beginPath();
    g.arc(R, R, R - 1, 0, Math.PI * 2);
    g.stroke();
  }

  // ---------------------------------------------------------------- input

  private attachInput() {
    const el = this.container;
    const onKeyDown = (e: KeyboardEvent) => {
      // Typing in the chat box (or any text field): not game keys.
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (this.paused) return;
      if (this.friends && !e.repeat) {
        if (this.isKey(e.code, "chat")) {
          e.preventDefault();
          this.keys.clear();
          this.releasePointer();
          this.cb.onChatOpen?.();
          return;
        }
        if (this.isKey(e.code, "callout")) {
          this.keys.clear();
          this.releasePointer();
          this.cb.onCalloutWheel?.();
          return;
        }
        if (this.isKey(e.code, "talk")) this.voice?.setTalking(true);
      }
      this.audio.unlock();
      // The cheat code: W W S S A D A D (the keys still move you as you type it).
      if (!e.repeat) {
        this.typed = [...this.typed, e.code].slice(-CHEAT_CODE.length);
        if (this.typed.join() === CHEAT_CODE.join()) {
          this.typed = [];
          this.keys.clear();
          this.releasePointer();
          this.cb.onCheatMenu();
          return;
        }
      }
      if (e.code === "Escape") {
        this.cb.onPauseRequest();
        return;
      }
      if (this.isKey(e.code, "inventory")) {
        e.preventDefault();
        if (!e.repeat) {
          this.releasePointer();
          this.cb.onInventory();
        }
        return;
      }
      if (e.repeat) {
        this.keys.add(e.code);
        return;
      }
      const sim = this.sim;
      const foot = sim.mode === "foot";
      const is = (a: KeyAction) => this.isKey(e.code, a);
      if (is("power")) sim.input.ability = true;
      if (is("switchMove")) sim.cycleMove();
      if (is("bomb")) this.press("bomb");
      if (is("tonic")) this.press("tonic");
      if (is("smoke")) this.press("smoke");
      if (is("eat")) this.press("eat");
      if (is("map")) this.press("map");
      if (is("view")) this.toggleView();
      if (is("awaken") && !sim.awaken() && sim.canAwaken && !sim.awakened) this.notice("The awakening is still resting.", "info");
      if (e.code === "Space") e.preventDefault();
      if (!foot && sim.deck.walking) {
        // On deck: walk with the movement keys; E uses what's in front of you; F back to the wheel.
        if (is("interact")) sim.deck.prompt()?.run();
        if (is("board")) this.seaF();
      } else if (!foot) {
        if (is("forward")) this.sails = Math.min(3, this.sails + 1);
        if (is("back")) this.sails = Math.max(0, this.sails - 1);
        if (is("firePort")) sim.input.fire = -1;
        if (is("fireStarboard")) sim.input.fire = 1;
        if (is("fireLook") && this.aimSide !== null) sim.input.fire = this.aimSide;
        if (is("board")) this.seaF();
        if (is("centerCamera")) this.shipYaw = 0;
      } else {
        if (is("interact")) sim.input.interact = true;
        if (is("board")) sim.shore.board();
        if (e.code.startsWith("Digit")) {
          // 1 to 9, then 0 for the tenth.
          const w = WEAPON_ORDER[(Number(e.code.slice(5)) + 9) % 10];
          if (w) this.equip(w);
        } else if (is("weaponNext")) {
          const owned = WEAPON_ORDER.filter((w) => w === "fists" || sim.save.weapons.includes(w));
          this.equip(owned[(owned.indexOf(sim.save.equipped) + 1) % owned.length]);
        }
      }
      this.keys.add(e.code);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      this.keys.delete(e.code);
      if (this.isKey(e.code, "talk")) this.voice?.setTalking(false);
    };
    const onMouseMove = (e: MouseEvent) => {
      if (document.pointerLockElement !== el || this.paused) return;
      this.inputMode = "mouse";
      this.look(e.movementX * MOUSE_SENSITIVITY, e.movementY * MOUSE_SENSITIVITY);
    };
    const onMouseDown = (e: MouseEvent) => {
      if (this.paused) return;
      this.audio.unlock();
      if (document.pointerLockElement !== el) {
        this.inputMode = "mouse";
        this.requestPointer();
        return;
      }
      if (e.button === 0) {
        this.mouseLeft = true;
        if (this.sim.mode === "ship" && this.aimSide !== null) this.sim.input.fire = this.aimSide;
      } else if (e.button === 2) this.mouseRight = true;
    };
    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 0) this.mouseLeft = false;
      if (e.button === 2) this.mouseRight = false;
    };
    const onWheel = (e: WheelEvent) => {
      const f = e.deltaY > 0 ? 1.1 : 0.9;
      if (this.sim.mode === "foot") this.footDistance = Math.max(25, Math.min(120, this.footDistance * f));
      else this.shipDistance = Math.max(140, Math.min(800, this.shipDistance * f));
    };
    const onLockChange = () => {
      if (document.pointerLockElement !== el && !this.paused && !this.downReported && this.inputMode === "mouse") this.cb.onPauseRequest();
      this.pushHud();
    };
    const onBlur = () => {
      this.keys.clear();
      this.mouseLeft = this.mouseRight = false;
    };
    const onResize = () => this.renderer.resize();
    const onContext = (e: Event) => e.preventDefault();

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    window.addEventListener("blur", onBlur);
    window.addEventListener("resize", onResize);
    document.addEventListener("pointerlockchange", onLockChange);
    el.addEventListener("mousedown", onMouseDown);
    el.addEventListener("wheel", onWheel, { passive: true });
    el.addEventListener("contextmenu", onContext);
    const onStorage = (e: StorageEvent) => {
      if (e.key === SAVE_KEY || e.key === null) this.checkReplaced();
    };
    window.addEventListener("storage", onStorage);
    // Save the moment you switch tabs, minimize, or close the game.
    const onHide = () => {
      if (document.visibilityState === "hidden") this.save();
    };
    const onPageHide = () => this.save();
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onPageHide);
    this.cleanup = () => {
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("pointerlockchange", onLockChange);
      el.removeEventListener("mousedown", onMouseDown);
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("contextmenu", onContext);
      this.releasePointer();
    };
  }
}
