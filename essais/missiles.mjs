// missiles : le geste est prepare, puis lache a differents moments avant l'impact. Combien de missiles passent a cote ?
import {mk,ctl} from './sim.mjs'; import * as THREE from 'three';
const {g,E}=mk(); const w=g.w,V=THREE.Vector3; g.on.end=()=>{};
const pose=()=>{ g.begin('combat'); g.state='jeu'; g.waveT=1e9; const B=g.player.body; B.place(0,1500,3000,.4,240); g.player.vol.reset(B); g.in.gaz=.55; for(const p of [...w.ailiers]) w.remove(p); return B; };
// chaque geste : commandes selon M (secondes avant l'impact) avant le declic, puis selon d (secondes depuis le declic) ; t0 : instant du declic avant l'impact
const G={
 'cobra':          { av:(M,t0)=>M<t0+.9?{gaz:0}:{gaz:.55}, ap:d=>d<.7?{gaz:0,sy:1}:d<1.6?{gaz:0}:{gaz:.9} },
 'kulbit':         { av:(M,t0)=>M<t0+.9?{gaz:0}:{gaz:.55}, ap:d=>d<1.3?{gaz:0,sy:1}:{gaz:.9} },
 'chandelle':      { av:(M,t0)=>M<t0+.5?{gaz:0,sy:1}:M<t0+1.4?{gaz:0}:{gaz:.55}, ap:d=>d<2?{gaz:1,sy:d<.2?1:0}:{gaz:.7} },
 'glissade breve': { av:(M,t0)=>M<t0+.8?{gaz:0,sx:1}:M<t0+1.4?{gaz:.5,sx:1}:{gaz:.55}, ap:d=>d<.8?{gaz:1,sx:1}:{gaz:.9} },
 'glissade tenue': { av:(M,t0)=>M<t0+.8?{gaz:0,sx:1}:M<t0+1.4?{gaz:.5,sx:1}:{gaz:.55}, ap:d=>d<3?{gaz:1,sx:1}:{gaz:.9} },
 'tonneau':        { av:(M,t0)=>M<t0+1?{gaz:1}:{gaz:.55}, ap:d=>({gaz:1,sx:d<.1||d>.2&&d<.3?1:0}) },
 'leurres':        { av:()=>({gaz:.55}), ap:()=>({gaz:.55}), fl:1 },
 'rien':           { av:()=>({gaz:.55}), ap:()=>({gaz:.55}) },
 'virage':         { av:()=>({gaz:.55}), ap:()=>({gaz:.9,sx:1}) } };
for(const haut of [0,1]) for(const k of haut?['cobra','chandelle','glissade tenue']:Object.keys(G)){ let res=''; for(const t0 of [3,2.5,2.2,1.9,1.6,1.3,1.1,.8,.5,.25]){ let ok=0,n=12; for(let i=0;i<n;i++){ const B=pose(); w.vMis=580; const an=i*.52+.4,d=haut?1300:1900,h=haut?1300:((i%3)-1)*120; const q={team:1,type:'sol',body:{q:new THREE.Quaternion(),vel:new V(0,0,0),up:new V(0,1,0),fwd:new V(-Math.sin(an),0,Math.cos(an)),v:250},local:(x,y,z,o)=>o.set(B.pos.x+Math.sin(an)*d,1500+h,B.pos.z-Math.cos(an)*d)}; const m=w.launch(q,g.player); let t1=null; for(let t=0;t<12*60&&!m.dead;t++){ const M=m.tgt?w.tti(m,g.player):99; if(t1===null&&M<t0){ t1=t; if(G[k].fl) g.in.edge.flare=true; } g.update(1/60,ctl(t1===null?G[k].av(M,t0):G[k].ap((t-t1)/60))); E.time+=1/60; } if(g.player.hp>99) ok++; } res+=` ${String(t0).padStart(4)}s:${String(ok).padStart(2)}`; } console.log((haut?'missile venu d\'en haut, ':'')+k.padEnd(15),'pares sur 12 :',res); }
