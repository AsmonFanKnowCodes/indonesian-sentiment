import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, DodecahedronGeometry, DoubleSide,
  Float32BufferAttribute, Group, InstancedMesh, Mesh, MeshStandardMaterial, Object3D, OctahedronGeometry,
  Quaternion, Vector3,
} from 'three';

const up = new Vector3(0, 1, 0);
const ground = -0.64;
const barkTones = [0x30291c, 0x3d3427, 0x514737, 0x645442, 0x403e2b].map((tone) => new Color(tone));
const leafTones = [0x26352a, 0x354634, 0x49583b, 0x656e45, 0x7b8052].map((tone) => new Color(tone));
const grassTones = [0x454d32, 0x676b42, 0x848858, 0xa49e66, 0xbeb182].map((tone) => new Color(tone));
const rockTones = [0x303931, 0x3f4941, 0x48564a, 0x4e5a50, 0x596755].map((tone) => new Color(tone));
const cliffExtent = { start: -13, end: 0.35 };

function cliffProfile(z, level) {
  const height = 6.05 + Math.sin(z * 0.79) * 1.02 + Math.cos(z * 1.43) * 0.43;
  const y = ground + height * level;
  const shelf = Math.sin(level * Math.PI * 18 + z * 0.35) * 0.12;
  const x = 8.2 + Math.sin(z * 1.17) * 0.47 + Math.cos(z * 2.49 + level * 1.4) * 0.21
    + level * 0.59 + shelf;
  return [x, y, z];
}

function batch(parent, geometry, material, items) {
  const mesh = new InstancedMesh(geometry, material, items.length);
  const transform = new Object3D();
  for (const [index, { at, scale, tilt, turn, roll, quaternion, tint }] of items.entries()) {
    transform.position.set(...at);
    transform.scale.set(...scale);
    if (quaternion) transform.quaternion.copy(quaternion);
    else transform.rotation.set(tilt ?? 0, turn ?? 0, roll ?? 0);
    transform.updateMatrix();
    mesh.setMatrixAt(index, transform.matrix);
    mesh.setColorAt(index, tint);
  }
  mesh.receiveShadow = true;
  parent.add(mesh);
}

function branch(items, from, to, radius, tint) {
  const start = new Vector3(...from);
  const end = new Vector3(...to);
  const direction = end.clone().sub(start);
  items.push({
    at: start.lerp(end, 0.5).toArray(),
    scale: [radius, direction.length(), radius],
    quaternion: new Quaternion().setFromUnitVectors(up, direction.normalize()),
    tint,
  });
}

function addCliff(parent, stone) {
  const columns = 36;
  const levels = 18;
  const coordinates = [];
  const pigments = [];
  const uv = [];
  const indices = [];
  const sunlight = new Color(0x969f87);
  const shade = new Color(0x596957);
  for (let row = 0; row <= levels; row++) {
    const level = row / levels;
    for (let column = 0; column <= columns; column++) {
      const offset = column / columns;
      const z = cliffExtent.start + (cliffExtent.end - cliffExtent.start) * offset;
      const at = cliffProfile(z, level);
      at[0] += Math.sin(row * 29.7 + column * 7.1) * 0.11;
      coordinates.push(...at);
      const bands = Math.cos(row * 1.99 + column * 0.12 + Math.sin(column * 0.42)) * 0.44;
      const runnels = Math.sin(column * 4.43 + level * 5) * 0.23;
      const tint = shade.clone().lerp(sunlight, Math.max(0.04, 0.47 + bands + runnels));
      pigments.push(tint.r, tint.g, tint.b);
      uv.push(offset * 7.9, level * 4.3);
      if (column === columns || row === levels) continue;
      const here = row * (columns + 1) + column;
      const higher = here + columns + 1;
      indices.push(here, here + 1, higher, here + 1, higher + 1, higher);
    }
  }
  const rockface = new BufferGeometry();
  rockface.setAttribute('position', new Float32BufferAttribute(coordinates, 3));
  rockface.setAttribute('color', new Float32BufferAttribute(pigments, 3));
  rockface.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  rockface.setIndex(indices);
  rockface.computeVertexNormals();
  const material = new MeshStandardMaterial({
    vertexColors: true, map: stone.map, bumpMap: stone.bumpMap, bumpScale: 0.10,
    roughness: 0.98, flatShading: true,
  });
  const cliff = new Mesh(rockface, material);
  cliff.receiveShadow = true;
  parent.add(cliff);
}

function addTerrain(parent, { stone, earth }, random) {
  const floor = new Mesh(new BoxGeometry(38, 0.5, 38), earth);
  floor.position.set(0, ground - 0.25, -5);
  floor.receiveShadow = true;
  parent.add(floor);

  const cliffMaterial = new MeshStandardMaterial({
    roughness: 1, flatShading: true, map: stone.map, bumpMap: stone.bumpMap, bumpScale: 0.16,
  });
  const rocks = [];
  const ledges = [
    // The broken gully walls stay to the sides of the aperture behind the temple.
    { x: -8.2, z: -4.1, w: 4.1, h: 4.1, length: 9.5 },
    { x: 8.0, z: -6.3, w: 1.4, h: 1.6, length: 10.0 },
    { x: -3.0, z: -15.1, w: 16.1, h: 2.8, length: 6.7 },
  ];
  for (const { x, z, w, h, length } of ledges) {
    for (let i = 0; i < 18; i++) {
      const level = h * (random() ** 0.6);
      const breadth = 0.63 + random() * 2.4;
      rocks.push({
        at: [x + (random() - 0.5) * w, ground + level * 0.66, z + (random() - 0.5) * length],
        scale: [breadth, 0.5 + level * 0.64, 0.53 + random() * 1.65],
        tilt: (random() - 0.5) * 0.48,
        turn: random() * Math.PI,
        roll: (random() - 0.5) * 0.57,
        tint: rockTones[i % rockTones.length],
      });
    }
  }
  for (let i = 0; i < 38; i++) {
    const side = i % 2 ? 1 : -1;
    const width = 0.13 + random() ** 2 * 0.62;
    rocks.push({
      at: [side * (4.75 + random() * 2.55), ground + width * 0.34, -2.8 + random() * 8.2],
      scale: [width, 0.18 + width * 0.46, width * 0.81],
      turn: random() * 6.28,
      roll: (random() - 0.5) * 0.6,
      tint: rockTones[i % rockTones.length],
    });
  }
  batch(parent, new DodecahedronGeometry(1, 0), cliffMaterial, rocks);
  addCliff(parent, stone);

  // Weathered paving and ochre earth under the entrance join the ruin to the ravine.
  const paving = [];
  for (let i = 0; i < 17; i++) {
    const z = 3.0 + Math.floor(i / 4) * 0.46 + (random() - 0.5) * 0.19;
    const x = 1.45 + (i % 4 - 1.5) * 0.66 + (z - 3) * 0.55;
    paving.push({
      at: [x, ground + 0.035, z],
      scale: [0.44 + random() * 0.25, 0.045 + random() * 0.09, 0.19 + random() * 0.34],
      turn: (random() - 0.5) * 0.75,
      tilt: (random() - 0.5) * 0.28,
      tint: new Color().setScalar(0.28 + random() * 0.42),
    });
  }
  batch(parent, new BoxGeometry(1, 1, 1), stone, paving);
}

function addWoods(parent, random) {
  const wood = new MeshStandardMaterial({ roughness: 1, flatShading: true });
  const leaves = new MeshStandardMaterial({ roughness: 1, flatShading: true });
  const trunks = [];
  const canopy = [];
  const trees = [
    [-6.9, 1.7, 10.4, 0.62], [6.4, -0.6, 11.7, 0.65],
    [-6.2, -3.7, 9.0, 0.47], [5.55, -3.1, 9.6, 0.51],
    [-6.75, -6.7, 9.4, 0.52], [4.45, -5.6, 9.2, 0.43],
    [-3.9, -6.3, 8.95, 0.33], [2.1, -7.8, 9.6, 0.36],
    [-5.4, -9.0, 8.1, 0.36], [0.95, -8.6, 8.3, 0.37],
  ];
  for (let i = 0; i < 25; i++) {
    trees.push([-16 + random() * 25, -10.4 - random() * 10, 6.4 + random() * 7, 0.13 + random() * 0.28]);
  }
  for (let i = 0; i < 9; i++) {
    const z = -9.7 + i * 1.03 + (random() - 0.5) * 0.48;
    trees.push([6.0 + random() * 1.13, z, 6.2 + random() * 3.2, 0.078 + random() * 0.10]);
  }
  const leafClump = (x, y, z, breadth, density, shade) => {
    for (let index = 0; index < density; index++) {
      const radial = Math.sqrt(random()) * breadth;
      const angle = random() * Math.PI * 2;
      const leafSize = 0.07 + random() ** 1.4 * 0.20;
      canopy.push({
        at: [x + Math.cos(angle) * radial, y + (random() - 0.5) * breadth * 0.79, z + Math.sin(angle) * radial],
        scale: [leafSize * (0.95 + random()), leafSize * (0.58 + random() * 0.48), leafSize * (0.49 + random() * 0.68)],
        turn: angle,
        tilt: (random() - 0.5) * 1.8,
        roll: (random() - 0.5) * 1.9,
        tint: leafTones[Math.min(leafTones.length - 1, Math.floor(random() ** 1.7 * 4) + shade)],
      });
    }
  };
  for (const [index, [x, z, height, width]] of trees.entries()) {
    const depth = index < 10 ? 1 : 0;
    const dim = depth ? 1 : 0.58;
    const base = [x, ground, z];
    const fork = [x + (random() - 0.5) * 0.85, ground + height * 0.46, z + (random() - 0.5) * 1.3];
    const crown = [fork[0] + (random() - 0.5) * 1.3, ground + height * 0.86, fork[2] - 0.52];
    branch(trunks, base, fork, width, barkTones[index % barkTones.length].clone().multiplyScalar(dim));
    branch(trunks, fork, crown, width * 0.7, barkTones[(index + 1) % barkTones.length].clone().multiplyScalar(dim));
    for (let edge = 0; edge < 3; edge++) {
      const sign = edge === 1 ? 1 : -1;
      const from = [fork[0], fork[1] + edge * height * 0.11, fork[2]];
      const end = [from[0] + sign * (0.72 + random() * 1.7), from[1] + 1.2 + random() * 1.25, from[2] - 0.25 + random() * 1.7];
      branch(trunks, from, end, width * 0.42, barkTones[(index + edge) % barkTones.length].clone().multiplyScalar(dim));
      leafClump(...end, depth ? 1.05 + random() * 0.75 : 0.86, depth ? 52 : 14, depth);
    }
    if (!depth) continue;
    for (let root = 0; root < 4; root++) {
      const angle = root * Math.PI * 0.5 + random() * 0.67;
      const tip = [x + Math.cos(angle) * (0.63 + width), ground + 0.01, z + Math.sin(angle) * (0.74 + width)];
      branch(trunks, [x, ground + 0.46, z], tip, width * 0.34, barkTones[2]);
    }
  }

  // Low boughs and ivy frame the scene overhead, like the hanging leaves in the reference.
  for (let i = 0; i < 19; i++) {
    const left = i < 10;
    const x = left ? -7 + i * 0.60 : 3.7 + (i - 10) * 0.57;
    const y = 5.1 + random() * 1.30;
    const z = -3.65 + (random() - 0.5) * 2.5;
    leafClump(x, y, z, 0.83 + random() * 0.42, 85, 1);
    const count = 8 + Math.floor(random() * 8);
    for (let step = 0; step < count; step++) {
      const diagonal = step / count;
      leafClump(x + Math.sin(step * 0.52 + i) * 0.13, y - diagonal * (0.7 + (i % 4) * 0.34), z - 0.48,
        0.17 + diagonal * 0.11, 5, 0);
    }
  }
  for (let bush = 0; bush < 42; bush++) {
    const side = bush % 2 ? 1 : -1;
    const x = side * (4.75 + random() * 4.6);
    const z = -7 + random() * 11;
    leafClump(x, ground + 0.27 + random() * 0.6, z, 0.36 + random() * 0.76, 24, side > 0 ? 1 : 0);
  }
  // Ivy follows cracks on the wall face, with a few darker ropes of vines around it.
  for (let vine = 0; vine < 22; vine++) {
    const z = -10.6 + vine * 0.49 + (random() - 0.5) * 0.55;
    const highStart = 0.48 + random() * 0.49;
    const length = 0.12 + random() ** 2 * 0.55;
    let previous;
    for (let step = 0; step < 9; step++) {
      const level = highStart - (step / 8) * length;
      const at = cliffProfile(z + Math.sin(vine + step * 0.61) * 0.17, level);
      at[0] -= 0.19;
      leafClump(...at, 0.14 + random() * 0.12, 5, vine % 5 === 0 ? 1 : 0);
      if (previous) branch(trunks, previous, at, 0.017, barkTones[0]);
      previous = at;
    }
  }

  batch(parent, new CylinderGeometry(0.63, 1, 1, 7), wood, trunks);
  batch(parent, new OctahedronGeometry(1, 0), leaves, canopy);
}

function addGrasses(parent, random) {
  const positions = [];
  const colors = [];
  const density = 2800;
  for (let index = 0; index < density; index++) {
    const side = index % 3 ? 1 : -1;
    const clearing = index % 6 === 0;
    const x = clearing ? -4.35 + random() * 8.4 : side * (4.69 + random() * 3.5);
    const z = clearing ? 2.88 + random() * 1.2 : -3.5 + random() * 8.3;
    const patch = (Math.sin(x * 3.2 + z * 2.4) + 1) * 0.5;
    const sunlit = side > 0 && z > 0.5;
    const height = clearing ? 0.45 : sunlit ? 1.17 : 0.77;
    const blade = 0.12 + random() ** 2 * height * (0.44 + patch * 0.56);
    const lean = (random() - 0.42) * blade * 0.8;
    const width = 0.014 + random() * 0.028;
    const angle = random() * Math.PI;
    const dx = width * Math.sin(angle);
    const dz = width * Math.cos(angle);
    const bendX = x + lean * 0.38;
    const bendY = ground + blade * 0.54;
    const bendZ = z + blade * 0.13;
    positions.push(
      x - dx, ground, z - dz, x + dx, ground, z + dz, bendX + dx * 0.63, bendY, bendZ + dz * 0.63,
      x - dx, ground, z - dz, bendX + dx * 0.63, bendY, bendZ + dz * 0.63, bendX - dx * 0.63, bendY, bendZ - dz * 0.63,
      bendX - dx * 0.63, bendY, bendZ - dz * 0.63, bendX + dx * 0.63, bendY, bendZ + dz * 0.63, x + lean, ground + blade, z + blade * 0.31,
    );
    const shade = grassTones[Math.floor(random() ** (sunlit ? 0.53 : 1.86) * grassTones.length)];
    for (const exposure of [0.44, 0.48, 0.78, 0.44, 0.78, 0.76, 0.76, 0.78, 1.14]) {
      colors.push(shade.r * exposure, shade.g * exposure, shade.b * exposure);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 1, side: DoubleSide });
  const grasses = new Mesh(geometry, material);
  grasses.receiveShadow = true;
  parent.add(grasses);
}

export function addForestBackdrop(scene, random, materials) {
  const forest = new Group();
  addTerrain(forest, materials, random);
  addWoods(forest, random);
  addGrasses(forest, random);
  scene.add(forest);
}
