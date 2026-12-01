/**
 * The "Realistic graphics" setting's surface detail. Every standard material
 * in the game gets a little extra shading, worked out on the graphics card
 * from where each point is in the world (so it needs no texture files and no
 * UV maps): wood grain on wooden things, fine grain on sand, stone and cloth,
 * blotchy weathering on everything, and bumps that catch the light. With the
 * setting off it costs next to nothing (one uniform check per pixel).
 */
import * as THREE from "three";

/** Shared by every material: how strong the detail is (0 = off), and the detail texture. */
export const realism = {
  uDetail: { value: 0 },
  uDetailMap: { value: null as THREE.Texture | null },
};

/** Seamless value noise on a grid that wraps every `period` cells. */
function wrapNoise(period: number, seed: number) {
  const g = new Float32Array(period * period);
  let s = seed >>> 0;
  for (let i = 0; i < g.length; i++) {
    s = (s * 1664525 + 1013904223) >>> 0;
    g[i] = s / 4294967296;
  }
  const at = (x: number, y: number) => g[(((y % period) + period) % period) * period + (((x % period) + period) % period)];
  return (u: number, v: number) => {
    const x = u * period;
    const y = v * period;
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = x - xi;
    const fy = y - yi;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const a = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * sx;
    const b = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * sx;
    return a + (b - a) * sy;
  };
}

/**
 * The detail texture (tiles seamlessly): red is fine grain (sand, stone,
 * cloth), green is wood grain, blue is big soft blotches of weathering.
 */
function makeDetailMap() {
  const N = 256;
  const c = document.createElement("canvas");
  c.width = N;
  c.height = N;
  const g = c.getContext("2d")!;
  const img = g.createImageData(N, N);
  const n8 = wrapNoise(8, 11);
  const n16 = wrapNoise(16, 22);
  const n32 = wrapNoise(32, 33);
  const n64 = wrapNoise(64, 44);
  const n4 = wrapNoise(4, 55);
  const n2 = wrapNoise(2, 66);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = x / N;
      const v = y / N;
      const fine = n64(u, v) * 0.45 + n32(u, v) * 0.3 + n16(u, v) * 0.25;
      // Wood: rings along one axis, wobbled by noise, with darker knots here and there.
      const warp = n8(u, v * 0.25) * 6 + n32(u, v) * 0.6;
      const rings = 0.5 + 0.5 * Math.sin((u * 18 + warp) * Math.PI * 2);
      const wood = Math.min(1, rings * 0.55 + n64(u * 0.5, v) * 0.3 + 0.15);
      const blotch = n4(u, v) * 0.55 + n8(u, v) * 0.3 + n2(u, v) * 0.15;
      const i = (y * N + x) * 4;
      img.data[i] = Math.round(fine * 255);
      img.data[i + 1] = Math.round(wood * 255);
      img.data[i + 2] = Math.round(blotch * 255);
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 8;
  return t;
}

/** How wooden a material looks from its color: browns are wood. */
function woodiness(m: THREE.MeshStandardMaterial) {
  const hsl = { h: 0, s: 0, l: 0 };
  m.color.getHSL(hsl);
  return hsl.h > 0.02 && hsl.h < 0.13 && hsl.s > 0.2 && hsl.l > 0.08 && hsl.l < 0.55 ? 1 : 0;
}

const VERTEX_PARS = `
varying vec3 vDetailPos;
varying vec3 vDetailNormal;
`;
const VERTEX = `
{
  vec4 dWorld = vec4(transformed, 1.0);
  vec3 dN = objectNormal;
  #ifdef USE_INSTANCING
    dWorld = instanceMatrix * dWorld;
    dN = mat3(instanceMatrix) * dN;
  #endif
  dWorld = modelMatrix * dWorld;
  vDetailPos = dWorld.xyz;
  vDetailNormal = normalize(mat3(modelMatrix) * dN);
}
`;
const FRAGMENT_PARS = `
uniform float uDetail;
uniform float uWood;
uniform sampler2D uDetailMap;
varying vec3 vDetailPos;
varying vec3 vDetailNormal;
float detailH = 0.5;
float detailBlotch = 0.5;
vec3 detailSample(float scale) {
  vec3 bw = pow(abs(normalize(vDetailNormal)), vec3(4.0));
  bw /= (bw.x + bw.y + bw.z);
  vec3 p = vDetailPos * scale;
  return texture2D(uDetailMap, p.zy).rgb * bw.x + texture2D(uDetailMap, p.xz).rgb * bw.y + texture2D(uDetailMap, p.xy).rgb * bw.z;
}
vec3 detailPerturb(vec3 surfPos, vec3 surfNorm, vec2 dHdxy, float faceDir) {
  vec3 sx = dFdx(surfPos);
  vec3 sy = dFdy(surfPos);
  vec3 r1 = cross(sy, surfNorm);
  vec3 r2 = cross(surfNorm, sx);
  float det = dot(sx, r1) * faceDir;
  vec3 grad = sign(det) * (dHdxy.x * r1 + dHdxy.y * r2);
  return normalize(abs(det) * surfNorm - grad);
}
`;
const FRAGMENT_COLOR = `
if (uDetail > 0.0) {
  // Two scales of grain (fine up close, coarser further), wood rings, and broad weathering.
  vec3 near = detailSample(0.32);
  vec3 mid = detailSample(0.06);
  detailBlotch = detailSample(0.004).b;
  float grain = near.r * 0.55 + mid.r * 0.45;
  float rings = mix(mid.g, detailSample(0.14).g, 0.5);
  detailH = mix(grain, rings, uWood);
  float shade = (0.86 + 0.28 * detailH) * (0.88 + 0.24 * detailBlotch);
  diffuseColor.rgb *= mix(1.0, shade, uDetail);
}
`;
const FRAGMENT_ROUGH = `
if (uDetail > 0.0) roughnessFactor = clamp(roughnessFactor * mix(1.0, 0.75 + 0.5 * detailBlotch, uDetail), 0.04, 1.0);
`;
const FRAGMENT_NORMAL = `
if (uDetail > 0.0) {
  vec2 dH = vec2(dFdx(detailH), dFdy(detailH)) * uDetail * 0.3;
  normal = detailPerturb(-vViewPosition, normal, dH, faceDirection);
}
`;

let installed = false;

/** Hook every MeshStandardMaterial (once, before anything is drawn). */
export function installRealism() {
  if (installed) return;
  installed = true;
  realism.uDetailMap.value = makeDetailMap();
  const proto = THREE.MeshStandardMaterial.prototype;
  proto.onBeforeCompile = function (this: THREE.MeshStandardMaterial, shader) {
    // Glass, glows and see-through things stay as they are.
    if (this.transparent) return;
    shader.uniforms.uDetail = realism.uDetail;
    shader.uniforms.uDetailMap = realism.uDetailMap;
    shader.uniforms.uWood = { value: woodiness(this) };
    shader.vertexShader = shader.vertexShader.replace("#include <common>", `#include <common>\n${VERTEX_PARS}`).replace("#include <project_vertex>", `#include <project_vertex>\n${VERTEX}`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAGMENT_PARS}`)
      .replace("#include <map_fragment>", `#include <map_fragment>\n${FRAGMENT_COLOR}`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>\n${FRAGMENT_ROUGH}`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\n${FRAGMENT_NORMAL}`);
  };
  proto.customProgramCacheKey = function (this: THREE.MeshStandardMaterial) {
    return this.transparent ? "plain" : "detail";
  };
}
