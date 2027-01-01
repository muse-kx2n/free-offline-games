/* Timber Empire 3D Lab — Three.js realistic rendering prototype (timber-3d-1).
   Bundled with esbuild to game.js (classic IIFE script: file:// APK-safe, no CDN). */
import * as THREE from 'three';
const E = window.Timber3DEngine;
const $ = id => document.getElementById(id);
const SAVE_KEY = 'timber-3d-save-v1';
let state = E.restore(localStorage.getItem(SAVE_KEY) || '');
window.__saveNow = () => { try { localStorage.setItem(SAVE_KEY, E.serialize(state)); } catch (e) {} };
setInterval(window.__saveNow, 5000);

// ---------- renderer / scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
let pixelCap = Math.min(devicePixelRatio || 1, 1.25) // ChatGPT DPR budget (stricter than Mistral 1.5);
renderer.setPixelRatio(pixelCap);
renderer.setSize(innerWidth, innerHeight);
// Mistral verdict: no shadowmaps / no post-processing. Blob shadows + baked-feel lighting.
renderer.shadowMap.enabled = false;
renderer.outputColorSpace = THREE.SRGBColorSpace;
$('gl').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xcfe4ee, 55, 165);
const camera = new THREE.PerspectiveCamera(52, innerWidth / innerHeight, 0.1, 400);

// sky dome (gradient shader, no texture download)
scene.add(new THREE.Mesh(new THREE.SphereGeometry(300, 24, 12), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  vertexShader: 'varying vec3 vP; void main(){vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: 'varying vec3 vP; void main(){float h=normalize(vP).y; vec3 c=mix(vec3(.93,.96,.98),vec3(.35,.62,.88),smoothstep(0.,.55,h)); c=mix(vec3(.98,.90,.76),c,smoothstep(-.08,.12,h)); gl_FragColor=vec4(c,1.);}'
})));
const sun = new THREE.DirectionalLight(0xfff1d6, 3.1);
sun.position.set(45, 62, 25);
scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight(0xbfd9ee, 0x4a5a3a, 0.85));

// Mistral v1: NO image textures. Procedural vertex colours + flat-shaded low-poly only.
const rnd = (a, b) => a + Math.random() * (b - a);
function vertexPaint(geo, fn){ const pos=geo.attributes.position, col=[];
  for(let i=0;i<pos.count;i++){ const c=fn(pos.getX(i),pos.getY(i),pos.getZ(i)); col.push(c.r,c.g,c.b); }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col,3)); return geo; }
const _c=new THREE.Color();
// ---------- ground / pond / path ----------
const groundGeo = vertexPaint(new THREE.PlaneGeometry(176, 176, 64, 64), (x, y) => {
  const n = Math.sin(x * 0.55) * Math.cos(y * 0.47) + Math.sin((x + y) * 0.21) + rnd(-0.35, 0.35);
  return _c.setHSL(0.26 + ((n + 2) / 4) * 0.05, 0.42, 0.19 + ((n + 2) / 4) * 0.11).clone(); });
const ground = new THREE.Mesh(groundGeo, new THREE.MeshLambertMaterial({ vertexColors: true }));
ground.rotation.x = -Math.PI / 2; scene.add(ground);
const pond = new THREE.Mesh(new THREE.CircleGeometry(8, 36),
  new THREE.MeshPhongMaterial({ color: 0x3d7ea6, shininess: 140, specular: 0xcfeaff, transparent: true, opacity: 0.92 }));
pond.rotation.x = -Math.PI / 2; pond.position.set(26, 0.03, 22); scene.add(pond);
const path = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 46), new THREE.MeshLambertMaterial({ color: 0x9a7d58 }));
path.rotation.x = -Math.PI / 2; path.position.set(0, 0.02, 24); scene.add(path);

// ---------- forest: instanced pines (1 draw call per part) ----------
const trees = state.trees, N = trees.length;
const dummy = new THREE.Object3D();
const barkMat = new THREE.MeshLambertMaterial({ color: 0x6b4a30 });
const trunkIM = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22, 0.38, 3.4, 7), barkMat, N);
const leafMats = [0x2e5d33, 0x38693a, 0x2a5230].map(c => new THREE.MeshLambertMaterial({ color: c, flatShading: true }));
const coneIMs = [0, 1, 2].map(i => new THREE.InstancedMesh(
  new THREE.ConeGeometry(2.15 - i * 0.52, 3.1, 8), leafMats[i], N));
[trunkIM, ...coneIMs].forEach(m => { m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); });
// per-instance colour variation (vertex-colour feel, zero texture bytes)
trees.forEach((t,i)=>{ trunkIM.setColorAt(i,_c.setHSL(0.07,0.42,rnd(0.20,0.32)));
  coneIMs.forEach((m,k)=>m.setColorAt(i,_c.setHSL(0.33+rnd(-0.03,0.03),rnd(0.38,0.55),0.20+k*0.045+rnd(-0.03,0.03)))); });
[trunkIM,...coneIMs].forEach(m=>{ if(m.instanceColor) m.instanceColor.needsUpdate=true; });
// blob shadows: one instanced dark disc per tree + avatar/cows handled by same mesh extra slots
const blobIM = new THREE.InstancedMesh(new THREE.CircleGeometry(1,20),
  new THREE.MeshBasicMaterial({ color:0x10240f, transparent:true, opacity:0.34, depthWrite:false }), N+8);
blobIM.rotation.x = 0; scene.add(blobIM);
function blob(i,x,z,r){ dummy.position.set(x+0.7,0.04,z+0.45); dummy.rotation.set(-Math.PI/2,0,0);
  dummy.scale.set(r,r*0.72,1); dummy.updateMatrix(); blobIM.setMatrixAt(i,dummy.matrix); }
trees.forEach((t,i)=>blob(i,t.x,t.z,2.5*t.scale)); blobIM.instanceMatrix.needsUpdate=true;
function treeMatrix(t, i) {
  const fall = t.state === 'falling' ? Math.min(1, t.fall) : (t.state === 'stump' ? 1 : 0);
  const ang = fall * fall * Math.PI / 2 * 0.94, s = t.scale * (t.state === 'stump' ? 0.16 : 1);
  dummy.position.set(t.x, 0, t.z); dummy.rotation.set(0, t.rot, 0); dummy.scale.setScalar(s);
  dummy.updateMatrix(); const base = dummy.matrix.clone();
  const part = (im, y) => { dummy.position.set(0, y, 0); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(1);
    dummy.updateMatrix(); const m = new THREE.Matrix4().makeRotationZ(ang).multiply(dummy.matrix);
    im.setMatrixAt(i, base.clone().multiply(m)); };
  part(trunkIM, 1.7); part(coneIMs[0], 4.1); part(coneIMs[1], 5.7); part(coneIMs[2], 7.2);
}
trees.forEach(treeMatrix);
[trunkIM, ...coneIMs].forEach(m => m.instanceMatrix.needsUpdate = true);
// rocks + grass tufts, instanced
const rockIM = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.7, 0),
  new THREE.MeshLambertMaterial({ color: 0x8b8d90, flatShading: true }), 70);
for (let i = 0; i < 70; i++) { dummy.position.set(rnd(-58, 58), rnd(-0.25, 0.1), rnd(-58, 58));
  dummy.rotation.set(rnd(0, 3), rnd(0, 3), rnd(0, 3)); dummy.scale.set(rnd(.4, 1.7), rnd(.3, 1), rnd(.4, 1.7));
  dummy.updateMatrix(); rockIM.setMatrixAt(i, dummy.matrix); }
scene.add(rockIM);
const grassIM = new THREE.InstancedMesh(new THREE.ConeGeometry(0.32,1.05,5), new THREE.MeshLambertMaterial({ color:0x4a7d3a, flatShading:true }), 900);
for (let i = 0; i < 900; i++) { dummy.position.set(rnd(-60, 60), 0.45, rnd(-60, 60));
  dummy.rotation.set(0, rnd(0, 3.14), 0); dummy.scale.setScalar(rnd(.7, 1.6));
  dummy.updateMatrix(); grassIM.setMatrixAt(i, dummy.matrix); }
scene.add(grassIM);

// ---------- base cabin + sawmill + fence ----------
const base = new THREE.Group();
const plankMat = new THREE.MeshLambertMaterial({ color: 0x8a6238 });
const cabin = new THREE.Mesh(new THREE.BoxGeometry(7, 3.6, 5.6), plankMat);
cabin.position.y = 1.8; base.add(cabin);
const roof = new THREE.Mesh(new THREE.ConeGeometry(5.6, 2.6, 4),
  new THREE.MeshLambertMaterial({ color: 0x7a4433, flatShading: true }));
roof.position.y = 4.9; roof.rotation.y = Math.PI / 4; roof.scale.set(1.15, 1, 0.92); base.add(roof);
const door = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.2, 0.12),
  new THREE.MeshLambertMaterial({ color: 0x4a2f1d }));
door.position.set(0, 1.1, 2.86); base.add(door);
[-2.2, 2.2].forEach(x => { const win = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.1),
  new THREE.MeshBasicMaterial({ color: 0xffd98a }));
  win.position.set(x, 2.1, 2.86); base.add(win); });
const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.8, 0.7),
  new THREE.MeshLambertMaterial({ color: 0x7a6a62 }));
chimney.position.set(2.4, 5.4, -1); base.add(chimney);
for (let i = 0; i < 9; i++) { const log = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 3.4, 8), barkMat);
  log.rotation.z = Math.PI / 2; log.position.set(5.6, 0.34 + Math.floor(i / 4) * 0.6, -1.6 + (i % 4) * 0.68);
  base.add(log); }
scene.add(base);

// ---------- avatar lumberjack ----------
function buildAvatar() {
  const g = new THREE.Group();
  const mat = c => new THREE.MeshLambertMaterial({ color: c });
  const legs = [-0.17, 0.17].map(x => { const l = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.55, 3, 8), mat(0x35506e));
    l.position.set(x, 0.48, 0); l; g.add(l); return l; });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.4, 0.62, 4, 12), mat(0xb23a2e));
  body.position.y = 1.28; body; g.add(body);
  const arms = [-0.52, 0.52].map(x => { const a = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.55, 3, 8), mat(0x9c3327));
    a.position.set(x, 1.32, 0); a; g.add(a); return a; });
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.31, 18, 14), mat(0xe8b48c));
  head.position.y = 2.06; head; g.add(head);
  const beard = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.5, 10), mat(0x5a3a22));
  beard.position.set(0, 1.78, 0.16); beard.rotation.x = 0.25; g.add(beard);
  const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.37, 0.3, 14), mat(0x2e5d33));
  hat.position.y = 2.36; hat; g.add(hat);
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.8, 0.34), mat(0x7a5a34));
  pack.position.set(0, 1.35, -0.48); pack; g.add(pack);
  const axe = new THREE.Group();
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.95, 6), mat(0x8a6238)); axe.add(handle);
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, 0.3),
    new THREE.MeshPhongMaterial({ color: 0xb9c2c9, shininess:90, specular:0xffffff }));
  blade.position.set(0, 0.42, 0.14); axe.add(blade);
  axe.position.set(0.58, 1.15, 0.1); axe.rotation.z = -0.5; g.add(axe);
  return { g, legs, arms, axe, pack };
}
const av = buildAvatar(); scene.add(av.g);

// sawmill shed + plank stacks (real state: state.sawmill.planks)
const sawmill = new THREE.Group(); sawmill.position.set(-8.5, 0, -3); sawmill.rotation.y = 0.5;
const shed = new THREE.Mesh(new THREE.BoxGeometry(5.4, 2.8, 4.2), plankMat); shed.position.y = 1.4; sawmill.add(shed);
const sroof = new THREE.Mesh(new THREE.ConeGeometry(4.3, 1.8, 4),
  new THREE.MeshLambertMaterial({ color: 0x5d6a72, flatShading: true }));
sroof.position.y = 3.7; sroof.rotation.y = Math.PI / 4; sawmill.add(sroof);
const bladeDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.08, 24),
  new THREE.MeshPhongMaterial({ color: 0xc8d2da, shininess: 110, specular: 0xffffff }));
bladeDisc.rotation.z = Math.PI / 2; bladeDisc.position.set(2.9, 1.0, 0); sawmill.add(bladeDisc);
scene.add(sawmill);
// truck (real state: state.truck)
const truck = new THREE.Group();
const cab = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.5, 1.7), new THREE.MeshLambertMaterial({ color: 0x2e6e8e }));
cab.position.set(0, 1.15, 2.2); truck.add(cab);
const bed = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.35, 3.6), plankMat); bed.position.set(0, 0.95, -0.4); truck.add(bed);
const truckLogs = new THREE.Group();
for (let i = 0; i < 6; i++) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 3.2, 7), barkMat);
  l.rotation.x = Math.PI / 2; l.position.set(-0.55 + (i % 3) * 0.55, 1.4 + Math.floor(i / 3) * 0.5, -0.4); truckLogs.add(l); }
truck.add(truckLogs);
[[-0.95, 2.1], [0.95, 2.1], [-0.95, -1.5], [0.95, -1.5]].forEach(([x, z]) => {
  const w = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.32, 14),
    new THREE.MeshLambertMaterial({ color: 0x222222 }));
  w.rotation.z = Math.PI / 2; w.position.set(x, 0.48, z); truck.add(w); });
scene.add(truck);
// workers (real state: state.workers)
const workerObjs = state.workers.map((w, i) => { const a = buildAvatar();
  a.g.scale.setScalar(0.94); scene.add(a.g); return a; });
// ---------- cows ----------
function buildCow() {
  const g = new THREE.Group();
  const hide = new THREE.MeshLambertMaterial({ color: 0xf3ede2 }); const patch = new THREE.MeshLambertMaterial({ color: 0x4a3428 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.62, 1.15, 4, 12), hide);
  body.rotation.z = Math.PI / 2; body.position.y = 1.12; g.add(body);
  for(let i=0;i<5;i++){ const sp=new THREE.Mesh(new THREE.SphereGeometry(rnd(.22,.4),8,6),patch);
    sp.scale.set(1,0.55,1); sp.position.set(rnd(-.45,.45),1.55,rnd(-.7,.7)); g.add(sp); }
  const head = new THREE.Group(); head.position.set(0, 1.32, 1.15);
  const skull = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.56, 0.62), hide); skull; head.add(skull);
  const muzzle = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.34, 0.3),
    new THREE.MeshLambertMaterial({ color: 0xd9a08e }));
  muzzle.position.set(0, -0.14, 0.42); head.add(muzzle);
  [-0.36, 0.36].forEach(x => { const ear = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.34, 6), hide);
    ear.position.set(x, 0.22, -0.05); ear.rotation.z = x > 0 ? -1.2 : 1.2; head.add(ear); });
  g.add(head);
  [[-0.34, 0.55], [0.34, 0.55], [-0.34, -0.6], [0.34, -0.6]].forEach(([x, z]) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.95, 7), hide);
    leg.position.set(x, 0.48, z); leg; g.add(leg); });
  const udder = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8),
    new THREE.MeshLambertMaterial({ color: 0xe3b3a4 }));
  udder.position.set(0, 0.62, -0.55); g.add(udder);
  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 1.05, 5), hide);
  tail.position.set(0, 1.05, -1.28); tail.rotation.x = 0.35; g.add(tail);
  return { g, head, tail };
}
const cowObjs = state.cows.map(() => { const c = buildCow(); scene.add(c.g); return c; });

// ---------- particles (wood chips / leaves / smoke) ----------
const PMAX = 600, pPos = new Float32Array(PMAX * 3), pVel = [], pLife = new Float32Array(PMAX);
for (let i = 0; i < PMAX; i++) { pPos[i * 3 + 1] = -50; pVel.push(new THREE.Vector3()); }
const pGeo = new THREE.BufferGeometry();
pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
const points = new THREE.Points(pGeo, new THREE.PointsMaterial({ color: 0xd8b078, size: 0.17, transparent: true, opacity: 0.95 }));
scene.add(points);
let pNext = 0;
function burst(x, y, z, n, spread, up) {
  for (let i = 0; i < n; i++) { const j = pNext = (pNext + 1) % PMAX;
    pPos.set([x, y, z], j * 3); pVel[j].set(rnd(-spread, spread), rnd(up * .4, up), rnd(-spread, spread)); pLife[j] = rnd(.5, 1.1); }
}
const smoke = [];
for (let i = 0; i < 14; i++) { const s = new THREE.Mesh(new THREE.SphereGeometry(rnd(.28, .5), 8, 6),
  new THREE.MeshLambertMaterial({ color: 0xf2f2f2, transparent: true, opacity: 0.34 }));
  s.userData.t = i / 14; scene.add(s); smoke.push(s); }

// ---------- sound (synth, gesture-resumed) + haptics ----------
let AC = null;
function audio() { if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume(); return AC; }
function thock(freq, dur, gain) { try { const ac = audio(), o = ac.createOscillator(), g = ac.createGain();
  o.type = 'triangle'; o.frequency.setValueAtTime(freq, ac.currentTime);
  o.frequency.exponentialRampToValueAtTime(freq * 0.45, ac.currentTime + dur);
  g.gain.setValueAtTime(gain, ac.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
  o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + dur); } catch (e) {} }
const buzz = ms => { try { navigator.vibrate && navigator.vibrate(ms); } catch (e) {} };

// ---------- input: joystick + WASD ----------
const input = { dx: 0, dz: 0 }, keys = {};
addEventListener('keydown', e => keys[e.key.toLowerCase()] = true);
addEventListener('keyup', e => keys[e.key.toLowerCase()] = false);
const joy = $('joy'), knob = $('knob'); let joyId = null;
function joyMove(e) { const r = joy.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  let dx = (e.clientX - cx) / (r.width / 2), dy = (e.clientY - cy) / (r.height / 2);
  const m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; }
  input.dx = dx; input.dz = dy; knob.style.transform = `translate(${dx * 34}px,${dy * 34}px)`; }
joy.addEventListener('pointerdown', e => { joyId = e.pointerId; joy.setPointerCapture(joyId); audio(); joyMove(e); });
joy.addEventListener('pointermove', e => { if (e.pointerId === joyId) joyMove(e); });
const joyEnd = e => { if (e.pointerId === joyId) { joyId = null; input.dx = input.dz = 0; knob.style.transform = ''; } };
joy.addEventListener('pointerup', joyEnd); joy.addEventListener('pointercancel', joyEnd);

// ---------- HUD ----------
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2200); }
function hud() { const p = state.player;
  $('coins').textContent = '🪙 ' + p.coins;
  $('pack').textContent = `🎒 ${p.pack}/${E.PACK_CAP}` + (p.milk ? ` · 🥛${p.milk}` : '');
  $('quest').textContent = state.quest < E.QUESTS.length ? '⭐ ' + E.QUESTS[state.quest].text : '🏆 Forest tycoon!';
}
hud();
let submitted = false;
function onEvents(evs) {
  for (const ev of evs) {
    if (ev.type === 'chop') { burst(ev.x, 1.4, ev.z, 14, 1.6, 2.6); thock(150, .12, .18); buzz(12); shake = Math.max(shake, .05); }
    if (ev.type === 'felled') { burst(ev.x, 2.4, ev.z, 42, 2.6, 3.4); thock(82, .4, .3); buzz([25, 40, 25]); toast(`🌲 +${ev.logs} logs auto-collected`); }
    if (ev.type === 'milk') { thock(620, .18, .12); buzz(18); toast('🥛 Fresh milk collected'); }
    if (ev.type === 'sell') { thock(880, .25, .16); setTimeout(() => thock(1320, .3, .14), 110); buzz(30);
      toast(`💰 Sold ${ev.logs} logs${ev.milk ? ' + milk' : ''} for ${ev.gain} coins`); window.__saveNow();
      if (!submitted && window.ArcadePassport) { submitted = true;
        ArcadePassport.submitResult({ game: 'timber-3d', score: state.player.coins, medal: state.player.coins >= 300 ? 'gold' : 'bronze', completed: true }); } }
    if (ev.type === 'truckSell') toast(`🚚 Truck sold planks +${ev.gain} coins`);
    if (ev.type === 'quest') { toast('⭐ Quest complete +40 coins'); thock(1046, .35, .16); }
  }
  if (evs.length) hud();
}

// ---------- main loop + auto quality (30fps budget) ----------
let last = performance.now(), walkPhase = 0, shake = 0, camYaw = 0.6;
let fpsAcc = 0, fpsN = 0, fpsT = 0, degraded = 0;
const camTarget = new THREE.Vector3();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  // fps / auto-quality
  fpsAcc += dt; fpsN++; fpsT += dt;
  if (fpsT > 2.5) { const fps = fpsN / fpsAcc; $('fps').textContent = Math.round(fps) + ' fps';
    if (fps < 28 && degraded < 2) { degraded++;
      if (degraded === 1) { pixelCap = Math.min(pixelCap, 1.15); renderer.setPixelRatio(pixelCap); }
      else { pixelCap = 1; renderer.setPixelRatio(1); grassIM.count = 250; }
      toast('⚙️ Quality auto-tuned for smooth play'); }
    fpsAcc = fpsN = fpsT = 0; }
  const inp = { dx: input.dx, dz: input.dz };
  if (keys.w || keys.arrowup) inp.dz -= 1; if (keys.s || keys.arrowdown) inp.dz += 1;
  if (keys.a || keys.arrowleft) inp.dx -= 1; if (keys.d || keys.arrowright) inp.dx += 1;
  // camera-relative movement
  const sin = Math.sin(camYaw), cos = Math.cos(camYaw);
  const wx = inp.dx * cos - inp.dz * sin, wz = inp.dx * sin + inp.dz * cos;
  const evs = E.step(state, { dx: wx, dz: wz }, dt);
  onEvents(evs);
  const p = state.player, moving = Math.hypot(wx, wz) > 0.05;
  if (moving) walkPhase += dt * 9;
  av.g.position.set(p.x, Math.abs(Math.sin(walkPhase)) * 0.07, p.z);
  av.g.rotation.y = p.dir;
  av.legs[0].rotation.x = Math.sin(walkPhase) * (moving ? .75 : 0);
  av.legs[1].rotation.x = -Math.sin(walkPhase) * (moving ? .75 : 0);
  av.arms[0].rotation.x = -Math.sin(walkPhase) * (moving ? .6 : 0);
  av.arms[1].rotation.x = Math.sin(walkPhase) * (moving ? .6 : 0);
  const nearTree = trees.some(t => t.state === 'up' && Math.hypot(t.x - p.x, t.z - p.z) < 3.2);
  av.axe.rotation.x = nearTree ? Math.sin(now / 90) * 1.15 - 0.4 : -0.15;
  av.pack.scale.setScalar(0.75 + p.pack / E.PACK_CAP * 0.55);
  // trees falling/regrow matrices (only animated ones)
  let dirty = false;
  trees.forEach((t, i) => { if (t.state === 'falling' || t._was !== t.state) { treeMatrix(t, i); t._was = t.state; dirty = true; } });
  if (dirty) [trunkIM, ...coneIMs].forEach(m => m.instanceMatrix.needsUpdate = true);
  cowObjs.forEach((c, i) => { const cow = state.cows[i];
    c.g.position.set(cow.x, 0, cow.z); c.g.rotation.y = cow.dir;
    c.head.rotation.x = cow.graze <= 1.2 ? 0.65 + Math.sin(now / 500 + i) * .12 : 0.05;
    c.tail.rotation.z = Math.sin(now / 240 + i * 2) * .55; });
  // particles + smoke + pond shimmer
  for (let i = 0; i < PMAX; i++) { if (pLife[i] <= 0) continue; pLife[i] -= dt;
    pVel[i].y -= 7.5 * dt; pPos[i * 3] += pVel[i].x * dt; pPos[i * 3 + 1] += pVel[i].y * dt; pPos[i * 3 + 2] += pVel[i].z * dt;
    if (pLife[i] <= 0) pPos[i * 3 + 1] = -50; }
  pGeo.attributes.position.needsUpdate = true;
  smoke.forEach(s => { s.userData.t = (s.userData.t + dt / 6) % 1; const t = s.userData.t;
    s.position.set(2.4 + t * 2.2, 6.3 + t * 4.5, -1 - t); s.scale.setScalar(0.7 + t * 1.8);
    s.material.opacity = 0.34 * (1 - t); });
  pond.material.shininess = 120 + Math.sin(now / 900) * 40;
  // follow camera
  camTarget.lerp(new THREE.Vector3(p.x, 1.6, p.z), 1 - Math.pow(0.001, dt));
  shake = Math.max(0, shake - dt * 0.35);
  camera.position.set(camTarget.x + Math.sin(camYaw) * 21 + rnd(-shake, shake),
    15.5, camTarget.z + Math.cos(camYaw) * 21);
  camera.lookAt(camTarget);
  sun.position.set(p.x + 45, 62, p.z + 25); sun.target.position.set(p.x, 0, p.z);
  workerObjs.forEach((a, i) => { const w = state.workers[i];
    a.g.position.set(w.x, Math.abs(Math.sin(now / 140 + i * 2)) * 0.06, w.z); a.g.rotation.y = w.dir;
    a.axe.rotation.x = w.state === 'chop' ? Math.sin(now / 95 + i) * 1.15 - 0.4 : -0.15;
    a.pack.scale.setScalar(w.carry ? 1.15 : 0.7); });
  truck.position.set(state.truck.x, 0, state.truck.z); truck.rotation.y = state.truck.dir;
  truckLogs.visible = state.truck.load > 0;
  bladeDisc.rotation.x += dt * (state.sawmill.planks > 0 ? 9 : 1.2);
  blob(N, p.x, p.z, 0.85); cowObjs.forEach((c,i)=>blob(N+1+i, state.cows[i].x, state.cows[i].z, 1.25));
  blobIM.instanceMatrix.needsUpdate = true;
  renderer.render(scene, camera);
  if (!window.__gameBootOk) { window.__gameBootOk = true; window.__timber3d = { renderer, scene, state, info: () => ({ tris: renderer.info.render.triangles, draws: renderer.info.render.calls }) }; }
}
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight); });
addEventListener('pagehide', window.__saveNow);
document.addEventListener('visibilitychange', () => { if (document.hidden) window.__saveNow(); });
requestAnimationFrame(frame);
