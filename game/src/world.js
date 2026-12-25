// The valley of Lumenfall: procedural terrain, lake, village, lighthouse,
// windmill, castle ruin, stone circle, forest and sky. Everything is built
// from primitives and shaders at load time; there are no external assets.
import * as THREE from 'three';

export const WORLD_R = 190;
export const VILLAGE = new THREE.Vector2(0, 26);
export const LAKE = new THREE.Vector2(-78, 66);
export const LIGHTHOUSE = new THREE.Vector2(-118, 96);
export const WINDMILL = new THREE.Vector2(52, -34);
export const CASTLE = new THREE.Vector2(96, -118);
export const STONE_CIRCLE = new THREE.Vector2(-56, -72);
export const DOCK = new THREE.Vector2(-44, 62);

// Deterministic pseudo-random generator so every visit sees the same valley.
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const gauss = (x, z, cx, cz, r) => Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (r * r));

// Height of the land at (x, z). One function drives the mesh, the hero's
// feet, the horse, NPCs, trees and the minimap, so they always agree.
export function groundHeight(x, z) {
  let h = 2.4 * Math.sin(x * 0.017) * Math.cos(z * 0.02)
        + 1.5 * Math.sin(x * 0.043 + 1.7) * Math.sin(z * 0.037)
        + 0.7 * Math.sin(x * 0.11) * Math.cos(z * 0.09) + 2.6;
  // Mountain rim to the north and east, falling away to the lake in the west.
  h += 26 * gauss(x, z, 105, -135, 78);
  h += 17 * gauss(x, z, -30, -150, 70);
  h += 13 * gauss(x, z, 150, -30, 66);
  h += 8 * gauss(x, z, 52, -34, 34);            // windmill hill
  h += 5 * gauss(x, z, -118, 96, 30);           // lighthouse point
  h -= 7.5 * gauss(x, z, LAKE.x, LAKE.y, 46);   // the lake basin
  h -= 3.2 * gauss(x, z, -30, 44, 30);          // river hollow toward the dock
  // Flatten the village green and the stone circle so buildings sit level.
  const flat = (cx, cz, r, level) => {
    const d = Math.hypot(x - cx, z - cz);
    const t = THREE.MathUtils.smoothstep(d, r * 0.45, r);
    h = level * (1 - t) + h * t;
  };
  flat(VILLAGE.x, VILLAGE.y, 40, 3.1);
  flat(STONE_CIRCLE.x, STONE_CIRCLE.y, 24, 4.4);
  flat(WINDMILL.x, WINDMILL.y, 17, 10.6);
  flat(CASTLE.x, CASTLE.y, 30, 24.5);
  // The edge of the world rises into misty hills the hero cannot cross.
  const edge = Math.hypot(x, z);
  if (edge > WORLD_R - 26) h += (edge - (WORLD_R - 26)) * 0.34;
  return h;
}

// The hero's route: village -> dock -> lighthouse, and village -> windmill
// -> castle, with a branch to the stone circle. Drawn into the terrain
// colours as a dirt road and shown on the map.
export const ROUTES = [
  [[0, 26], [-18, 40], [-44, 62], [-72, 80], [-104, 92], [-118, 96]],
  [[0, 26], [22, 4], [40, -16], [52, -34], [70, -70], [86, -98], [96, -118]],
  [[0, 26], [-20, -6], [-40, -40], [-56, -72]],
];

function distToRoutes(x, z) {
  let best = 1e9;
  for (const route of ROUTES) {
    for (let i = 0; i < route.length - 1; i++) {
      const [ax, az] = route[i], [bx, bz] = route[i + 1];
      const dx = bx - ax, dz = bz - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
      best = Math.min(best, Math.hypot(x - (ax + dx * t), z - (az + dz * t)));
    }
  }
  return best;
}

const C = (hex) => new THREE.Color(hex);

function terrainMesh() {
  const size = WORLD_R * 2 + 60, seg = 150;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const sand = C(0xe8cf9a), grass = C(0x69b84e), meadow = C(0x93d95e),
        forest = C(0x3d7d43), rock = C(0x8a7f78), snow = C(0xf4f7ff),
        dirt = C(0xb98a5a), bed = C(0x9a8a63), tmp = new THREE.Color();
  const rand = rng(1234);
  const jitter = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) jitter[i] = rand();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = groundHeight(x, z);
    pos.setY(i, h);
    const slope = Math.abs(groundHeight(x + 2, z) - h) + Math.abs(groundHeight(x, z + 2) - h);
    if (h < 0.9) tmp.copy(bed);
    else if (h < 1.7) tmp.copy(sand);
    else if (h > 30) tmp.copy(snow);
    else if (h > 19 || slope > 2.6) tmp.copy(rock);
    else if (h > 11) tmp.copy(forest);
    else tmp.copy(grass).lerp(meadow, jitter[i] * 0.8);
    const road = distToRoutes(x, z);
    if (road < 3.4 && h > 1.2) tmp.lerp(dirt, 1 - road / 3.4);
    const shade = 0.92 + jitter[i] * 0.16;
    colors[i * 3] = tmp.r * shade; colors[i * 3 + 1] = tmp.g * shade; colors[i * 3 + 2] = tmp.b * shade;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  mesh.receiveShadow = true;
  return mesh;
}

function waterMesh() {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: { uTime: { value: 0 }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uDusk: { value: 0 } },
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz;
      gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `varying vec3 vW; uniform float uTime; uniform vec3 uSun; uniform float uDusk;
      void main(){
        float ripple = sin(vW.x*0.55 + uTime*1.6) * sin(vW.z*0.5 - uTime*1.3);
        float sparkle = pow(max(0.0, sin(vW.x*1.4 + uTime*2.2) * sin(vW.z*1.6 - uTime*1.8)), 8.0) * 0.55;
        vec3 deep = mix(vec3(0.05,0.32,0.48), vec3(0.10,0.10,0.30), uDusk);
        vec3 sky  = mix(vec3(0.45,0.78,0.92), vec3(0.98,0.55,0.30), uDusk);
        vec3 col = mix(deep, sky, 0.35 + 0.25*ripple) + sparkle * vec3(1.0,0.85,0.55);
        gl_FragColor = vec4(col, 0.86);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(60, 48), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(LAKE.x + 6, 0.95, LAKE.y);
  return mesh;
}

const mat = (color, opts = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...opts });

function box(w, h, d, color, x = 0, y = 0, z = 0, opts) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, opts));
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  return m;
}

function house(rand, wallColor, roofColor) {
  const g = new THREE.Group();
  const w = 5 + rand() * 2.4, d = 4.6 + rand() * 2, h = 3.1 + rand() * 1.1;
  g.add(box(w, h, d, wallColor, 0, h / 2, 0));
  const roof = new THREE.Mesh(new THREE.ConeGeometry(1, 2.3, 4), mat(roofColor));
  roof.position.y = h + 1.15; roof.rotation.y = Math.PI / 4;
  roof.scale.set(w * 0.74, 1, d * 0.74);
  roof.castShadow = true; g.add(roof);
  g.add(box(0.95, 1.9, 0.12, 0x6b4423, 0, 0.95, d / 2 + 0.04));
  const winMat = mat(0xffc45e, { emissive: 0xff9d2e, emissiveIntensity: 1.6 });
  for (const sx of [-1, 1]) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.9, 0.1), winMat);
    win.position.set(sx * w * 0.3, 1.8, d / 2 + 0.04); g.add(win);
  }
  g.add(box(0.55, 1.5, 0.55, 0x9a8d84, w * 0.28, h + 1.5, 0));
  g.userData.radius = Math.max(w, d) * 0.62;
  return g;
}

function windmill() {
  const g = new THREE.Group();
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 3.1, 11, 10), mat(0xf2e4c8));
  tower.position.y = 5.5; tower.castShadow = true; g.add(tower);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(2.7, 2.6, 10), mat(0xb5523c));
  cap.position.y = 12.2; cap.castShadow = true; g.add(cap);
  const blades = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Group();
    arm.add(box(0.28, 7.6, 0.14, 0x7a5230, 0, 3.8, 0));
    arm.add(box(1.7, 5.6, 0.06, 0xfff6dd, 0.95, 4.6, 0.05));
    arm.rotation.z = i * Math.PI / 2;
    blades.add(arm);
  }
  blades.position.set(0, 10.6, 2.6);
  g.add(blades);
  g.userData.blades = blades;
  g.userData.radius = 3.6;
  return g;
}

function lighthouse() {
  const g = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const seg = new THREE.Mesh(
      new THREE.CylinderGeometry(2.5 - i * 0.22, 2.72 - i * 0.22, 3.4, 14),
      mat(i % 2 ? 0xd94f3d : 0xf7f0dd));
    seg.position.y = 1.7 + i * 3.4; seg.castShadow = true; g.add(seg);
  }
  const lampRoom = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.7, 2.1, 10),
    mat(0xffe9a8, { emissive: 0xffc45e, emissiveIntensity: 0.25, transparent: true, opacity: 0.92 }));
  lampRoom.position.y = 18.1; g.add(lampRoom);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(2.2, 1.9, 10), mat(0x33415e));
  cap.position.y = 20.1; cap.castShadow = true; g.add(cap);
  const beam = new THREE.Mesh(new THREE.ConeGeometry(4.6, 46, 20, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffe6a0, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
  beam.rotation.z = Math.PI / 2 - 0.06;
  beam.position.set(23, 18.1, 0);
  const beamPivot = new THREE.Group();
  beamPivot.add(beam); g.add(beamPivot);
  const lamp = new THREE.PointLight(0xffd98c, 0, 90, 1.6);
  lamp.position.y = 18.1; g.add(lamp);
  g.userData = { radius: 3.4, beamPivot, beam, lamp, lampRoom };
  return g;
}

function castleRuin(rand) {
  const g = new THREE.Group();
  const stone = 0x9aa0ad;
  for (const [x, z, h] of [[-7, -5, 15], [7, -5, 11], [-7, 6, 9], [7, 6, 17]]) {
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.1, h, 9), mat(stone));
    tower.position.set(x, h / 2, z); tower.castShadow = true; g.add(tower);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 1, 9), mat(0x7e8593));
    rim.position.set(x, h + 0.4, z); g.add(rim);
  }
  g.add(box(17, 7, 1.6, stone, 0, 3.5, -5.4));
  g.add(box(1.6, 6, 13, stone, -7.4, 3, 0));
  g.add(box(1.6, 5, 13, stone, 7.4, 2.5, 0));
  const banner = box(1.7, 4.4, 0.08, 0x7b2d8b, 0, 6.4, -4.4);
  g.add(banner);
  g.userData = { radius: 9, banner };
  return g;
}

function stoneCircle(rand) {
  const g = new THREE.Group();
  const runeMat = mat(0x8ff2ff, { emissive: 0x2ec5e8, emissiveIntensity: 1.8 });
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const h = 3.4 + rand() * 1.8;
    const stone = box(1.5, h, 0.9, 0x8d94a6, Math.cos(a) * 8.5, h / 2, Math.sin(a) * 8.5);
    stone.rotation.y = -a; stone.rotation.z = (rand() - 0.5) * 0.12;
    g.add(stone);
    const rune = new THREE.Mesh(new THREE.OctahedronGeometry(0.34), runeMat);
    rune.position.set(Math.cos(a) * 8.5, h + 0.7, Math.sin(a) * 8.5);
    g.add(rune);
  }
  const ring = new THREE.Mesh(new THREE.RingGeometry(7.6, 8.1, 48),
    new THREE.MeshBasicMaterial({ color: 0x63e6ff, transparent: true, opacity: 0.5, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.12;
  g.add(ring);
  g.userData = { radius: 0, ring };
  return g;
}

function scatterNature(scene, colliders) {
  const rand = rng(777);
  const clearOf = (x, z) =>
    distToRoutes(x, z) > 5 && Math.hypot(x - VILLAGE.x, z - VILLAGE.y) > 24 &&
    Math.hypot(x - STONE_CIRCLE.x, z - STONE_CIRCLE.y) > 13 &&
    Math.hypot(x - CASTLE.x, z - CASTLE.y) > 15 && Math.hypot(x, z) < WORLD_R - 14;
  // Pine and round trees as two instanced meshes each.
  const spots = [];
  for (let i = 0; i < 2600 && spots.length < 420; i++) {
    const x = (rand() - 0.5) * WORLD_R * 2, z = (rand() - 0.5) * WORLD_R * 2;
    const h = groundHeight(x, z);
    if (h < 1.8 || h > 24 || !clearOf(x, z)) continue;
    if (rand() < 0.45 && Math.hypot(x + 20, z + 40) > 90) continue; // denser forest north-west
    spots.push([x, z, h, 0.8 + rand() * 0.9]);
  }
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22, 0.34, 2.2, 6), mat(0x6b4423), spots.length);
  const pine = new THREE.InstancedMesh(new THREE.ConeGeometry(1.55, 5.2, 8), mat(0x2e6b3e), spots.length);
  const leaf = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.55, 1), mat(0x4d9b47), spots.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3();
  const leafColor = new THREE.Color();
  spots.forEach(([x, z, h, sc], i) => {
    e.set(0, rand() * Math.PI * 2, 0); q.setFromEuler(e);
    m.compose(v.set(x, h + 1.1 * sc, z), q, s.set(sc, sc, sc)); trunk.setMatrixAt(i, m);
    const isPine = h > 8 || rand() < 0.45;
    m.compose(v.set(x, h + (isPine ? 4.6 : 4.1) * sc, z), q, s.set(sc, sc, sc));
    (isPine ? pine : leaf).setMatrixAt(i, m);
    m.compose(v.set(x, -60, z), q, s.set(0.001, 0.001, 0.001));
    (isPine ? leaf : pine).setMatrixAt(i, m);
    leafColor.setHSL(0.26 + rand() * 0.09, 0.55, 0.3 + rand() * 0.16);
    leaf.setColorAt(i, leafColor);
    if (i % 3 === 0) colliders.push({ x, z, r: 0.7 });
  });
  for (const mesh of [trunk, pine, leaf]) { mesh.castShadow = true; scene.add(mesh); }
  // Rocks, flowers and glowing mushrooms.
  const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), mat(0x8a8f9c), 130);
  for (let i = 0; i < 130; i++) {
    const x = (rand() - 0.5) * WORLD_R * 2, z = (rand() - 0.5) * WORLD_R * 2;
    const sc = 0.4 + rand() * 1.7;
    e.set(rand() * 3, rand() * 3, rand() * 3); q.setFromEuler(e);
    m.compose(v.set(x, groundHeight(x, z) + sc * 0.3, z), q, s.set(sc, sc * 0.75, sc));
    rocks.setMatrixAt(i, m);
  }
  rocks.castShadow = true; scene.add(rocks);
  const flowers = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.17, 0),
    new THREE.MeshStandardMaterial({ roughness: 0.6, emissiveIntensity: 0.35 }), 700);
  const fc = new THREE.Color();
  for (let i = 0; i < 700; i++) {
    const x = (rand() - 0.5) * 300, z = (rand() - 0.5) * 300;
    const h = groundHeight(x, z);
    m.compose(v.set(x, h < 1.6 ? -30 : h + 0.32, z), q.identity(), s.set(1, 1.5, 1));
    flowers.setMatrixAt(i, m);
    fc.setHSL(rand(), 0.85, 0.62); flowers.setColorAt(i, fc);
  }
  scene.add(flowers);
  return spots.length;
}

function skyAndLights(scene) {
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uTop: { value: C(0x3a6fd8) }, uHorizon: { value: C(0xffd9a0) }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: C(0xffe6b0) } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `varying vec3 vDir; uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uSunDir; uniform vec3 uSunCol;
      void main(){
        float t = clamp(vDir.y * 1.6 + 0.18, 0.0, 1.0);
        vec3 col = mix(uHorizon, uTop, pow(t, 0.75));
        float sun = max(dot(normalize(vDir), normalize(uSunDir)), 0.0);
        col += uSunCol * (pow(sun, 350.0) * 1.6 + pow(sun, 18.0) * 0.38);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(620, 32, 18), skyMat));
  const sun = new THREE.DirectionalLight(0xffe2b0, 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -70; sun.shadow.camera.right = 70;
  sun.shadow.camera.top = 70; sun.shadow.camera.bottom = -70;
  sun.shadow.camera.far = 420; sun.shadow.bias = -0.0015; sun.shadow.normalBias = 1.2;
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(0xbfe0ff, 0x5d7a45, 0.75);
  scene.add(hemi);
  // Stars that fade in at night, and drifting low-poly clouds.
  const starGeo = new THREE.BufferGeometry();
  const sp = new Float32Array(900 * 3), rand = rng(42);
  for (let i = 0; i < 900; i++) {
    const a = rand() * Math.PI * 2, y = 0.12 + rand() * 0.85, r = Math.sqrt(1 - y * y) * 580;
    sp.set([Math.cos(a) * r, y * 580, Math.sin(a) * r], i * 3);
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false }));
  scene.add(stars);
  const clouds = new THREE.Group();
  const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, roughness: 1, flatShading: true });
  for (let i = 0; i < 26; i++) {
    const cloud = new THREE.Group();
    const puffs = 3 + Math.floor(rand() * 4);
    for (let j = 0; j < puffs; j++) {
      const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(4 + rand() * 6, 1), cloudMat);
      puff.position.set(j * 6 - puffs * 3, rand() * 2, rand() * 5);
      puff.scale.y = 0.42;
      cloud.add(puff);
    }
    cloud.position.set((rand() - 0.5) * 560, 92 + rand() * 36, (rand() - 0.5) * 560); cloud.scale.setScalar(0.75);
    clouds.add(cloud);
  }
  scene.add(clouds);
  return { skyMat, sun, hemi, stars, clouds };
}

// Builds the whole valley and returns the animated landmarks.
export function buildWorld(scene) {
  const rand = rng(2026);
  const colliders = [];
  scene.fog = new THREE.Fog(0xf2c99a, 90, 430);
  scene.add(terrainMesh());
  const water = waterMesh();
  scene.add(water);
  const sky = skyAndLights(scene);
  const place = (obj, x, z, rotY = 0) => {
    obj.position.set(x, groundHeight(x, z), z);
    obj.rotation.y = rotY;
    scene.add(obj);
    if (obj.userData.radius) colliders.push({ x, z, r: obj.userData.radius });
    return obj;
  };
  // Village: houses around a green, market stalls, lamps and a well.
  const walls = [0xf6e3c2, 0xf3d9b8, 0xe9f0e2, 0xf7e8e8, 0xe2e9f7];
  const roofs = [0xb5523c, 0x8a4b8f, 0x3f6d8e, 0xc46a2d, 0x5d7a45];
  const houseSpots = [[-13, 14], [-15, 30], [-8, 42], [10, 12], [15, 28], [9, 43], [-2, 8], [20, 40]];
  houseSpots.forEach(([x, z], i) => place(house(rand, walls[i % 5], roofs[i % 5]), x, z, Math.atan2(VILLAGE.x - x, VILLAGE.y - z)));
  for (const [x, z, c] of [[-6, 24, 0xd94f6a], [6, 24, 0x3fa7d6], [0, 34, 0xf2b544]]) {
    const stall = new THREE.Group();
    stall.add(box(3.4, 1.1, 1.8, 0x8a6238, 0, 0.55, 0));
    const awning = box(3.9, 0.14, 2.5, c, 0, 2.5, 0); awning.rotation.x = 0.22; stall.add(awning);
    for (const sx of [-1.6, 1.6]) stall.add(box(0.14, 2.5, 0.14, 0x6b4423, sx, 1.25, 0.9));
    for (let i = 0; i < 6; i++) {
      const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), mat([0xff8c42, 0xe8452c, 0x9be15d][i % 3]));
      fruit.position.set(-1.3 + i * 0.52, 1.32, 0.3); stall.add(fruit);
    }
    stall.userData.radius = 2;
    place(stall, x, z, rand() * 0.6 - 0.3);
  }
  const lampHeads = [];
  for (const [x, z] of [[-9, 20], [9, 20], [-9, 36], [9, 36], [0, 16], [-30, 50], [34, -8], [-48, -58]]) {
    const post = new THREE.Group();
    post.add(box(0.16, 3.4, 0.16, 0x3c3f4a, 0, 1.7, 0));
    const head = new THREE.Mesh(new THREE.OctahedronGeometry(0.42),
      mat(0xffd98c, { emissive: 0xffb84d, emissiveIntensity: 0.4 }));
    head.position.y = 3.6; post.add(head); lampHeads.push(head);
    place(post, x, z);
  }
  // Dock and a little boat on the lake.
  const dock = new THREE.Group();
  for (let i = 0; i < 7; i++) dock.add(box(3, 0.22, 1.1, 0x8a6238, 0, 0, -i * 1.25));
  for (const sx of [-1.3, 1.3]) dock.add(box(0.24, 2.4, 0.24, 0x6b4423, sx, -1, -7));
  dock.position.set(DOCK.x, 1.35, DOCK.y); dock.rotation.y = 0.7;
  scene.add(dock);
  const boat = new THREE.Group();
  const hull = box(2.2, 0.9, 5.2, 0x9a5a34, 0, 0.45, 0); boat.add(hull);
  boat.add(box(0.14, 4.6, 0.14, 0x6b4423, 0, 2.8, 0));
  const sail = new THREE.Mesh(new THREE.ConeGeometry(1.7, 3.6, 3), mat(0xfff6dd, { side: THREE.DoubleSide }));
  sail.position.set(0.5, 3, 0); sail.rotation.z = 0.25; boat.add(sail);
  boat.position.set(-58, 0.95, 74); boat.rotation.y = 0.9;
  scene.add(boat);
  // Signposts along the route, so the road reads as a journey.
  for (const [x, z, rot] of [[-14, 36, 2.4], [18, 0, -0.7], [-34, -34, 2.9], [62, -52, -0.5]]) {
    const sign = new THREE.Group();
    sign.add(box(0.18, 2.6, 0.18, 0x6b4423, 0, 1.3, 0));
    const board = box(2.1, 0.5, 0.1, 0xa9743f, 0.8, 2.25, 0); sign.add(board);
    place(sign, x, z, rot);
  }
  const mill = place(windmill(), WINDMILL.x, WINDMILL.y, 0.5);
  const light = place(lighthouse(), LIGHTHOUSE.x, LIGHTHOUSE.y, 0);
  const castle = place(castleRuin(rand), CASTLE.x, CASTLE.y, -0.4);
  const circle = place(stoneCircle(rand), STONE_CIRCLE.x, STONE_CIRCLE.y);
  const treeCount = scatterNature(scene, colliders);
  return { water, sky, mill, light, castle, circle, boat, lampHeads, colliders, treeCount };
}

// Where the twelve fallen stars landed: rooftops, ruins, lake and peaks.
export const STAR_SPOTS = [
  [6, 24], [-44, 60], [-112, 88], [52, -27], [96, -110], [-56, -72],
  [28, 58], [-24, -18], [74, 34], [-92, 18], [120, -64], [12, -96],
];
