// Banc d'essai sans affichage : le vrai relief et les vraies regles, un moteur d'image factice. Les autres essais s'en servent.
import fs from 'fs'; import * as THREE from 'three'; import { Ground } from '../js/terrain.js'; import { Game } from '../js/game.js'; 
export function loadGround(){ const b=fs.readFileSync(new URL('./relief.u16',import.meta.url)); return new Ground(new Uint16Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.length))); } // prepare par relief.py
const nop=()=>{}; export function mk(){ const ground=loadGround(); const E={ terrain:{ground,visite:nop}, solid:new THREE.Scene(), fx:new THREE.Scene(), cam:new THREE.PerspectiveCamera(62,16/9,1,1e5), time:0, jump:nop, etage:nop, vent:new THREE.Vector3(), prevCam:new THREE.Vector3(), heroPrev:new THREE.Matrix4(), post:{A:{depthTexture:null}}, mob:[], clouds:{dessus:()=>1500,relever:nop}, capArrivee:1 };
 const rib={open:o=>({...o}),push:nop,close:nop}, FX={rib,jetAilier:nop,puffs:{add:nop},sparks:{draw:nop,spawn:nop}, decaler:nop,explosion:nop,hero:nop,flash:nop}; const view=()=>({group:new THREE.Group(),surfaces:nop,heat:{value:0},dmg:{value:0},wet:{value:0},tag:{value:.25},shadow:nop}); const H={plane:view,missile:()=>{ const o=new THREE.Object3D(); o.material={uniforms:{uTag:{value:.25}}}; return o; }}; const A=new Proxy({},{get:()=>nop}); const I={src:'tactile',gaz:.55,locked:false,k:new Set(),edge:{},take(n){const v=this.edge[n];this.edge[n]=false;return v;}}; const SC={gt:[0,1,2].map(()=>{const o=new THREE.Group();o.u={uC:{value:new THREE.Vector3()},uDepth:{value:null}};return o;}),update:nop};
 const g=new Game(E,FX,H,SC,A,I); return {g,E,I}; }
export const ctl=o=>({src:'tactile',sx:0,sy:0,gaz:undefined,up:0,dn:0,wheel:0,ab:0,brake:0,fire:false,look:false,kRoll:0,kPitch:0,kYaw:0,pad:null,...o});
// gestes d'un pilote : commandes a l'instant t (secondes) depuis le debut du geste, ou null quand il est fini
export const GESTES = {
  cobra: t => t < 0.75 ? { gaz: 0, sx: 0, sy: t > 0.1 ? 1 : 0 } : t < 1.7 ? { gaz: 0, sx: 0, sy: 0 } : null,
  chandelle: t => t < 0.55 ? { gaz: 0, sx: 0, sy: t > 0.1 ? 1 : 0 } : t < 2.2 ? { gaz: 1, sx: 0, sy: t < 0.75 ? 1 : 0 } : null,
  kulbit: t => t < 1.3 ? { gaz: t < 1.15 ? 0 : 1, sx: 0, sy: t > 0.1 ? 1 : 0 } : t < 2.4 ? { gaz: 1, sx: 0, sy: 0 } : null,
  tranche: (t, s = 1) => t < 0.4 ? { sx: s, sy: 0, gaz: 0.55 } : t < 0.6 ? { sx: s, sy: 0, gaz: 0 } : t < 1.8 ? { sx: s, sy: 0, gaz: 1 } : t < 2.4 ? { sx: 0, sy: 0, gaz: 1 } : null,
  tonneau: (t, s = 1) => t < 0.15 ? { gaz: 1, sx: 0, sy: 0 } : t < 0.65 ? { gaz: 1, sy: 0, sx: t < 0.25 || t > 0.35 && t < 0.45 ? s : 0 } : t < 1.4 ? { gaz: 1, sx: 0, sy: 0 } : null,
};
