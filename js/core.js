// Outils communs : passes plein ecran, cibles de rendu, uniforms partages, petites maths.
import * as THREE from 'three';
export { THREE };

export const WORLD = 24576;      // cote de la carte en metres
export const HALF = WORLD / 2;

export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const DEG = Math.PI / 180;
export const rand = (a = 1, b = 0) => b + Math.random() * (a - b);
export const randn = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;

// Uniforms partages par tous les shaders : les objets {value} sont references, jamais copies.
export const U = {
  uTime: { value: 0 }, uDt: { value: 0.016 }, uFrame: { value: 0 },
  uCam: { value: new THREE.Vector3() },
  uRay: { value: new THREE.Matrix3() }, uCamD: { value: new THREE.Vector3() }, uPrevVP: { value: new THREE.Matrix4() },
  uNear: { value: 1 }, uFar: { value: 160000 },
  uRes: { value: new THREE.Vector2(1, 1) },
  uSunDir: { value: new THREE.Vector3(0.3, 0.4, 0.85).normalize() },
  uSunCol: { value: new THREE.Vector3(5, 4.6, 4) },
  uSkyLut: { value: null }, uEnvF: { value: null },
  uShape: { value: null }, uDetail: { value: null }, uWeather: { value: null },
  uCloudSh: { value: null }, uCloudShC: { value: new THREE.Vector3(0, 0, 1 / 36000) },
  uWind: { value: new THREE.Vector3() },
  uCloud: { value: new THREE.Vector4(1150, 2700, 0.55, 0.040) }, // base, sommet, couverture, extinction
  uTrou: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uTrouD: { value: new THREE.Vector4(0, 1, 0, 0) }, // trous perces dans la couche par les avions (centre dans le repere du vent, rayon) ; axe de la lumiere, force des rayons
  uSil: { value: Array.from({ length: 14 }, () => new THREE.Vector4()) }, uSilC: { value: new THREE.Vector4() }, // sillage de l'avion dans les nuages : points (repere du vent) et rayons, sphere englobante
  uImm: { value: 0 }, uHSol: { value: null }, uVoile: { value: new THREE.Vector4() }, // avion dans la couche ; soleil recu par l'avion ; voile blanc de la percee
  uNu: { value: new THREE.Vector4(720, 1, 1, 0) },              // nappe : epaisseur ; tours : quantite, hauteur
  uClair: { value: new THREE.Vector4(0, 0, 0, 9500) },          // clairiere sans tours, pour la lecon : centre, force, rayon
  uSunSol: { value: new THREE.Vector3(0.5, 0.7, 0.5) },         // soleil des ombres longues du relief : celui que l'on verra sous les nuages
  uSunHi: { value: new THREE.Vector3(5, 4.6, 4) },              // soleil vu a cinq kilometres d'altitude
  uFog: { value: new THREE.Vector4(4.6e-5, 900, 0.0, 0.0) },     // densite, echelle verticale, recul, brume basse
  uFogCol: { value: new THREE.Vector3(1, 1, 1) },
  uNight: { value: 0 }, uFond: { value: 1 }, uMou: { value: 0 }, // gain de la lumiere du ciel sur le sol, et roche mouillee, selon l'ambiance
  uNoise: { value: null }, uBlue: { value: null }, uWaves: { value: null },
  uHeight: { value: null }, uNrm: { value: null }, uMask: { value: null }, uRiver: { value: null }, uFlow: { value: null }, uSunH: { value: null }, uHLo: { value: null }, uFwd: { value: new THREE.Vector3(0, 0, -1) },
  uTexA: { value: null }, uTexN: { value: null }, uH4: { value: null }, uAux: { value: null },
  uHT: { value: null }, uT0: { value: null }, uT1: { value: null }, uT2: { value: null }, uGlob: { value: null }, uGlobN: { value: null }, uGlobL: { value: null }, // tuiles du sol, carte d'ensemble
  uPage: { value: null }, uPageO: { value: new THREE.Vector4() },
  uPlaneSh: { value: null }, uPlaneShM: { value: new THREE.Matrix4() }, uPlanePos: { value: new THREE.Vector3(0, 1e5, 0) }, uPlaneShOn: { value: 0 },
  uExpT: { value: null }, uExp: { value: 1 },                  // exposition mesuree a l'image precedente ; reglage de l'ambiance
  uFeu: { value: new THREE.Vector4(0, 0, 0, 0) },              // lueur des tuyeres du joueur sur ce qui les entoure : position, force
  uFlash: { value: new THREE.Vector4(0, 0, 0, 0) }, uFlashCol: { value: new THREE.Vector3(0, 0, 0) },
};

export const pick = (...names) => { const o = {}; for (const n of names) o[n] = U[n]; return o; };

export function mat(opts) {
  if (globalThis.__prog) globalThis.__prog.push([opts.vertexShader, opts.fragmentShader, opts.defines || {}]);
  return new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, ...opts });
}

const tri = new THREE.BufferGeometry();
tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const cam0 = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
export const VS_FULL = `
in vec3 position; out vec2 vUv;
void main(){ vUv = position.xy*.5+.5; gl_Position = vec4(position.xy, 0., 1.); }`;

export class Pass {
  constructor(fs, uniforms = {}, defines = {}, extra = {}) {
    this.material = mat({ vertexShader: VS_FULL, fragmentShader: fs, uniforms, defines, ...extra });
    this.mesh = new THREE.Mesh(tri, this.material); this.mesh.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = false; this.scene.add(this.mesh);
    this.u = uniforms;
  }
  render(r, target, layer = 0) { r.setRenderTarget(target, layer); r.jette = !this.garde; r.render(this.scene, cam0); }
}

export function rt(w, h, o = {}) {
  return new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), {
    type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    depthBuffer: false, stencilBuffer: false, generateMipmaps: false, colorSpace: THREE.NoColorSpace, ...o,
  });
}
