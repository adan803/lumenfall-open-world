// The living cast: the hero with cloak and lantern, a rideable horse,
// wandering villagers, shadow wisps and the fallen stars themselves.
import * as THREE from 'three';

const mat = (color, opts = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...opts });

function part(geo, color, x, y, z, opts) {
  const m = new THREE.Mesh(geo, mat(color, opts));
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

// A small cloaked keeper. Limbs hang from pivot groups so the walk cycle,
// sword swing and glide pose are simple rotations.
export function makeHero() {
  const g = new THREE.Group();
  const cloak = part(new THREE.ConeGeometry(0.62, 1.55, 10), 0x31559e, 0, 0.95, -0.08);
  cloak.scale.z = 0.78;
  const torso = part(new THREE.CapsuleGeometry(0.34, 0.55, 4, 10), 0x3f6fb8, 0, 1.35, 0);
  const belt = part(new THREE.TorusGeometry(0.36, 0.09, 8, 16), 0x8a5a2b, 0, 1.08, 0);
  belt.rotation.x = Math.PI / 2;
  const head = part(new THREE.SphereGeometry(0.34, 18, 14), 0xf2c49b, 0, 2.02, 0);
  const hair = part(new THREE.SphereGeometry(0.37, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), 0x5a3a22, 0, 2.08, -0.03);
  const scarf = part(new THREE.TorusGeometry(0.3, 0.13, 8, 16), 0xe8452c, 0, 1.74, 0);
  scarf.rotation.x = Math.PI / 2 - 0.25;
  const scarfTail = part(new THREE.BoxGeometry(0.24, 0.85, 0.07), 0xe8452c, 0.22, 1.35, -0.34);
  scarfTail.rotation.x = 0.35;
  g.add(cloak, torso, belt, head, hair, scarf, scarfTail);
  const limbs = {};
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.44, 1.62, 0);
    arm.add(part(new THREE.CapsuleGeometry(0.13, 0.5, 4, 8), 0x31559e, 0, -0.34, 0));
    arm.add(part(new THREE.SphereGeometry(0.13, 10, 8), 0xf2c49b, 0, -0.72, 0));
    g.add(arm);
    const leg = new THREE.Group();
    leg.position.set(side * 0.19, 0.92, 0);
    leg.add(part(new THREE.CapsuleGeometry(0.15, 0.52, 4, 8), 0x4a3b5e, 0, -0.4, 0));
    leg.add(part(new THREE.BoxGeometry(0.24, 0.16, 0.42), 0x6b4423, 0, -0.84, 0.08));
    g.add(leg);
    limbs[side < 0 ? 'armL' : 'armR'] = arm;
    limbs[side < 0 ? 'legL' : 'legR'] = leg;
  }
  // The star-sword in the right hand and a warm lantern in the left.
  const sword = new THREE.Group();
  sword.add(part(new THREE.BoxGeometry(0.09, 0.34, 0.09), 0x6b4423, 0, 0.1, 0));
  sword.add(part(new THREE.BoxGeometry(0.34, 0.07, 0.12), 0xd9a441, 0, 0.3, 0));
  const blade = part(new THREE.BoxGeometry(0.05, 1.25, 0.16), 0xdff4ff, 0, 0.96, 0,
    { emissive: 0x7fd4ff, emissiveIntensity: 0.85, metalness: 0.4, roughness: 0.25 });
  sword.add(blade);
  sword.position.set(0, -0.72, 0.05);
  sword.rotation.x = Math.PI / 2.4;
  limbs.armR.add(sword);
  const lantern = new THREE.Group();
  lantern.add(part(new THREE.BoxGeometry(0.3, 0.4, 0.3), 0x3c3f4a, 0, 0, 0));
  const glow = part(new THREE.OctahedronGeometry(0.16), 0xffd98c, 0, 0, 0,
    { emissive: 0xffb84d, emissiveIntensity: 2.4 });
  lantern.add(glow);
  const light = new THREE.PointLight(0xffc47a, 6, 15, 1.8);
  lantern.add(light);
  lantern.position.set(0, -0.85, 0.12);
  limbs.armL.add(lantern);
  g.userData = { limbs, cloak, scarfTail, lanternLight: light };
  return g;
}

// Procedural walk / run / idle / glide / attack posing for the hero.
export function poseHero(hero, state, t) {
  const { limbs, cloak, scarfTail } = hero.userData;
  const swing = Math.sin(t * state.cadence) * state.stride;
  limbs.legL.rotation.x = swing;
  limbs.legR.rotation.x = -swing;
  limbs.armL.rotation.x = -swing * 0.75;
  limbs.armR.rotation.x = swing * 0.75;
  limbs.armL.rotation.z = 0.14;
  limbs.armR.rotation.z = -0.14;
  cloak.rotation.x = 0.08 + state.speedRatio * 0.3 + Math.sin(t * 2.1) * 0.03;
  scarfTail.rotation.x = 0.35 + state.speedRatio * 0.8 + Math.sin(t * 3.4) * 0.12;
  if (state.gliding) {
    limbs.armL.rotation.z = 1.25; limbs.armR.rotation.z = -1.25;
    limbs.armL.rotation.x = limbs.armR.rotation.x = -0.4;
    limbs.legL.rotation.x = limbs.legR.rotation.x = 0.35;
    cloak.scale.set(1.7, 0.75, 1.5);
  } else cloak.scale.set(1, 1, 0.78);
  if (state.attackT >= 0) {
    const k = state.attackT; // 0..1 through the swing
    limbs.armR.rotation.x = -2.4 + k * 3.4;
    limbs.armR.rotation.z = -0.5 + Math.sin(k * Math.PI) * 0.9;
    hero.rotation.y += Math.sin(k * Math.PI) * 0.012;
  }
  if (state.riding) {
    limbs.legL.rotation.x = limbs.legR.rotation.x = -0.85;
    limbs.legL.rotation.z = 0.4; limbs.legR.rotation.z = -0.4;
    limbs.armL.rotation.x = limbs.armR.rotation.x = -0.65;
  }
}

// A chestnut horse the hero can ride across the whole valley.
export function makeHorse() {
  const g = new THREE.Group();
  const body = part(new THREE.CapsuleGeometry(0.62, 1.5, 6, 12), 0x9a5a34, 0, 1.55, 0);
  body.rotation.x = Math.PI / 2;
  const neck = part(new THREE.CapsuleGeometry(0.34, 0.8, 4, 10), 0x9a5a34, 0, 2.15, 1.05);
  neck.rotation.x = 0.7;
  const head = part(new THREE.BoxGeometry(0.44, 0.5, 1.05), 0xa8693c, 0, 2.62, 1.62);
  head.rotation.x = 0.35;
  const mane = part(new THREE.BoxGeometry(0.14, 1.25, 0.55), 0x4a2c17, 0, 2.45, 0.82);
  mane.rotation.x = 0.7;
  const tail = part(new THREE.ConeGeometry(0.24, 1.35, 8), 0x4a2c17, 0, 1.55, -1.42);
  tail.rotation.x = Math.PI + 0.35;
  const saddle = part(new THREE.BoxGeometry(0.95, 0.22, 1.05), 0x7b2d4e, 0, 2.12, -0.05);
  const blanket = part(new THREE.BoxGeometry(1.18, 0.5, 1.25), 0x2e7d8c, 0, 1.9, -0.05);
  g.add(body, neck, head, mane, tail, saddle, blanket);
  for (const sx of [-0.24, 0.24]) {
    const ear = part(new THREE.ConeGeometry(0.11, 0.34, 6), 0x8a4f2c, sx, 2.98, 1.38);
    g.add(ear);
    const eye = part(new THREE.SphereGeometry(0.07, 8, 8), 0x1c1410, sx * 1.55, 2.72, 1.78);
    g.add(eye);
  }
  const legs = [];
  for (const [x, z] of [[-0.36, 0.78], [0.36, 0.78], [-0.36, -0.82], [0.36, -0.82]]) {
    const leg = new THREE.Group();
    leg.position.set(x, 1.35, z);
    leg.add(part(new THREE.CapsuleGeometry(0.16, 0.95, 4, 8), 0x8a4f2c, 0, -0.62, 0));
    leg.add(part(new THREE.BoxGeometry(0.3, 0.18, 0.36), 0x3c2a1c, 0, -1.28, 0.04));
    g.add(leg); legs.push(leg);
  }
  g.userData = { legs, tail, head };
  return g;
}

export function poseHorse(horse, speedRatio, t) {
  const { legs, tail, head } = horse.userData;
  const phase = [0, Math.PI, Math.PI * 0.9, Math.PI * 1.9];
  legs.forEach((leg, i) => {
    leg.rotation.x = Math.sin(t * 9 + phase[i]) * 0.62 * speedRatio;
  });
  tail.rotation.z = Math.sin(t * 2.2) * 0.3;
  head.position.y = 2.62 + Math.sin(t * 9) * 0.05 * speedRatio - (1 - speedRatio) * 0.12;
}

// Villagers: simple robed figures with hats, each a different colour.
export function makeVillager(color, hatColor) {
  const g = new THREE.Group();
  g.add(part(new THREE.ConeGeometry(0.55, 1.5, 10), color, 0, 0.75, 0));
  g.add(part(new THREE.CapsuleGeometry(0.3, 0.45, 4, 10), color, 0, 1.42, 0));
  g.add(part(new THREE.SphereGeometry(0.31, 16, 12), 0xf2c49b, 0, 2.0, 0));
  const brim = part(new THREE.CylinderGeometry(0.52, 0.55, 0.09, 14), hatColor, 0, 2.22, 0);
  const top = part(new THREE.CylinderGeometry(0.3, 0.34, 0.34, 12), hatColor, 0, 2.42, 0);
  g.add(brim, top);
  const arms = [];
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.4, 1.62, 0);
    arm.add(part(new THREE.CapsuleGeometry(0.11, 0.44, 4, 8), color, 0, -0.3, 0));
    g.add(arm); arms.push(arm);
  }
  g.userData = { arms };
  return g;
}

// Shadow wisps: dark smoky orbs with burning eyes that hunt the hero.
export function makeWisp() {
  const g = new THREE.Group();
  const body = part(new THREE.IcosahedronGeometry(0.62, 1), 0x241a3e, 0, 0, 0,
    { emissive: 0x5b2ea6, emissiveIntensity: 0.75, transparent: true, opacity: 0.94, flatShading: true });
  g.add(body);
  for (const sx of [-0.2, 0.2]) {
    const eye = part(new THREE.SphereGeometry(0.09, 8, 8), 0xff5d5d, sx, 0.12, 0.55,
      { emissive: 0xff2222, emissiveIntensity: 2.6 });
    g.add(eye);
  }
  for (let i = 0; i < 5; i++) {
    const spike = part(new THREE.ConeGeometry(0.16, 0.85, 6), 0x33235c, 0, -0.75, 0,
      { emissive: 0x5b2ea6, emissiveIntensity: 0.5 });
    spike.rotation.z = (i - 2) * 0.42;
    spike.rotation.x = Math.PI;
    spike.position.x = (i - 2) * 0.24;
    g.add(spike);
  }
  const light = new THREE.PointLight(0x8a4dff, 4, 10, 1.9);
  g.add(light);
  g.userData = { body };
  return g;
}

// One fallen star: a spinning golden crystal with a beam of light so it
// can be spotted from across the valley.
export function makeStar() {
  const g = new THREE.Group();
  const crystal = part(new THREE.OctahedronGeometry(0.55), 0xffe98a, 0, 0, 0,
    { emissive: 0xffb84d, emissiveIntensity: 2.2, metalness: 0.3, roughness: 0.2 });
  crystal.scale.y = 1.7;
  g.add(crystal);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture(), color: 0xffd98c, transparent: true, opacity: 0.85,
    depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  halo.scale.set(3.1, 3.1, 1);
  g.add(halo);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.55, 24, 12, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffd98c, transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
  beam.position.y = 12;
  g.add(beam);
  const light = new THREE.PointLight(0xffc47a, 7, 16, 1.8);
  g.add(light);
  g.userData = { crystal, halo };
  return g;
}

let _glow = null;
export function glowTexture() {
  if (_glow) return _glow;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,220,150,0.55)');
  grad.addColorStop(1, 'rgba(255,200,100,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  _glow = new THREE.CanvasTexture(c);
  return _glow;
}

// A burst of sparks used for star pickups, wisp deaths and quest fanfares.
export class Burst {
  constructor(scene, position, color = 0xffd98c, count = 46, speed = 6) {
    const geo = new THREE.BufferGeometry();
    this.vel = new Float32Array(count * 3);
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos.set([position.x, position.y, position.z], i * 3);
      const a = Math.random() * Math.PI * 2, up = Math.random() * 0.9 + 0.25;
      this.vel.set([Math.cos(a) * speed * Math.random(), up * speed, Math.sin(a) * speed * Math.random()], i * 3);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({
      color, size: 0.32, map: glowTexture(), transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending,
    }));
    this.life = 1;
    scene.add(this.points);
    this.scene = scene;
  }
  update(dt) {
    this.life -= dt * 0.85;
    const pos = this.points.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      this.vel[i * 3 + 1] -= 7.5 * dt;
      pos.setXYZ(i,
        pos.getX(i) + this.vel[i * 3] * dt,
        pos.getY(i) + this.vel[i * 3 + 1] * dt,
        pos.getZ(i) + this.vel[i * 3 + 2] * dt);
    }
    pos.needsUpdate = true;
    this.points.material.opacity = Math.max(0, this.life);
    if (this.life <= 0) {
      this.scene.remove(this.points);
      this.points.geometry.dispose();
      return false;
    }
    return true;
  }
}
