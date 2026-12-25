// Lumenfall — Keeper of the Drowned Stars.
// A complete open-world game in one valley: explore on foot or horseback,
// follow the main quest, gather the twelve fallen stars, banish shadow
// wisps, talk to the village and relight the lighthouse. Day turns to
// night, rain comes and goes, and progress is saved between visits.
import * as THREE from 'three';
import {
  buildWorld, groundHeight, rng, WORLD_R, ROUTES, STAR_SPOTS,
  VILLAGE, LAKE, LIGHTHOUSE, WINDMILL, CASTLE, STONE_CIRCLE,
} from './world.js';
import { makeHero, poseHero, makeHorse, poseHorse, makeVillager, makeWisp, makeStar, Burst, glowTexture } from './actors.js';
import { GameAudio } from './audio.js';

const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.28;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 1400);
const world = buildWorld(scene);
const audio = new GameAudio();

function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// ---------------------------------------------------------------- state
const save = (() => {
  try { return JSON.parse(localStorage.getItem('lumenfall-save') || '{}'); } catch { return {}; }
})();
const state = {
  started: !!SHOT,
  pos: new THREE.Vector3(save.x ?? 2, 0, save.z ?? 44),
  velY: 0, grounded: true, heading: Math.PI, speedRatio: 0, stride: 0, cadence: 9,
  hp: 100, stamina: 100, stars: new Set(save.stars || []),
  quest: save.quest ?? 0, wispsBanished: save.wisps ?? 0, beaconLit: !!save.beacon,
  riding: false, attackT: -1, attackCd: 0, hurtCd: 0, gliding: false,
  hour: 17.65, raining: false, weatherTimer: 70, dialogue: null, won: !!save.won,
};
state.pos.y = groundHeight(state.pos.x, state.pos.z);
const cam = { yaw: 0.35, pitch: 0.34, dist: 13 };

const hero = makeHero();
scene.add(hero);
const horse = makeHorse();
horse.position.set(7, groundHeight(7, 40), 40);
horse.rotation.y = -0.6;
scene.add(horse);

// Fallen stars, each with a beam so the route reads across the valley.
const stars = STAR_SPOTS.map(([x, z], i) => {
  const star = makeStar();
  star.position.set(x, groundHeight(x, z) + 2.1, z);
  star.visible = !state.stars.has(i);
  scene.add(star);
  return { obj: star, x, z, taken: state.stars.has(i) };
});

// Villagers with names, homes and something to say.
const VILLAGERS = [
  { name: 'Elder Mira', color: 0x7b2d8b, hat: 0xf2b544, home: [0, 21], elder: true,
    lines: ['You came. Twelve stars fell last night, keeper, and our lighthouse went dark.',
            'Gather five fallen stars first — their light will wake your sword. Then we will talk of shadows.'] },
  { name: 'Bram the Baker', color: 0xc46a2d, hat: 0xf7f0dd, home: [-10, 26],
    lines: ['Starfall bread! Half price while the sky is broken. Mind the wisps past the stone circle, eh?'] },
  { name: 'Pip', color: 0x3fa7d6, hat: 0xe8452c, home: [8, 30],
    lines: ['I saw one land on the windmill hill! And one by the castle! Race you there on your horse!'] },
  { name: 'Sister Wren', color: 0x3d7d43, hat: 0x9be15d, home: [-6, 36],
    lines: ['The stone circle hums when a star is near. Listen for the chime, keeper.'] },
  { name: 'Old Tam', color: 0x5d6d8e, hat: 0x8a6238, home: [12, 36],
    lines: ['Fifty years I kept that lighthouse. Light her again and the lake will shine like a road home.'] },
  { name: 'Fenn the Fisher', color: 0x2e7d8c, hat: 0xf2b544, home: [-38, 56],
    lines: ['Fish are jumping at the starlight in the lake. Take the dock road, it is quicker than the hills.'] },
];
const villagers = VILLAGERS.map((v, i) => {
  const obj = makeVillager(v.color, v.hat);
  obj.position.set(v.home[0], groundHeight(v.home[0], v.home[1]), v.home[1]);
  scene.add(obj);
  return { ...v, obj, target: new THREE.Vector2(v.home[0], v.home[1]), wait: i * 2.3, phase: i * 1.7 };
});

// Shadow wisps guard the wild places.
const WISP_HOMES = [[-50, -64], [-64, -80], [88, -106], [104, -126], [-104, 84], [44, -24], [-18, -30], [66, 44]];
const wisps = WISP_HOMES.map(([x, z], i) => {
  const obj = makeWisp();
  obj.position.set(x, groundHeight(x, z) + 2.2, z);
  scene.add(obj);
  return { obj, home: new THREE.Vector2(x, z), hp: 3, alive: true, respawn: 0, phase: i * 2.1, hitCd: 0 };
});

// Fireflies and rain.
function makeParticles(count, color, size, opacity) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({
    color, size, map: glowTexture(), transparent: true, opacity, depthWrite: false,
    blending: THREE.AdditiveBlending,
  }));
  scene.add(pts);
  return pts;
}
const fireflies = makeParticles(160, 0xc8ff9a, 0.5, 0);
const rain = makeParticles(900, 0xaad4ff, 0.28, 0);
const bursts = [];

// Quest marker: a bobbing golden diamond over the current objective.
const marker = new THREE.Mesh(new THREE.OctahedronGeometry(0.55),
  new THREE.MeshStandardMaterial({ color: 0xffd98c, emissive: 0xffb84d, emissiveIntensity: 2 }));
marker.scale.y = 1.8;
scene.add(marker);

const QUESTS = [
  { text: 'Speak with Elder Mira', sub: 'She waits by the village green.', target: () => [0, 21] },
  { text: () => `Gather fallen stars (${Math.min(state.stars.size, 5)} / 5)`, sub: 'Follow the beams of light across the valley.', target: nearestStar },
  { text: () => `Banish shadow wisps (${Math.min(state.wispsBanished, 3)} / 3)`, sub: 'They haunt the stone circle, castle and lighthouse road. F to strike.', target: nearestWisp },
  { text: 'Relight the lighthouse', sub: 'Ride the lake road west and press E at its door.', target: () => [LIGHTHOUSE.x, LIGHTHOUSE.y] },
  { text: () => `Gather the remaining stars (${state.stars.size} / 12)`, sub: 'Every star home, and the valley sleeps safe.', target: nearestStar },
  { text: 'The valley is safe ✦', sub: 'Free roam: ride, glide from the castle, watch the sun set.', target: () => [VILLAGE.x, VILLAGE.y] },
];
function nearestStar() {
  let best = null, bd = 1e9;
  for (const s of stars) {
    if (s.taken) continue;
    const d = Math.hypot(s.x - state.pos.x, s.z - state.pos.z);
    if (d < bd) { bd = d; best = [s.x, s.z]; }
  }
  return best || [VILLAGE.x, VILLAGE.y];
}
function nearestWisp() {
  let best = null, bd = 1e9;
  for (const w of wisps) {
    if (!w.alive) continue;
    const d = Math.hypot(w.obj.position.x - state.pos.x, w.obj.position.z - state.pos.z);
    if (d < bd) { bd = d; best = [w.obj.position.x, w.obj.position.z]; }
  }
  return best || [STONE_CIRCLE.x, STONE_CIRCLE.y];
}

// ---------------------------------------------------------------- input
const keys = new Set();
let dragging = false, lastMX = 0, lastMY = 0, downAt = 0, downX = 0, downY = 0;
addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'Space') e.preventDefault();
  if (!state.started) return;
  if (e.code === 'KeyE') interact();
  if (e.code === 'KeyF') attack();
  if (e.code === 'KeyM') toggleMap();
  if (e.code === 'KeyT') { state.hour = (state.hour + 3) % 24; toast(`🕰 ${clockText()}`); }
  if (e.code === 'KeyR') setRain(!state.raining);
  if (e.code === 'KeyN') { audio.muted = !audio.muted; toast(audio.muted ? '🔇 Sound off' : '🔊 Sound on'); }
});
addEventListener('keyup', (e) => keys.delete(e.code));
canvas.addEventListener('pointerdown', (e) => {
  dragging = true; lastMX = e.clientX; lastMY = e.clientY;
  downAt = performance.now(); downX = e.clientX; downY = e.clientY;
});
addEventListener('pointerup', (e) => {
  dragging = false;
  if (state.started && performance.now() - downAt < 220 &&
      Math.hypot(e.clientX - downX, e.clientY - downY) < 6 && e.target === canvas) attack();
});
addEventListener('pointermove', (e) => {
  if (!dragging) return;
  cam.yaw -= (e.clientX - lastMX) * 0.0052;
  cam.pitch = THREE.MathUtils.clamp(cam.pitch + (e.clientY - lastMY) * 0.004, -0.08, 1.15);
  lastMX = e.clientX; lastMY = e.clientY;
});
addEventListener('wheel', (e) => {
  cam.dist = THREE.MathUtils.clamp(cam.dist + Math.sign(e.deltaY) * 1.6, 6, 30);
}, { passive: true });

const startEl = document.getElementById('start');
if (SHOT) startEl.style.display = 'none';
startEl.addEventListener('click', () => {
  state.started = true;
  startEl.style.display = 'none';
  audio.start();
  toast('✦ Lumenfall — find Elder Mira ✦');
});

// ---------------------------------------------------------------- UI
const $ = (id) => document.getElementById(id);
let toastTimer = 0;
function toast(text, seconds = 2.6) {
  const el = $('toast');
  el.textContent = text;
  el.style.display = 'block';
  toastTimer = seconds;
}
function clockText() {
  const h = Math.floor(state.hour), m = Math.floor((state.hour - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
function persist() {
  try {
    localStorage.setItem('lumenfall-save', JSON.stringify({
      x: state.pos.x, z: state.pos.z, stars: [...state.stars],
      quest: state.quest, wisps: state.wispsBanished, beacon: state.beaconLit, won: state.won,
    }));
  } catch { /* private mode: play on without saving */ }
}
function advanceQuest() {
  state.quest++;
  audio.fanfare();
  const q = QUESTS[state.quest];
  toast(`✦ Quest complete — ${typeof q.text === 'function' ? q.text() : q.text}`, 3.4);
  persist();
}
function showDialogue(name, text) {
  $('dlgName').textContent = name;
  $('dlgText').textContent = text;
  $('dialogue').style.display = 'block';
  state.dialogue = { name, timer: 6 };
  audio.talk();
}

const LANDMARKS = [
  [VILLAGE.x, VILLAGE.y, 'Village', '#ffd98c'], [LIGHTHOUSE.x, LIGHTHOUSE.y, 'Lighthouse', '#ff8c7a'],
  [WINDMILL.x, WINDMILL.y, 'Windmill', '#fff6dd'], [CASTLE.x, CASTLE.y, 'Castle', '#c9a7ff'],
  [STONE_CIRCLE.x, STONE_CIRCLE.y, 'Stone Circle', '#8ff2ff'], [LAKE.x, LAKE.y, 'Lake', '#7ac5ff'],
];
function drawMap(ctx, size, full) {
  const scale = size / (WORLD_R * 2 + 30);
  const px = (x) => size / 2 + x * scale, pz = (z) => size / 2 + z * scale;
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = '#274d33'; ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#3d7d43';
  ctx.beginPath(); ctx.arc(size / 2, size / 2, WORLD_R * scale, 0, 7); ctx.fill();
  ctx.fillStyle = '#2e6da8';
  ctx.beginPath(); ctx.ellipse(px(LAKE.x), pz(LAKE.y), 46 * scale, 38 * scale, 0.4, 0, 7); ctx.fill();
  ctx.strokeStyle = '#d9b878'; ctx.lineWidth = Math.max(2, size / 130); ctx.lineCap = 'round';
  for (const route of ROUTES) {
    ctx.beginPath();
    route.forEach(([x, z], i) => i ? ctx.lineTo(px(x), pz(z)) : ctx.moveTo(px(x), pz(z)));
    ctx.stroke();
  }
  for (const [x, z, name, color] of LANDMARKS) {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(px(x), pz(z), full ? 7 : 4, 0, 7); ctx.fill();
    if (full) {
      ctx.fillStyle = '#fff8e7'; ctx.font = '600 19px Georgia'; ctx.textAlign = 'center';
      ctx.fillText(name, px(x), pz(z) - 13);
    }
  }
  ctx.fillStyle = '#ffe98a';
  for (const s of stars) {
    if (s.taken) continue;
    ctx.save(); ctx.translate(px(s.x), pz(s.z)); ctx.rotate(Math.PI / 4);
    const r = full ? 5 : 3; ctx.fillRect(-r / 2, -r / 2, r, r); ctx.restore();
  }
  const [tx, tz] = QUESTS[state.quest].target();
  ctx.strokeStyle = '#ffd98c'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(px(tx), pz(tz), (full ? 13 : 8) + Math.sin(performance.now() / 300) * 2, 0, 7); ctx.stroke();
  // Hero arrow.
  ctx.save();
  ctx.translate(px(state.pos.x), pz(state.pos.z));
  ctx.rotate(Math.atan2(Math.sin(state.heading), -Math.cos(state.heading)) + Math.PI);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(-6, 7); ctx.closePath(); ctx.fill();
  ctx.restore();
  if (full) {
    ctx.fillStyle = '#ffd98c'; ctx.font = '700 30px Georgia'; ctx.textAlign = 'center';
    ctx.fillText('✦ The Valley of Lumenfall ✦', size / 2, 44);
    ctx.font = '17px Georgia'; ctx.fillStyle = '#fff8e7';
    ctx.fillText('◆ fallen star   ○ quest   ▲ you   —   M to close', size / 2, size - 26);
  }
}
let mapOpen = false;
function toggleMap() {
  mapOpen = !mapOpen;
  $('bigmap').style.display = mapOpen ? 'flex' : 'none';
  if (mapOpen) drawMap($('bigmapCanvas').getContext('2d'), 720, true);
}

// ---------------------------------------------------------------- actions
function nearestInteractable() {
  const p = state.pos;
  for (const v of villagers) {
    if (Math.hypot(v.obj.position.x - p.x, v.obj.position.z - p.z) < 4.2) {
      return { kind: 'talk', label: `Talk to ${v.name}`, villager: v };
    }
  }
  if (Math.hypot(horse.position.x - p.x, horse.position.z - p.z) < 4.6) {
    return { kind: 'horse', label: state.riding ? 'Dismount' : 'Ride Chestnut' };
  }
  if (Math.hypot(LIGHTHOUSE.x - p.x, LIGHTHOUSE.y - p.z) < 7) {
    return { kind: 'beacon', label: state.beaconLit ? 'The beacon burns bright' : 'Light the beacon' };
  }
  return null;
}
function interact() {
  const near = nearestInteractable();
  if (!near) return;
  if (near.kind === 'talk') {
    const v = near.villager;
    const line = v.elder && state.quest === 0 ? v.lines.join(' ') : v.lines[0];
    showDialogue(v.name, line);
    faceToward(v.obj.position);
    if (v.elder && state.quest === 0) advanceQuest();
  } else if (near.kind === 'horse') {
    state.riding = !state.riding;
    toast(state.riding ? '🐴 Chestnut is yours — Shift to gallop' : 'You slip from the saddle');
    audio.gallop();
  } else if (near.kind === 'beacon') {
    if (state.beaconLit) { toast('🔆 The beacon burns bright over the lake'); return; }
    if (state.quest < 3) { toast('The lamp is cold. Elder Mira will know what it needs.'); return; }
    state.beaconLit = true;
    audio.beacon();
    bursts.push(new Burst(scene, new THREE.Vector3(LIGHTHOUSE.x, groundHeight(LIGHTHOUSE.x, LIGHTHOUSE.y) + 18, LIGHTHOUSE.y), 0xffe6a0, 90, 9));
    toast('🔆 The lighthouse wakes! The lake road shines again.', 4);
    if (state.quest === 3) advanceQuest();
    persist();
  }
}
function faceToward(target) {
  state.heading = Math.atan2(target.x - state.pos.x, target.z - state.pos.z);
}
function attack() {
  if (state.attackCd > 0 || state.riding) return;
  state.attackT = 0;
  state.attackCd = 0.42;
  audio.sword();
  const fx = Math.sin(state.heading), fz = Math.cos(state.heading);
  for (const w of wisps) {
    if (!w.alive) continue;
    const dx = w.obj.position.x - state.pos.x, dz = w.obj.position.z - state.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 4.4 && (dx * fx + dz * fz) / (d || 1) > 0.25) {
      w.hp--;
      w.obj.position.x += fx * 2.2; w.obj.position.z += fz * 2.2;
      audio.hit();
      bursts.push(new Burst(scene, w.obj.position.clone(), 0x9a6bff, 26, 5));
      if (w.hp <= 0) {
        w.alive = false; w.respawn = 45; w.obj.visible = false;
        state.wispsBanished++;
        state.hp = Math.min(100, state.hp + 18);
        bursts.push(new Burst(scene, w.obj.position.clone(), 0xc8ff9a, 54, 7));
        toast(`💜 Wisp banished (${state.wispsBanished}) — its light mends you`);
        if (state.quest === 2 && state.wispsBanished >= 3) advanceQuest();
        persist();
      }
    }
  }
}
function setRain(on) {
  state.raining = on;
  toast(on ? '🌧 Rain sweeps the valley' : '🌤 The rain passes');
}

// Screenshot presets: deterministic camera, hour and pose for the cover set.
function applyShot() {
  if (!SHOT) return;
  const presets = {
    cover: { pos: [40, 68], heading: -2.35, yaw: 1.08, pitch: 0.33, dist: 15.5, hour: 17.15, horse: [35, 63] },
    village: { pos: [1, 47], heading: Math.PI, yaw: 0.05, pitch: 0.36, dist: 16.5, hour: 18.35, horse: [6.5, 50] },
    night: { pos: [-43, -57], heading: -2.43, yaw: 0.71, pitch: 0.33, dist: 15, hour: 21.6, horse: [-37, -52], quest: 2 },
    ride: { pos: [30, -4], heading: 2.51, yaw: -0.63, pitch: 0.3, dist: 16, hour: 10.4, riding: true },
  };
  const p = presets[SHOT] || presets.cover;
  state.pos.set(p.pos[0], 0, p.pos[1]);
  state.pos.y = groundHeight(p.pos[0], p.pos[1]);
  state.heading = p.heading;
  cam.yaw = p.yaw; cam.pitch = p.pitch; cam.dist = p.dist;
  state.hour = p.hour;
  if (p.quest !== undefined) state.quest = Math.max(state.quest, p.quest);
  if (p.horse) horse.position.set(p.horse[0], groundHeight(p.horse[0], p.horse[1]), p.horse[1]);
  if (p.riding) {
    state.riding = true;
    horse.position.copy(state.pos);
    horse.rotation.y = state.heading;
  }
  if (SHOT === 'night') state.attackT = 0.45;
}
applyShot();

// ---------------------------------------------------------------- sky cycle
const skyStops = [
  { h: 0, top: 0x0a1030, hor: 0x1c2450, sun: 0x8fb7ff, fog: 0x141c3e, hemi: 0.32, sunI: 0.25 },
  { h: 5, top: 0x101a42, hor: 0x3a3a68, sun: 0xaac4ff, fog: 0x232a52, hemi: 0.36, sunI: 0.3 },
  { h: 6.5, top: 0x4a7fc9, hor: 0xffb37a, sun: 0xffc98a, fog: 0xe8b48c, hemi: 0.6, sunI: 1.7 },
  { h: 9, top: 0x3a7bd8, hor: 0xbfe3ff, sun: 0xfff2d0, fog: 0xc4dcf2, hemi: 0.85, sunI: 2.7 },
  { h: 15, top: 0x3574d4, hor: 0xcfe8ff, sun: 0xfff0c8, fog: 0xc9dff0, hemi: 0.85, sunI: 2.7 },
  { h: 17.8, top: 0x4a5fb8, hor: 0xffb066, sun: 0xffb066, fog: 0xf0b183, hemi: 0.62, sunI: 2.1 },
  { h: 19.2, top: 0x2c2a66, hor: 0xff7e5e, sun: 0xff8c5e, fog: 0x9a6a7e, hemi: 0.45, sunI: 0.9 },
  { h: 20.4, top: 0x0d1438, hor: 0x33356e, sun: 0x8fb7ff, fog: 0x1a2148, hemi: 0.34, sunI: 0.3 },
  { h: 24, top: 0x0a1030, hor: 0x1c2450, sun: 0x8fb7ff, fog: 0x141c3e, hemi: 0.32, sunI: 0.25 },
];
const _c1 = new THREE.Color(), _c2 = new THREE.Color();
function blendStop(hour, key, target) {
  let a = skyStops[0], b = skyStops[skyStops.length - 1];
  for (let i = 0; i < skyStops.length - 1; i++) {
    if (hour >= skyStops[i].h && hour <= skyStops[i + 1].h) { a = skyStops[i]; b = skyStops[i + 1]; break; }
  }
  const t = (hour - a.h) / Math.max(0.001, b.h - a.h);
  if (key === 'hemi' || key === 'sunI') return a[key] + (b[key] - a[key]) * t;
  return target.copy(_c1.set(a[key])).lerp(_c2.set(b[key]), t);
}
function updateSky(dt) {
  const hour = state.hour;
  const sunAngle = ((hour - 6) / 12) * Math.PI; // sunrise 6h, sunset 18h
  const elevation = Math.sin(sunAngle);
  const isDay = elevation > -0.06;
  const az = sunAngle;
  const sunDir = new THREE.Vector3(Math.cos(az) * 0.85, Math.max(elevation, -0.55), 0.42).normalize();
  const { skyMat, sun, hemi, stars: starPts, clouds } = world.sky;
  blendStop(hour, 'top', skyMat.uniforms.uTop.value);
  blendStop(hour, 'hor', skyMat.uniforms.uHorizon.value);
  blendStop(hour, 'sun', skyMat.uniforms.uSunCol.value);
  skyMat.uniforms.uSunDir.value.copy(sunDir);
  blendStop(hour, 'fog', scene.fog.color);
  scene.fog.near = state.raining ? 45 : 95;
  scene.fog.far = state.raining ? 240 : 440;
  sun.color.copy(skyMat.uniforms.uSunCol.value);
  sun.intensity = blendStop(hour, 'sunI') * (state.raining ? 0.45 : 1);
  sun.position.copy(state.pos).addScaledVector(sunDir, 180);
  sun.target.position.copy(state.pos);
  hemi.intensity = blendStop(hour, 'hemi');
  starPts.material.opacity = THREE.MathUtils.clamp(-elevation * 2.4, 0, 0.95);
  world.water.material.uniforms.uDusk.value = THREE.MathUtils.clamp(1 - Math.abs(elevation) * 2.2, 0, 1) * (isDay ? 1 : 0.4);
  world.water.material.uniforms.uSun.value.copy(sunDir);
  const night = elevation < 0.015;
  for (const head of world.lampHeads) head.material.emissiveIntensity = night ? 2.6 : 0.35;
  hero.userData.lanternLight.intensity = night ? 9 : 3.5;
  clouds.children.forEach((cloud, i) => {
    cloud.position.x += dt * (1.1 + (i % 5) * 0.22);
    if (cloud.position.x > 300) cloud.position.x = -300;
    cloud.children.forEach((puff) => {
      puff.material.opacity = state.raining ? 0.95 : 0.8;
      puff.material.color.set(state.raining ? 0x8a93a8 : (night ? 0x4a5480 : 0xffffff));
    });
  });
  return { elevation, night };
}

// ---------------------------------------------------------------- main loop
const clock = new THREE.Clock();
let elapsed = 0, stepTimer = 0, ambientTimer = 3, mapTimer = 0;
const rand = rng(99);

function moveHero(dt) {
  const fwd = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
  const side = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
  const moving = fwd !== 0 || side !== 0;
  const sprinting = (keys.has('ShiftLeft') || keys.has('ShiftRight')) && state.stamina > 1 && moving;
  if (sprinting) state.stamina = Math.max(0, state.stamina - dt * (state.riding ? 7 : 17));
  else state.stamina = Math.min(100, state.stamina + dt * 13);
  const inWater = state.pos.y < 1.05;
  let speed = state.riding ? (sprinting ? 23 : 11.5) : (sprinting ? 10.5 : 6.2);
  if (inWater && !state.riding) speed *= 0.55;
  if (moving) {
    const moveYaw = Math.atan2(side, fwd) + cam.yaw + Math.PI;
    let turn = moveYaw - state.heading;
    while (turn > Math.PI) turn -= Math.PI * 2;
    while (turn < -Math.PI) turn += Math.PI * 2;
    state.heading += turn * Math.min(1, dt * 10);
    state.pos.x += Math.sin(state.heading) * speed * dt;
    state.pos.z += Math.cos(state.heading) * speed * dt;
    state.speedRatio = Math.min(1, state.speedRatio + dt * 4);
    stepTimer -= dt * (state.riding ? speed * 0.42 : speed * 0.62);
    if (stepTimer <= 0 && state.grounded) {
      stepTimer = 1;
      if (state.riding) audio.gallop();
      else if (inWater) audio.splash();
      else audio.footstep(sprinting);
    }
  } else state.speedRatio = Math.max(0, state.speedRatio - dt * 5);
  state.stride = state.speedRatio * (state.riding ? 0.25 : 0.85);
  state.cadence = state.riding ? 9 : (sprinting ? 12.5 : 9);
  // World edge, buildings and trees push the hero back.
  const edge = Math.hypot(state.pos.x, state.pos.z);
  if (edge > WORLD_R - 8) {
    state.pos.multiplyScalar((WORLD_R - 8) / edge);
    state.pos.y = groundHeight(state.pos.x, state.pos.z);
  }
  for (const c of world.colliders) {
    const dx = state.pos.x - c.x, dz = state.pos.z - c.z;
    const d = Math.hypot(dx, dz);
    if (d < c.r && d > 0.001) {
      state.pos.x = c.x + (dx / d) * c.r;
      state.pos.z = c.z + (dz / d) * c.r;
    }
  }
  // Jump and glide.
  const groundY = groundHeight(state.pos.x, state.pos.z);
  if (keys.has('Space') && state.grounded && !state.riding) {
    state.velY = 8.6; state.grounded = false; audio.noise({ dur: 0.12, vol: 0.06, freq: 600 });
  }
  if (!state.grounded) {
    state.gliding = keys.has('Space') && state.velY < 0.5;
    state.velY -= (state.gliding ? 3.2 : 22) * dt;
    if (state.gliding) {
      state.pos.x += Math.sin(state.heading) * 9 * dt;
      state.pos.z += Math.cos(state.heading) * 9 * dt;
      state.velY = Math.max(state.velY, -2.6);
    }
    state.pos.y += state.velY * dt;
    if (state.pos.y <= groundY) {
      state.pos.y = groundY; state.velY = 0; state.grounded = true; state.gliding = false;
      audio.footstep(true);
    }
  } else state.pos.y = groundY;
}

function updateActors(dt, night) {
  hero.position.copy(state.pos);
  hero.position.y += state.riding ? 2.05 : Math.abs(Math.sin(elapsed * state.cadence)) * 0.09 * state.speedRatio;
  hero.rotation.y = state.heading;
  if (state.attackT >= 0) {
    state.attackT += dt / 0.34;
    if (state.attackT > 1) state.attackT = -1;
  }
  poseHero(hero, state, elapsed);
  if (state.riding) {
    horse.position.set(state.pos.x, groundHeight(state.pos.x, state.pos.z), state.pos.z);
    horse.rotation.y = state.heading;
  }
  poseHorse(horse, state.riding ? state.speedRatio : 0, elapsed);
  if (!state.riding) horse.rotation.y += Math.sin(elapsed * 0.4) * 0.0006;
  // Villagers stroll between their homes and the green.
  for (const v of villagers) {
    const p = v.obj.position;
    const dx = v.target.x - p.x, dz = v.target.y - p.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.6) {
      v.wait -= dt;
      if (v.wait <= 0) {
        v.wait = 3 + rand() * 6;
        v.target.set(v.home[0] + (rand() - 0.5) * 16, v.home[1] + (rand() - 0.5) * 16);
      }
      v.obj.userData.arms.forEach((a) => { a.rotation.x *= 0.9; });
    } else {
      const sp = 1.5;
      p.x += (dx / d) * sp * dt; p.z += (dz / d) * sp * dt;
      v.obj.rotation.y = Math.atan2(dx, dz);
      v.obj.userData.arms[0].rotation.x = Math.sin(elapsed * 6 + v.phase) * 0.55;
      v.obj.userData.arms[1].rotation.x = -Math.sin(elapsed * 6 + v.phase) * 0.55;
    }
    p.y = groundHeight(p.x, p.z) + Math.abs(Math.sin(elapsed * 6 + v.phase)) * 0.05;
  }
  // Wisps drift, hunt and sting.
  for (const w of wisps) {
    if (!w.alive) {
      w.respawn -= dt;
      if (w.respawn <= 0 && state.quest !== 2) {
        w.alive = true; w.hp = 3; w.obj.visible = true;
        w.obj.position.set(w.home.x, groundHeight(w.home.x, w.home.y) + 2.2, w.home.y);
      }
      continue;
    }
    const p = w.obj.position;
    const dx = state.pos.x - p.x, dz = state.pos.z - p.z;
    const d = Math.hypot(dx, dz);
    const hunting = d < 26 && state.started;
    const tx = hunting ? state.pos.x : w.home.x + Math.sin(elapsed * 0.5 + w.phase) * 7;
    const tz = hunting ? state.pos.z : w.home.y + Math.cos(elapsed * 0.42 + w.phase) * 7;
    const td = Math.hypot(tx - p.x, tz - p.z) || 1;
    const sp = hunting ? 4.6 : 1.7;
    if (td > 1.6) { p.x += ((tx - p.x) / td) * sp * dt; p.z += ((tz - p.z) / td) * sp * dt; }
    p.y = groundHeight(p.x, p.z) + 2.1 + Math.sin(elapsed * 2.4 + w.phase) * 0.45;
    w.obj.rotation.y = Math.atan2(dx, dz);
    w.obj.userData.body.rotation.y += dt * 1.6;
    const s = 1 + Math.sin(elapsed * 5 + w.phase) * 0.08;
    w.obj.scale.set(s, s, s);
    w.hitCd -= dt;
    if (hunting && d < 2.1 && w.hitCd <= 0 && state.hurtCd <= 0) {
      w.hitCd = 1.1; state.hurtCd = 0.7;
      state.hp -= 11;
      $('hurt').style.opacity = 1;
      setTimeout(() => { $('hurt').style.opacity = 0; }, 180);
      audio.hurt();
      if (state.hp <= 0) {
        state.hp = 100;
        state.pos.set(2, 0, 44);
        state.riding = false;
        toast('🌅 You wake by the village green, lantern still lit.');
        persist();
      }
    }
  }
  state.hurtCd -= dt;
  state.attackCd -= dt;
  // Stars spin, chime in reach, and leap into the hero's satchel.
  for (const [i, s] of stars.entries()) {
    if (s.taken) continue;
    s.obj.rotation.y += dt * 1.8;
    s.obj.position.y = groundHeight(s.x, s.z) + 2.1 + Math.sin(elapsed * 2 + i) * 0.35;
    const d = Math.hypot(s.x - state.pos.x, s.z - state.pos.z);
    if (d < 3.1 && state.started) {
      s.taken = true; s.obj.visible = false;
      state.stars.add(i);
      audio.star();
      bursts.push(new Burst(scene, s.obj.position.clone(), 0xffd98c, 60, 7));
      toast(`★ Fallen star gathered (${state.stars.size} / 12)`);
      if (state.quest === 1 && state.stars.size >= 5) advanceQuest();
      else if (state.quest === 4 && state.stars.size >= 12) {
        state.won = true;
        advanceQuest();
        toast('✦✦ All twelve stars are home. Lumenfall shines again! ✦✦', 5);
        for (let k = 0; k < 5; k++) {
          bursts.push(new Burst(scene, state.pos.clone().add(new THREE.Vector3((rand() - 0.5) * 16, 7 + rand() * 5, (rand() - 0.5) * 16)),
            [0xffd98c, 0x8ff2ff, 0xff9ad5, 0xc8ff9a][k % 4], 70, 8));
        }
      }
      persist();
    }
  }
  // Landmarks in motion.
  world.mill.userData.blades.rotation.z += dt * (state.raining ? 1.5 : 0.65);
  world.boat.position.y = 0.95 + Math.sin(elapsed * 1.3) * 0.14;
  world.boat.rotation.z = Math.sin(elapsed * 1.1) * 0.045;
  world.castle.userData.banner.rotation.y = Math.sin(elapsed * 2) * 0.24;
  world.circle.userData.ring.material.opacity = 0.35 + Math.sin(elapsed * 2.6) * 0.2;
  if (state.beaconLit) {
    world.light.userData.beamPivot.rotation.y += dt * 0.55;
    world.light.userData.beam.material.opacity = night ? 0.34 : 0.13;
    world.light.userData.lamp.intensity = night ? 260 : 60;
    world.light.userData.lampRoom.material.emissiveIntensity = 2.6;
  }
  // Fireflies at dusk, rain when the weather turns.
  const ff = fireflies.geometry.attributes.position;
  fireflies.material.opacity = night ? 0.9 : 0;
  if (night) {
    for (let i = 0; i < ff.count; i++) {
      const a = i * 2.399, r = 6 + (i % 40);
      const x = state.pos.x + Math.cos(a + elapsed * 0.14) * r;
      const z = state.pos.z + Math.sin(a * 1.3 + elapsed * 0.11) * r;
      ff.setXYZ(i, x, groundHeight(x, z) + 1 + Math.sin(elapsed * 2 + i) * 0.7, z);
    }
    ff.needsUpdate = true;
  }
  rain.material.opacity = state.raining ? 0.55 : 0;
  if (state.raining) {
    const rp = rain.geometry.attributes.position;
    for (let i = 0; i < rp.count; i++) {
      let y = rp.getY(i) - dt * 34;
      if (y < state.pos.y) {
        rp.setXYZ(i, state.pos.x + (rand() - 0.5) * 70, state.pos.y + 26 + rand() * 8, state.pos.z + (rand() - 0.5) * 70);
      } else rp.setY(i, y);
    }
    rp.needsUpdate = true;
  }
  for (let i = bursts.length - 1; i >= 0; i--) {
    if (!bursts[i].update(dt)) bursts.splice(i, 1);
  }
}

function updateHud(night) {
  $('hp').firstElementChild.style.width = `${Math.max(0, state.hp)}%`;
  $('st').firstElementChild.style.width = `${state.stamina}%`;
  $('stars').textContent = `★ ${state.stars.size} / 12 fallen stars`;
  const q = QUESTS[state.quest];
  $('questText').textContent = typeof q.text === 'function' ? q.text() : q.text;
  $('questSub').textContent = q.sub;
  $('clock').textContent = `${night ? '☾' : '☀'} ${clockText()} · ${state.raining ? 'Rain' : 'Clear'}`;
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const facing = dirs[Math.round((((Math.atan2(Math.sin(state.heading), -Math.cos(state.heading)) * 180 / Math.PI) + 360) % 360) / 45) % 8];
  $('compass').innerHTML = `✦ &nbsp;<b>${facing}</b>&nbsp; ✦`;
  const near = state.started ? nearestInteractable() : null;
  const prompt = $('prompt');
  if (near) {
    prompt.innerHTML = `<b>E</b>${near.label}`;
    prompt.style.display = 'block';
  } else prompt.style.display = 'none';
  const [tx, tz] = q.target();
  marker.position.set(tx, groundHeight(tx, tz) + 4.6 + Math.sin(elapsed * 2.6) * 0.5, tz);
  marker.rotation.y += 0.03;
  marker.visible = state.quest < 5 && Math.hypot(tx - state.pos.x, tz - state.pos.z) > 13;
  if (toastTimer > 0) {
    toastTimer -= 1 / 60;
    if (toastTimer <= 0) $('toast').style.display = 'none';
  }
  if (state.dialogue) {
    state.dialogue.timer -= 1 / 60;
    if (state.dialogue.timer <= 0) { $('dialogue').style.display = 'none'; state.dialogue = null; }
  }
}

function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05);
  elapsed += dt;
  if (state.started && !SHOT) state.hour = (state.hour + dt / 15) % 24; // a full day in six minutes
  if (state.started && !SHOT) {
    state.weatherTimer -= dt;
    if (state.weatherTimer <= 0) {
      state.weatherTimer = 80 + rand() * 90;
      if (rand() < 0.4) setRain(!state.raining);
    }
  }
  const { night } = updateSky(dt);
  world.water.material.uniforms.uTime.value = elapsed;
  if (state.started) moveHero(dt);
  updateActors(dt, night);
  // Third-person camera on an orbit around the hero.
  const target = state.pos.clone().add(new THREE.Vector3(0, state.riding ? 3.4 : 2.5, 0));
  const dist = cam.dist * (state.riding ? 1.25 : 1);
  camera.position.set(
    target.x + Math.sin(cam.yaw) * Math.cos(cam.pitch) * dist,
    target.y + Math.sin(cam.pitch) * dist,
    target.z + Math.cos(cam.yaw) * Math.cos(cam.pitch) * dist,
  );
  const camGround = groundHeight(camera.position.x, camera.position.z) + 1.1;
  if (camera.position.y < camGround) camera.position.y = camGround;
  camera.lookAt(target);
  updateHud(night);
  mapTimer -= dt;
  if (mapTimer <= 0) {
    mapTimer = 0.12;
    drawMap($('minimap').getContext('2d'), 168, false);
    if (mapOpen) drawMap($('bigmapCanvas').getContext('2d'), 720, true);
  }
  if (audio.ctx) {
    audio.updateMusic(night);
    ambientTimer -= dt;
    if (ambientTimer <= 0) {
      ambientTimer = 2.5 + rand() * 5;
      if (state.raining) audio.noise({ dur: 1.6, vol: 0.035, freq: 1800 });
      else if (night) audio.cricket();
      else audio.bird();
    }
  }
  renderer.render(scene, camera);
  if (SHOT) window.__shotReady = true;
}
frame();
