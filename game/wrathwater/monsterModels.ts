/**
 * The sea monsters' models: serpents and eels (coils arching out of the
 * water), a shark, crabs, turtles, jellyfish and a kraken. Each is built at
 * its kind's size and color, and posed every frame from how far it has risen
 * out of the sea.
 */
import * as THREE from "three";
import type { Monster, MonsterKind } from "./hazards";

const mat = (color: string | THREE.Color, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.15, ...extra });
const darker = (c: string, k = 0.6) => new THREE.Color(c).multiplyScalar(k);

function eyes(g: THREE.Object3D, x: number, y: number, z: number, r: number, color = new THREE.Color(3, 2.2, 0.2)) {
  const m = new THREE.MeshBasicMaterial({ color });
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), m);
    e.position.set(x, y, z * s);
    g.add(e);
  }
}

/** A serpent (or, thinner and glowing, an eel): a head and seven coils. */
function buildSerpent(color: string, eel: boolean) {
  const g = new THREE.Group();
  const scales = mat(color, eel ? { emissive: new THREE.Color(color), emissiveIntensity: 0.6 } : {});
  for (let i = 0; i < 7; i++) {
    const seg = new THREE.Mesh(new THREE.SphereGeometry((eel ? 18 : 30) - i * (eel ? 1.6 : 2.4), 16, 12), scales);
    seg.name = "seg";
    g.add(seg);
  }
  const head = new THREE.Group();
  head.name = "head";
  head.scale.setScalar(eel ? 1.2 : 1.8);
  const skull = new THREE.Mesh(new THREE.BoxGeometry(38, 16, 20), scales);
  const jaw = new THREE.Mesh(new THREE.BoxGeometry(34, 6, 18), mat(darker(color)));
  jaw.position.set(2, -10, 0);
  jaw.rotation.z = -0.25;
  eyes(head, 12, 5, 8, 2.4, eel ? new THREE.Color(0.6, 2.5, 3) : undefined);
  for (let i = 0; i < 6; i++) {
    const fang = new THREE.Mesh(new THREE.ConeGeometry(1.2, 6, 5), mat("#f5f5f4"));
    fang.position.set(16 - i * 4, -8, i % 2 ? 6 : -6);
    fang.rotation.z = Math.PI;
    head.add(fang);
  }
  head.add(skull, jaw);
  g.add(head);
  return g;
}

/** A shark: long grey body, the dorsal fin cutting the water first. */
function buildShark(color: string) {
  const g = new THREE.Group();
  const skin = mat(color);
  const body = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), skin);
  body.scale.set(70, 20, 22);
  const belly = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), mat("#e5e7eb"));
  belly.scale.set(60, 12, 18);
  belly.position.y = -8;
  const fin = new THREE.Mesh(new THREE.ConeGeometry(14, 48, 4), skin);
  fin.position.set(-4, 34, 0);
  fin.rotation.z = -0.35;
  fin.scale.z = 0.3;
  const tail = new THREE.Mesh(new THREE.ConeGeometry(14, 30, 4), skin);
  tail.name = "tail";
  tail.position.set(-74, 6, 0);
  tail.rotation.z = Math.PI / 2 + 0.3;
  tail.scale.z = 0.3;
  for (const s of [-1, 1]) {
    const side = new THREE.Mesh(new THREE.ConeGeometry(7, 26, 4), skin);
    side.position.set(14, -10, 20 * s);
    side.rotation.x = (Math.PI / 2) * s;
    side.scale.z = 0.3;
    g.add(side);
  }
  // Rows of teeth in an open jaw.
  const jaw = new THREE.Mesh(new THREE.BoxGeometry(18, 3, 16), mat("#7f1d1d"));
  jaw.position.set(64, -4, 0);
  eyes(g, 54, 6, 12, 2, new THREE.Color(0.1, 0.1, 0.1));
  g.add(body, belly, fin, tail, jaw);
  return g;
}

/** A crab: a wide shell on six legs, two huge claws raised. */
function buildCrab(color: string, crowned: boolean) {
  const g = new THREE.Group();
  const shell = mat(color, { roughness: 0.45 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 10), shell);
  body.scale.set(46, 18, 56);
  g.add(body);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(3, 2, 50, 6), shell);
      leg.name = "leg";
      leg.position.set(-14 + i * 14, -6, 54 * s);
      leg.rotation.x = -0.9 * s;
      g.add(leg);
    }
    const arm = new THREE.Group();
    arm.name = "claw";
    arm.position.set(40, 10, 34 * s);
    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(5, 6, 40, 8), shell);
    forearm.rotation.z = -0.8;
    forearm.position.set(12, 14, 0);
    const pincer = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), shell);
    pincer.scale.set(26, 14, 12);
    pincer.position.set(30, 32, 0);
    const finger = new THREE.Mesh(new THREE.ConeGeometry(5, 26, 6), mat(darker(color, 0.5)));
    finger.rotation.z = -Math.PI / 2;
    finger.position.set(52, 36, 0);
    arm.add(forearm, pincer, finger);
    g.add(arm);
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 14, 6), shell);
    stalk.position.set(34, 20, 10 * s);
    g.add(stalk);
  }
  eyes(g, 34, 28, 10, 3, new THREE.Color(0.05, 0.05, 0.05));
  if (crowned) {
    // A crown of coral.
    const coral = mat("#f472b6", { emissive: new THREE.Color("#be185d"), emissiveIntensity: 0.4 });
    for (let i = 0; i < 7; i++) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(4, 22, 6), coral);
      const a = (i / 7) * Math.PI * 2;
      spike.position.set(Math.cos(a) * 18, 24, Math.sin(a) * 22);
      g.add(spike);
    }
  }
  return g;
}

/** A turtle: a domed shell (rocks and trees growing on the biggest), head and flippers. */
function buildTurtle(color: string, overgrown: boolean) {
  const g = new THREE.Group();
  const shellMat = mat(color, { roughness: 0.9 });
  const skin = mat(darker(color, 0.75));
  const shell = new THREE.Mesh(new THREE.SphereGeometry(60, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), shellMat);
  shell.scale.set(1.2, 0.6, 1);
  // Plates on the shell.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(12, 14, 4, 6), mat(darker(color, 0.8), { roughness: 0.95 }));
    plate.position.set(Math.cos(a) * 34, 26, Math.sin(a) * 28);
    plate.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5);
    g.add(plate);
  }
  const head = new THREE.Mesh(new THREE.SphereGeometry(18, 14, 10), skin);
  head.name = "head";
  head.scale.set(1.4, 1, 1);
  head.position.set(82, 6, 0);
  eyes(g, 98, 14, 9, 2.6, new THREE.Color(2, 1.2, 0.2));
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const fl = new THREE.Mesh(new THREE.BoxGeometry(40, 4, 18), skin);
      fl.name = "flipper";
      fl.position.set(36 * sx, -4, 58 * sz);
      fl.rotation.y = 0.5 * sx * sz;
      g.add(fl);
    }
  }
  g.add(shell, head);
  if (overgrown) {
    const rock = mat("#78716c", { roughness: 1 });
    for (let i = 0; i < 5; i++) {
      const r = new THREE.Mesh(new THREE.DodecahedronGeometry(10 + i * 2), rock);
      r.position.set(-30 + i * 14, 34 + (i % 2) * 4, (i % 3) * 12 - 12);
      g.add(r);
    }
    const trunk = mat("#5b4030");
    const leaf = mat("#3f6212");
    for (const [x, z] of [[-10, 8], [16, -14]]) {
      const t = new THREE.Mesh(new THREE.CylinderGeometry(2, 3, 36, 6), trunk);
      t.position.set(x, 52, z);
      const top = new THREE.Mesh(new THREE.ConeGeometry(14, 22, 7), leaf);
      top.position.set(x, 72, z);
      g.add(t, top);
    }
  }
  return g;
}

/** A jellyfish: a glowing bell with trailing tendrils. */
function buildJelly(color: string) {
  const g = new THREE.Group();
  const glow = new THREE.MeshStandardMaterial({ color, emissive: new THREE.Color(color), emissiveIntensity: 0.9, transparent: true, opacity: 0.7, roughness: 0.2 });
  const bell = new THREE.Mesh(new THREE.SphereGeometry(40, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), glow);
  bell.name = "bell";
  bell.scale.set(1, 0.8, 1);
  const inner = new THREE.Mesh(new THREE.SphereGeometry(20, 14, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.6) }));
  inner.position.y = 10;
  g.add(bell, inner);
  const tendril = new THREE.MeshStandardMaterial({ color, emissive: new THREE.Color(color), emissiveIntensity: 0.7, transparent: true, opacity: 0.6 });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const t = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 0.4, 70, 5), tendril);
    t.name = "tendril";
    t.position.set(Math.cos(a) * 28, -34, Math.sin(a) * 28);
    t.userData.a = a;
    g.add(t);
  }
  return g;
}

/** A kraken: a great mantle rising out of the sea, ringed by arching tentacles. */
function buildKraken(color: string) {
  const g = new THREE.Group();
  const skin = mat(color, { roughness: 0.5 });
  const mantle = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 14), skin);
  mantle.scale.set(32, 70, 32);
  mantle.position.y = 40;
  const fin = new THREE.Mesh(new THREE.ConeGeometry(30, 30, 4), skin);
  fin.position.y = 112;
  fin.scale.z = 0.25;
  eyes(g, 26, 18, 16, 5, new THREE.Color(3, 2.6, 0.4));
  g.add(mantle, fin);
  for (let i = 0; i < 8; i++) {
    const arm = new THREE.Group();
    arm.name = "arm";
    arm.userData.a = (i / 8) * Math.PI * 2;
    for (let j = 0; j < 14; j++) {
      const seg = new THREE.Mesh(new THREE.SphereGeometry(12 - j * 0.6, 10, 8), skin);
      seg.name = "seg";
      arm.add(seg);
    }
    g.add(arm);
  }
  return g;
}

export function buildMonster(k: MonsterKind): THREE.Group {
  let g: THREE.Group;
  switch (k.shape) {
    case "serpent":
    case "eel":
      // Serpents are posed in world space, segment by segment (sized there).
      g = buildSerpent(k.color, k.shape === "eel");
      g.userData.serpent = true;
      g.children.forEach((c) => c.scale.multiplyScalar(k.size));
      return g;
    case "shark":
      g = buildShark(k.color);
      break;
    case "crab":
      g = buildCrab(k.color, k.tier === "deadly");
      break;
    case "turtle":
      g = buildTurtle(k.color, k.tier === "deadly");
      break;
    case "jelly":
      g = buildJelly(k.color);
      break;
    case "kraken":
      g = buildKraken(k.color);
      break;
  }
  const outer = new THREE.Group();
  g.name = "body";
  g.scale.setScalar(k.size);
  outer.add(g);
  return outer;
}

/** Place and animate a monster: how far it's risen out of the sea, which way it faces, and its limbs. */
export function poseMonster(v: THREE.Group, m: Monster, k: MonsterKind, t: number) {
  const s = k.size;
  if (v.userData.serpent) {
    // Arcing coils behind the head, rising out of the sea.
    const segs = v.children.filter((o) => o.name === "seg");
    const up = k.shape === "eel" ? 0.8 : 1;
    segs.forEach((seg, i) => {
      const back = i * (k.shape === "eel" ? 34 : 50) * s;
      const wave = Math.sin(t * (k.shape === "eel" ? 5 : 3) - i * 0.9);
      seg.position.set(m.x - Math.cos(m.heading) * back, ((m.rise * 110 * up - i * 8) * (0.6 + 0.4 * wave) - 45) * s, m.z - Math.sin(m.heading) * back);
    });
    const head = v.getObjectByName("head")!;
    head.position.set(m.x + Math.cos(m.heading) * 45 * s, (m.rise * 130 * up - 30) * s, m.z + Math.sin(m.heading) * 45 * s);
    head.rotation.y = -m.heading;
    return;
  }
  const body = v.getObjectByName("body")!;
  // How high each shape stands out of the water when fully up (in its own units).
  const lift = { shark: [26, -30], crab: [26, -40], turtle: [20, -45], jelly: [40, -60], kraken: [10, -120], serpent: [0, 0], eel: [0, 0] }[k.shape];
  v.position.set(m.x, (m.rise * (lift[0] - lift[1]) + lift[1]) * s, m.z);
  v.rotation.y = -m.heading;
  const up = m.rise > 0.6;
  switch (k.shape) {
    case "shark":
      body.getObjectByName("tail")!.rotation.y = Math.sin(t * 8) * 0.4;
      v.rotation.z = up ? Math.sin(t * 2) * 0.08 : 0;
      break;
    case "crab":
      body.children.forEach((c, i) => {
        if (c.name === "claw") c.rotation.z = up ? 0.3 + Math.sin(t * 4 + i) * 0.35 : 0;
        if (c.name === "leg") c.rotation.z = Math.sin(t * 6 + i) * 0.25;
      });
      break;
    case "turtle":
      body.children.forEach((c, i) => {
        if (c.name === "flipper") c.rotation.x = Math.sin(t * 2 + i) * 0.4;
      });
      body.getObjectByName("head")!.position.y = 6 + Math.sin(t * 1.5) * 4;
      break;
    case "jelly": {
      const pulse = 1 + Math.sin(t * 2.4) * 0.08;
      body.getObjectByName("bell")!.scale.set(pulse, 0.8 / pulse, pulse);
      body.children.forEach((c) => {
        if (c.name === "tendril") c.rotation.set(Math.sin(t * 2 + c.userData.a) * 0.3, 0, Math.cos(t * 1.7 + c.userData.a) * 0.3);
      });
      break;
    }
    case "kraken":
      body.children.forEach((arm) => {
        if (arm.name !== "arm") return;
        const a = arm.userData.a as number;
        arm.children.forEach((seg, j) => {
          // Each tentacle arches up out of the sea and curls back down.
          const r = 26 + j * 11;
          const h = Math.sin((j / 13) * Math.PI) * 95 * m.rise + Math.sin(t * 2.5 + a * 3 + j * 0.45) * 8 * (j / 13) - 28;
          seg.position.set(Math.cos(a + Math.sin(t + j * 0.3) * 0.15) * r, h, Math.sin(a + Math.sin(t + j * 0.3) * 0.15) * r);
        });
      });
      break;
  }
}
