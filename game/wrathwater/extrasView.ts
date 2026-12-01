/**
 * Pictures for extras.ts: the sunken ships' masts, the Port Sterling railway
 * (track, engine and carriages), monkeys and your pet, and the bushes and hay
 * bales you can hide in.
 */
import * as THREE from "three";
import type { Sim } from "./sim";
import { TRAIN_ISLAND, TRAIN_RADIUS, WRECKS } from "./extras";
import { BEACH_TOP, HAVEN, groundHeight, type Island } from "./world";
import { drawEmblem, type Emblem } from "./crew";
import { CLUES } from "./clues";

/** Skarn Vell's banner: a red skull on black. */
const SKARN_FLAG: Emblem = { shape: "skull", fg: "#dc2626", bg: "#111111" };

const std = (color: string, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...extra });

// ---------------------------------------------------------------- hiding spots

const bushMat = std("#2f6b2a");
const bushDark = std("#24521f");
const hayMat = std("#d9b45a", { roughness: 1 });
const hayBand = std("#8a6a2c");
const bushGeo = new THREE.IcosahedronGeometry(1, 1);
const hayGeo = new THREE.BoxGeometry(1, 1, 1);

/** Bushes and hay bales to hide in, for one island. */
export function buildHides(isl: Island): THREE.Group {
  const g = new THREE.Group();
  for (const s of isl.hides) {
    const y = groundHeight(s.x, s.z) ?? BEACH_TOP;
    if (s.kind === "bush") {
      // A round clump big enough to crouch in (a person is about 19 tall).
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const m = new THREE.Mesh(bushGeo, i % 2 ? bushMat : bushDark);
        const r = i === 0 ? 0 : 7;
        m.position.set(s.x + Math.cos(a) * r, y + 8 + (i % 3) * 2, s.z + Math.sin(a) * r);
        m.scale.setScalar(i === 0 ? 12 : 8.5);
        m.castShadow = true;
        g.add(m);
      }
    } else {
      // A stack of hay: two bales and one on top.
      const parts: [number, number, number][] = [
        [-6, 4.5, 0],
        [6, 4.5, 0],
        [0, 13.5, 0],
      ];
      for (const [dx, dy, dz] of parts) {
        const b = new THREE.Mesh(hayGeo, hayMat);
        b.scale.set(12, 9, 9);
        b.position.set(s.x + dx, y + dy, s.z + dz);
        b.castShadow = true;
        g.add(b);
        const band = new THREE.Mesh(hayGeo, hayBand);
        band.scale.set(1, 9.2, 9.2);
        band.position.copy(b.position);
        g.add(band);
      }
    }
  }
  return g;
}

// ---------------------------------------------------------------- wrecks

function buildWreck(lean: number): THREE.Group {
  const g = new THREE.Group();
  const wood = std("#4a3424");
  const rag = std("#cfc3a0", { side: THREE.DoubleSide, transparent: true, opacity: 0.9 });
  // The broken mast standing up out of the water.
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2, 70, 8), wood);
  mast.position.y = 25;
  const tilt = new THREE.Group();
  tilt.rotation.z = lean;
  tilt.rotation.x = lean * 0.4;
  tilt.add(mast);
  // A snapped yard with a torn sail hanging off it.
  const yard = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 34, 6), wood);
  yard.rotation.z = Math.PI / 2 + 0.35;
  yard.position.y = 42;
  tilt.add(yard);
  const shape = new THREE.Shape();
  shape.moveTo(-15, 0);
  shape.lineTo(13, 0);
  shape.lineTo(10, -14);
  shape.lineTo(4, -8);
  shape.lineTo(-2, -20);
  shape.lineTo(-8, -11);
  shape.lineTo(-14, -16);
  const sail = new THREE.Mesh(new THREE.ShapeGeometry(shape), rag);
  sail.position.set(0, 46, 1);
  sail.rotation.z = 0.35;
  tilt.add(sail);
  // The tip of the bow, just breaking the surface.
  const bow = new THREE.Mesh(new THREE.ConeGeometry(9, 26, 5), wood);
  bow.rotation.set(Math.PI / 2 - 0.5, 0, 0.3);
  bow.position.set(18, -3, -24);
  g.add(tilt, bow);
  // Planks and a barrel floating round it.
  for (let i = 0; i < 5; i++) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(12, 1.2, 3), wood);
    const a = i * 1.7;
    p.position.set(Math.cos(a) * (22 + i * 5), 0.4, Math.sin(a) * (22 + i * 5));
    p.rotation.y = a * 2.3;
    p.name = "float";
    g.add(p);
  }
  // Something glinting down there while there's still loot aboard.
  const glint = new THREE.Mesh(new THREE.SphereGeometry(2.5, 10, 8), new THREE.MeshBasicMaterial({ color: "#fde68a", transparent: true, opacity: 0.85 }));
  glint.position.set(-6, 1.5, 8);
  glint.name = "glint";
  g.add(glint);
  return g;
}

// ---------------------------------------------------------------- the train

function buildLocomotive(): THREE.Group {
  const g = new THREE.Group();
  const black = std("#1c1917", { metalness: 0.5, roughness: 0.5 });
  const red = std("#991b1b");
  const brass = std("#d4a017", { metalness: 0.8, roughness: 0.3 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(30, 3, 11), black);
  base.position.y = 5;
  const boiler = new THREE.Mesh(new THREE.CylinderGeometry(5, 5, 20, 14), black);
  boiler.rotation.z = Math.PI / 2;
  boiler.position.set(4, 11, 0);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(5.3, 5.3, 1.2, 14), brass);
  band.rotation.z = Math.PI / 2;
  band.position.set(8, 11, 0);
  const chimney = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 1.6, 9, 10), black);
  chimney.position.set(11, 19, 0);
  chimney.name = "chimney";
  const cab = new THREE.Mesh(new THREE.BoxGeometry(10, 14, 11), red);
  cab.position.set(-10, 13, 0);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(12, 1.5, 13), black);
  roof.position.set(-10, 20.5, 0);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(1.6, 8, 6), new THREE.MeshBasicMaterial({ color: "#fef3c7" }));
  lamp.position.set(15, 12, 0);
  g.add(base, boiler, band, chimney, cab, roof, lamp);
  addWheels(g, black, [-10, 0, 10]);
  return g;
}

/** An open car with benches: the one you ride in. */
function buildOpenCar(): THREE.Group {
  const g = new THREE.Group();
  const black = std("#1c1917", { metalness: 0.5, roughness: 0.5 });
  const body = std("#14532d");
  const bench = std("#8b5a2b");
  const base = new THREE.Mesh(new THREE.BoxGeometry(28, 3, 12), black);
  base.position.y = 5;
  g.add(base);
  for (const z of [-5.6, 5.6]) {
    const side = new THREE.Mesh(new THREE.BoxGeometry(28, 4, 0.8), body);
    side.position.set(0, 8.5, z);
    g.add(side);
  }
  for (const x of [-13.6, 13.6]) {
    const end = new THREE.Mesh(new THREE.BoxGeometry(0.8, 4, 12), body);
    end.position.set(x, 8.5, 0);
    g.add(end);
  }
  for (const x of [-8, 0, 8]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2, 10), bench);
    b.position.set(x, 7.5, 0);
    g.add(b);
  }
  addWheels(g, black, [-9, 9]);
  return g;
}

function buildCarriage(): THREE.Group {
  const g = new THREE.Group();
  const black = std("#1c1917", { metalness: 0.5, roughness: 0.5 });
  const body = std("#7c2d12");
  const trim = std("#fbbf24");
  const base = new THREE.Mesh(new THREE.BoxGeometry(28, 3, 11), black);
  base.position.y = 5;
  const box = new THREE.Mesh(new THREE.BoxGeometry(26, 11, 11), body);
  box.position.y = 12;
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(26.2, 1.2, 11.2), trim);
  stripe.position.y = 14;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(28, 1.5, 12.5), black);
  roof.position.y = 18.2;
  g.add(base, box, stripe, roof);
  addWheels(g, black, [-9, 9]);
  return g;
}

function addWheels(g: THREE.Group, mat: THREE.Material, xs: number[]) {
  const geo = new THREE.CylinderGeometry(3, 3, 1.5, 12);
  for (const x of xs) {
    for (const z of [-5.5, 5.5]) {
      const w = new THREE.Mesh(geo, mat);
      w.rotation.x = Math.PI / 2;
      w.position.set(x, 3, z);
      g.add(w);
    }
  }
}

/** The loop of track round the town: two rails on wooden sleepers. */
function buildTrack(): THREE.Group {
  const g = new THREE.Group();
  const I = TRAIN_ISLAND;
  const steel = std("#6b7280", { metalness: 0.7, roughness: 0.4 });
  const wood = std("#5b4030");
  for (const off of [-4.5, 4.5]) {
    const rail = new THREE.Mesh(new THREE.TorusGeometry(TRAIN_RADIUS + off, 0.6, 4, 256), steel);
    rail.rotation.x = Math.PI / 2;
    rail.position.set(I.x, BEACH_TOP + 1.6, I.z);
    g.add(rail);
  }
  const n = Math.floor((Math.PI * 2 * TRAIN_RADIUS) / 7);
  const sleepers = new THREE.InstancedMesh(new THREE.BoxGeometry(3, 1, 14), wood, n);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const x = I.x + Math.cos(a) * TRAIN_RADIUS;
    const z = I.z + Math.sin(a) * TRAIN_RADIUS;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -a);
    m.compose(new THREE.Vector3(x, (groundHeight(x, z) ?? BEACH_TOP) + 0.6, z), q, new THREE.Vector3(1, 1, 1));
    sleepers.setMatrixAt(i, m);
  }
  g.add(sleepers);
  return g;
}

// ---------------------------------------------------------------- monkeys

function buildMonkey(pet: boolean): THREE.Group {
  const g = new THREE.Group();
  const fur = std(pet ? "#a0522d" : "#6b4423");
  const face = std("#e0b48a");
  const body = new THREE.Mesh(new THREE.SphereGeometry(3, 10, 8), fur);
  body.scale.set(1.2, 1, 0.9);
  body.position.y = 4;
  const head = new THREE.Mesh(new THREE.SphereGeometry(2.2, 10, 8), fur);
  head.position.set(3, 7, 0);
  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(1.3, 8, 6), face);
  muzzle.position.set(4.8, 6.6, 0);
  const tail = new THREE.Mesh(new THREE.TorusGeometry(3, 0.45, 5, 12, Math.PI * 1.3), fur);
  tail.position.set(-4, 6, 0);
  tail.rotation.y = Math.PI / 2;
  g.add(body, head, muzzle, tail);
  for (const z of [-1.5, 1.5]) {
    for (const x of [-1.5, 1.5]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 3.5, 5), fur);
      leg.position.set(x, 1.5, z);
      leg.name = "leg";
      g.add(leg);
    }
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.8, 6, 5), face);
    ear.position.set(3, 8, z * 1.3);
    g.add(ear);
  }
  if (pet) {
    // A little red neckerchief so you know it's yours.
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.5, 5, 10), std("#dc2626"));
    scarf.position.set(2.2, 5.6, 0);
    scarf.rotation.y = Math.PI / 2;
    g.add(scarf);
  }
  // The sack of loot a thief runs off with.
  const sack = new THREE.Mesh(new THREE.SphereGeometry(1.8, 8, 6), std("#c8a35a"));
  sack.position.set(-1, 8.5, 0);
  sack.name = "sack";
  sack.visible = false;
  g.add(sack);
  g.traverse((o) => {
    if (o instanceof THREE.Mesh) o.castShadow = true;
  });
  return g;
}

// ---------------------------------------------------------------- the view

export class ExtrasView {
  readonly group = new THREE.Group();
  private wrecks: THREE.Group[] = [];
  private train: THREE.Group[];
  private monkeys = new Map<number, THREE.Group>();
  private pet: THREE.Group | null = null;
  private smoke: THREE.Mesh[] = [];
  /** The flag over Blackwater Cove: Skarn's until you take it, then your emblem. */
  private flag: THREE.Mesh;
  private flagCanvas = document.createElement("canvas");
  private flagKey = "";
  /** The carved stones on the clue trail (null for the wreck's tablet), and their glowing runes. */
  private clueStones: ({ group: THREE.Group; rune: THREE.Mesh } | null)[] = [];

  constructor() {
    // Standing stones carved with glowing runes, one on each island on the clue trail.
    const rock = std("#6b7280", { roughness: 1 });
    const runeMat = () => new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 2.2, 2.6), transparent: true, opacity: 0.9 });
    for (const c of CLUES) {
      if (c.island === null) {
        this.clueStones.push(null);
        continue;
      }
      const g = new THREE.Group();
      const y = groundHeight(c.x, c.z) ?? BEACH_TOP;
      const slab = new THREE.Mesh(new THREE.BoxGeometry(9, 26, 4), rock);
      slab.position.y = 12;
      slab.rotation.z = 0.06;
      slab.castShadow = true;
      const cap = new THREE.Mesh(new THREE.DodecahedronGeometry(5), rock);
      cap.position.y = 26;
      const rune = new THREE.Mesh(new THREE.PlaneGeometry(6, 16), runeMat());
      rune.position.set(0, 13, 2.1);
      const back = rune.clone();
      back.position.z = -2.1;
      back.rotation.y = Math.PI;
      rune.add(back);
      back.position.set(0, 0, -4.2);
      g.add(slab, cap, rune);
      g.position.set(c.x, y, c.z);
      g.rotation.y = Math.atan2(c.x, c.z);
      this.group.add(g);
      this.clueStones.push({ group: g, rune });
    }
    // The flagpole on Blackwater Cove's hill.
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2.4, 170, 8), std("#5b4030"));
    const px = HAVEN.hill.x;
    const pz = HAVEN.hill.z;
    const py = groundHeight(px, pz) ?? BEACH_TOP;
    pole.position.set(px, py + 85, pz);
    this.group.add(pole);
    this.flagCanvas.width = 192;
    this.flagCanvas.height = 128;
    const tex = new THREE.CanvasTexture(this.flagCanvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.flag = new THREE.Mesh(new THREE.PlaneGeometry(96, 64, 8, 1), new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: new THREE.Color(0.55, 0.55, 0.55), side: THREE.DoubleSide, roughness: 0.9 }));
    this.flag.position.set(px + 48, py + 136, pz);
    this.group.add(this.flag);
    for (const w of WRECKS) {
      const v = buildWreck(w.lean);
      v.position.set(w.x, 0, w.z);
      v.rotation.y = w.id * 2.1;
      v.scale.setScalar(1.7);
      this.wrecks.push(v);
      this.group.add(v);
    }
    this.group.add(buildTrack());
    this.train = [buildLocomotive(), buildOpenCar(), buildCarriage()];
    for (const c of this.train) {
      c.traverse((o) => {
        if (o instanceof THREE.Mesh) o.castShadow = true;
      });
      this.group.add(c);
    }
    // Puffs of steam from the chimney.
    const puff = new THREE.MeshBasicMaterial({ color: "#e5e7eb", transparent: true, opacity: 0.5, depthWrite: false });
    for (let i = 0; i < 6; i++) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(3, 8, 6), puff);
      this.smoke.push(s);
      this.group.add(s);
    }
  }

  update(sim: Sim, camX: number, camZ: number) {
    const t = sim.time;
    // Whose flag flies over the cove.
    const e = sim.save.coveFreed ? sim.save.emblem : SKARN_FLAG;
    const key = `${e.shape}${e.fg}${e.bg}`;
    if (key !== this.flagKey) {
      this.flagKey = key;
      const c = this.flagCanvas;
      const g = c.getContext("2d")!;
      g.fillStyle = e.bg;
      g.fillRect(0, 0, c.width, c.height);
      drawEmblem(g, c.width / 2, c.height / 2 - 6, c.height * 0.62, e.shape, e.fg);
      ((this.flag.material as THREE.MeshStandardMaterial).map as THREE.CanvasTexture).needsUpdate = true;
    }
    this.flag.rotation.y = Math.sin(t * 1.3) * 0.25;
    // The next clue's runes glow and pulse; read ones fade to a faint gleam.
    this.clueStones.forEach((s, i) => {
      if (!s) return;
      s.group.visible = Math.hypot(s.group.position.x - camX, s.group.position.z - camZ) < 3000;
      const m = s.rune.material as THREE.MeshBasicMaterial;
      const next = i === sim.save.clues && sim.save.coveFreed;
      m.opacity = next ? 0.6 + 0.4 * Math.sin(t * 3) : i < sim.save.clues ? 0.25 : 0.08;
    });
    for (let i = 0; i < this.wrecks.length; i++) {
      const v = this.wrecks[i];
      const w = WRECKS[i];
      v.visible = Math.hypot(w.x - camX, w.z - camZ) < 4000;
      if (!v.visible) continue;
      const glint = v.getObjectByName("glint")!;
      glint.visible = (sim.wreckSpent.get(w.id) ?? 0) <= t;
      glint.scale.setScalar(0.6 + 0.5 * Math.abs(Math.sin(t * 2.2 + i)));
      v.position.y = Math.sin(t * 0.8 + i) * 0.6 - 2;
    }

    // The train.
    const cars = sim.extras.carriages();
    const near = Math.hypot(TRAIN_ISLAND.x - camX, TRAIN_ISLAND.z - camZ) < 3000;
    this.train.forEach((v, i) => {
      v.visible = near;
      const c = cars[i];
      v.position.set(c.x, (groundHeight(c.x, c.z) ?? BEACH_TOP) + 1.5, c.z);
      v.rotation.y = -c.heading;
    });
    const chimney = this.train[0].getObjectByName("chimney")!;
    const top = chimney.getWorldPosition(new THREE.Vector3());
    this.smoke.forEach((s, i) => {
      s.visible = near;
      const k = (t * 0.8 + i / this.smoke.length) % 1;
      const back = cars[0].heading + Math.PI;
      s.position.set(top.x + Math.cos(back) * k * 30, top.y + 3 + k * 16, top.z + Math.sin(back) * k * 30);
      s.scale.setScalar(0.6 + k * 2.2);
      (s.material as THREE.MeshBasicMaterial).opacity = 0.5;
    });

    // Monkeys.
    const live = new Set<number>();
    for (const m of sim.extras.monkeys) {
      live.add(m.id);
      let v = this.monkeys.get(m.id);
      if (!v) {
        v = buildMonkey(false);
        this.monkeys.set(m.id, v);
        this.group.add(v);
      }
      this.poseMonkey(v, m.x, m.z, m.heading, m.state !== "idle", t + m.id);
      v.getObjectByName("sack")!.visible = !!m.carry && (m.carry.gold > 0 || !!m.carry.item);
    }
    for (const [id, v] of this.monkeys) {
      if (live.has(id)) continue;
      this.group.remove(v);
      this.monkeys.delete(id);
    }
    const p = sim.extras.pet;
    if (p && sim.mode === "foot") {
      if (!this.pet) {
        this.pet = buildMonkey(true);
        this.group.add(this.pet);
      }
      this.pet.visible = true;
      this.poseMonkey(this.pet, p.x, p.z, p.heading, true, t);
    } else if (this.pet) this.pet.visible = false;
  }

  private poseMonkey(v: THREE.Group, x: number, z: number, heading: number, running: boolean, t: number) {
    const y = groundHeight(x, z) ?? BEACH_TOP;
    v.position.set(x, y + (running ? Math.abs(Math.sin(t * 14)) * 2 : 0), z);
    v.rotation.y = -heading;
    let i = 0;
    for (const c of v.children) {
      if (c.name !== "leg") continue;
      c.rotation.z = running ? Math.sin(t * 14 + (i % 2) * Math.PI) * 0.7 : 0;
      i++;
    }
  }
}
