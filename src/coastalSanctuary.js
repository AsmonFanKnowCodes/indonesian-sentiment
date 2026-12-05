import {
  BoxGeometry, BufferGeometry, Color, ConeGeometry, CylinderGeometry, ExtrudeGeometry,
  Float32BufferAttribute, Group, InstancedMesh, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, Object3D, PlaneGeometry, Points, PointsMaterial, ShaderMaterial, Shape,
} from 'three';

const seaLevel = -0.72;

function blocks(parent, material, pieces) {
  const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), material, pieces.length);
  const transform = new Object3D();
  pieces.forEach(([x, y, z, width, height, depth, turn = 0], index) => {
    transform.position.set(x, y, z);
    transform.scale.set(width, height, depth);
    transform.rotation.y = turn;
    transform.updateMatrix();
    mesh.setMatrixAt(index, transform.matrix);
  });
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addSea(scene, extendedWater) {
  const material = new ShaderMaterial({
    uniforms: {
      tide: { value: 0 },
      deep: { value: new Color(0x447f9c) },
      shallow: { value: new Color(0x6daac3) },
      horizon: { value: new Color(0x879fbc) },
      foam: { value: new Color(0xe2f2ed) },
      candle: { value: new Color(0xffcf84) },
    },
    vertexShader: `
      varying vec2 coast;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        coast = world.xz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      uniform float tide;
      uniform vec3 deep;
      uniform vec3 shallow;
      uniform vec3 horizon;
      uniform vec3 foam;
      uniform vec3 candle;
      varying vec2 coast;

      float grain(vec2 cell) {
        return fract(sin(dot(cell, vec2(27.19, 91.37))) * 7338.13);
      }
      void main() {
        vec2 p = floor(coast * vec2(12.0, 9.0)) / vec2(12.0, 9.0);
        float distanceToPier = length((p + vec2(0.1, 0.2)) / vec2(6.9, 4.7));
        float shoal = 1.0 - smoothstep(0.72, 1.72, distanceToPier);
        float distanceShade = smoothstep(9.0, 28.0, -p.y + abs(p.x) * 0.26);
        vec3 color = mix(mix(deep, shallow, shoal), horizon, distanceShade);
        float wave = grain(floor(p * vec2(1.11, 4.15)));
        float ribbon = sin(p.y * 22.0 + p.x * 0.6 + tide * 2.3 + sin(p.x * 1.8));
        float glint = step(0.72, wave) * step(0.91, ribbon) * (1.0 - distanceShade * 0.62);
        float flecks = grain(floor(p * vec2(7.0, 9.0))) * 0.055;
        float surf = step(0.91, sin(distanceToPier * 40.0 - tide * 1.6)) * step(0.70, shoal);
        float harborLight = 1.0 - smoothstep(0.35, 4.5, abs(p.x - 3.45 + sin(p.y * 0.27) * 1.35));
        vec3 reflection = mix(foam, candle, harborLight * shoal * 0.43);
        gl_FragColor = vec4(mix(color - flecks * 0.32, reflection, max(glint * 0.68, surf * 0.37)), 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const sea = new Mesh(new PlaneGeometry(extendedWater ? 260 : 100, extendedWater ? 280 : 84), material);
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(0, seaLevel, -20);
  scene.add(sea);
  return (time) => { material.uniforms.tide.value = time; };
}

function addIslands(scene, random) {
  const rock = new MeshStandardMaterial({ color: 0x8a9fba, roughness: 1, flatShading: true });
  const lightRock = new MeshStandardMaterial({ color: 0xb0b7c6, roughness: 1, flatShading: true });
  const frost = new MeshStandardMaterial({ color: 0xe5edf4, roughness: 1, flatShading: true });
  const geometry = new CylinderGeometry(0.44, 1, 1, 6);
  const shore = [
    [-11.6, -17, 4.1, 1.45], [-7.5, -16.9, 2.9, 1.3],
    [1.0, -19, 2.3, 0.9], [4.8, -18.3, 4.6, 1.7], [9.1, -16.8, 4.4, 2.2],
  ];
  for (const [x, z, width, height] of shore) {
    const island = new Mesh(geometry, x > 4 ? lightRock : rock);
    island.position.set(x, seaLevel + height * 0.4, z);
    island.scale.set(width, height, 1.3 + random() * 1.2);
    island.rotation.y = 0.18 + random() * 0.36;
    scene.add(island);
    const cap = new Mesh(geometry, frost);
    cap.position.copy(island.position);
    cap.position.y += height * 0.34;
    cap.scale.set(width * 0.48, height * 0.32, island.scale.z * 0.50);
    cap.rotation.y = island.rotation.y;
    scene.add(cap);
  }
}

function addBoat(scene, x, z, direction) {
  const hull = new MeshStandardMaterial({ color: 0xa45a58, roughness: 1 });
  const timber = new MeshStandardMaterial({ color: 0xc6986d, roughness: 1 });
  const sail = new MeshStandardMaterial({ color: 0xffedd1, roughness: 1 });
  const boat = new Group();
  boat.position.set(x, seaLevel + 0.08, z);
  boat.rotation.y = direction;
  blocks(boat, hull, [[0, 0.05, 0, 0.43, 0.18, 1.15], [0, 0.05, 0.53, 0.33, 0.15, 0.32, Math.PI / 4]]);
  blocks(boat, timber, [[0, 0.15, -0.06, 0.44, 0.04, 0.93], [0, 0.53, 0.03, 0.045, 0.84, 0.045]]);
  const canvas = new Mesh(new CylinderGeometry(0, 0.44, 0.55, 3), sail);
  canvas.scale.z = 0.13;
  canvas.rotation.y = Math.PI / 5;
  canvas.position.set(0.17, 0.57, 0.06);
  boat.add(canvas);
  scene.add(boat);
  return boat;
}

export function addForegroundSailboat(scene) {
  const boat = addBoat(scene, 1.8, 0, -0.56);
  boat.scale.setScalar(2.1);
  boat.visible = false;
  const wake = new MeshBasicMaterial({ color: 0xaccbdb, transparent: true, opacity: 0.62, depthWrite: false });
  blocks(boat, wake, [
    [-0.15, -0.032, -0.66, 0.068, 0.012, 0.32, 0.32],
    [0.16, -0.032, -0.67, 0.063, 0.012, 0.30, -0.35],
    [-0.23, -0.032, -1.06, 0.056, 0.012, 0.21, 0.29],
    [0.26, -0.032, -1.06, 0.051, 0.012, 0.21, -0.32],
  ]);

  return {
    resize(halfHeight, portrait) {
      boat.visible = portrait >= 0.66;
      boat.position.z = Math.max(10, halfHeight * 1.06);
    },
    setTime(time) {
      if (!boat.visible) return;
      boat.position.y = seaLevel + 0.085 + Math.sin(time * 1.2) * 0.035;
      boat.rotation.z = Math.sin(time * 1.1) * 0.032;
    },
  };
}

function addTemple(scene, { limestone, stone, clay, snow, amber }, wide) {
  const temple = new Group();
  temple.position.set(wide ? 3.18 : -3.35, 0.35, wide ? -2.14 : -1.72);
  if (wide) temple.scale.setScalar(1.65);
  scene.add(temple);
  blocks(temple, stone, [[0, 0.07, 0, 2.38, 0.17, 1.52], [0, 0.16, 0.03, 2.15, 0.15, 1.31]]);
  blocks(temple, snow, [[0, 0.23, 0.02, 2.12, 0.08, 1.33]]);
  blocks(temple, stone, [[0, 0.80, -0.39, 1.80, 1.05, 0.37]]);
  blocks(temple, amber, [[0, 0.82, -0.197, 0.39, 0.72, 0.031]]);
  blocks(temple, limestone, [
    [-0.78, 0.83, 0.44, 0.20, 1.15, 0.23], [-0.28, 0.83, 0.44, 0.20, 1.15, 0.23],
    [0.28, 0.83, 0.44, 0.20, 1.15, 0.23], [0.78, 0.83, 0.44, 0.20, 1.15, 0.23],
    [0, 1.42, 0.03, 2.14, 0.18, 1.43], [0, 1.49, 0.16, 2.19, 0.08, 1.48],
  ]);
  const roofProfile = new Shape();
  roofProfile.moveTo(-1.13, 0);
  roofProfile.lineTo(0, 0.61);
  roofProfile.lineTo(1.13, 0);
  roofProfile.closePath();
  const roof = new Mesh(new ExtrudeGeometry(roofProfile, { depth: 1.42, bevelEnabled: false }), clay);
  roof.position.set(0, 1.52, -0.66);
  temple.add(roof);
  const ridge = new BoxGeometry(1.31, 0.075, 1.49);
  for (const side of [-1, 1]) {
    const cap = new Mesh(ridge, snow);
    cap.position.set(side * 0.56, 1.86, 0.04);
    cap.rotation.z = -side * 0.49;
    temple.add(cap);
  }
  // Small lightning-shaped gold relief on the temple's pediment.
  const bolt = new Shape();
  bolt.moveTo(0.09, 0.25);
  bolt.lineTo(-0.07, 0.12);
  bolt.lineTo(0.005, 0.12);
  bolt.lineTo(-0.055, -0.025);
  bolt.lineTo(0.10, 0.145);
  bolt.lineTo(0.025, 0.145);
  bolt.closePath();
  const relief = new Mesh(new ExtrudeGeometry(bolt, { depth: 0.014, bevelEnabled: false }), amber);
  relief.position.set(0, 1.61, 0.77);
  temple.add(relief);
}

function addFir(scene, { fir, firShade, snow, clay, amber }, x, y, z, scale) {
  const tree = new Group();
  tree.position.set(x, y, z);
  tree.scale.setScalar(scale);
  scene.add(tree);
  blocks(tree, clay, [[0, 0.19, 0, 0.15, 0.38, 0.17]]);
  const tiers = [[0.47, 0.52, 0.63], [0.84, 0.42, 0.66], [1.17, 0.31, 0.67]];
  tiers.forEach(([center, radius, height], index) => {
    const bough = new Mesh(new ConeGeometry(radius, height, 7), index === 1 ? firShade : fir);
    bough.position.y = center;
    tree.add(bough);
    const frost = new Mesh(new ConeGeometry(radius * 0.58, height * 0.59, 7), snow);
    frost.position.y = center + height * 0.23;
    tree.add(frost);
  });
  blocks(tree, amber, [
    [-0.26, 0.61, 0.24, 0.09, 0.079, 0.045], [0.17, 0.61, 0.32, 0.10, 0.073, 0.05],
    [-0.14, 0.90, 0.22, 0.086, 0.075, 0.05], [0.10, 1.05, 0.22, 0.084, 0.078, 0.04],
    [0, 1.55, 0.01, 0.105, 0.38, 0.055], [0, 1.55, 0.012, 0.31, 0.095, 0.055],
  ]);
  blocks(tree, clay, [[0.03, 0.61, 0.39, 0.09, 0.085, 0.044], [-0.17, 0.82, 0.28, 0.08, 0.08, 0.043]]);
}

function addWaterfront(scene, { limestone, stone, clay, blue, shadow, snow, amber, fir, firShade }, wide) {
  const homes = new Group();
  if (wide) homes.position.x = 2.86;
  scene.add(homes);
  blocks(homes, stone, [
    [3.53, 0.43, -1.85, 2.05, 0.23, 1.46],
    [4.62, -0.02, 1.27, 0.90, 0.42, 2.0, 0.09],
  ]);
  blocks(homes, limestone, [
    [3.42, 0.92, -1.89, 1.22, 0.82, 1.1],
    [4.19, 0.78, -1.93, 0.68, 0.54, 0.91],
    [4.0, 0.46, 0.31, 0.40, 0.28, 0.41],
  ]);
  blocks(homes, blue, [[3.49, 0.74, -1.33, 0.34, 0.47, 0.035]]);
  blocks(homes, shadow, [[3.86, 0.59, -1.32, 0.19, 0.20, 0.04]]);
  blocks(homes, clay, [
    [3.43, 1.38, -1.86, 1.37, 0.15, 1.22],
    [4.18, 1.07, -1.92, 0.78, 0.13, 1.02],
    [4.0, 0.65, 0.31, 0.36, 0.17, 0.35],
  ]);
  blocks(homes, snow, [
    [3.43, 1.47, -1.86, 1.39, 0.08, 1.26], [4.18, 1.15, -1.92, 0.81, 0.07, 1.03],
    [4.29, 0.38, 0.85, 0.96, 0.11, 0.74], [-4.32, 0.35, 1.72, 0.49, 0.08, 0.93],
    [4.08, 0.35, 2.12, 0.52, 0.10, 0.40], [-3.84, 0.34, 2.31, 0.88, 0.07, 0.39],
  ]);
  blocks(homes, amber, [[3.02, 1.02, -1.32, 0.22, 0.21, 0.03], [3.86, 0.88, -1.29, 0.13, 0.17, 0.035]]);
  addTemple(scene, { limestone, stone, clay, snow, amber }, wide);
  const firColors = { fir, firShade, snow, clay, amber };
  addFir(scene, firColors, wide ? 7.50 : 3.67, 0.30, -0.52, 1.28);
  addFir(scene, firColors, wide ? -7.39 : -4.19, 0.30, wide ? -1.45 : 1.40, wide ? 1.22 : 0.72);
  addFir(scene, firColors, wide ? 6.52 : 4.52, 0.31, -2.11, 0.72);
  if (wide) addFir(scene, firColors, -1.35, 0.31, -2.18, 0.84);
}

function addGarland(scene, { fir, amber, clay }, wide) {
  const greens = [];
  const lights = [];
  const start = wide ? -7.86 : -4.3;
  const count = wide ? 66 : 37;
  const front = wide ? 3.012 : 2.617;
  for (let index = 0; index < count; index++) {
    const x = start + index * 0.239;
    const y = 0.16 - (1 - Math.cos(index * Math.PI / 4.5)) * 0.10;
    greens.push([x, y, front, 0.255, 0.087, 0.095]);
    if (index % 2 === 0) lights.push([x, y - 0.048, front + 0.061, 0.076, 0.095, 0.042]);
  }
  blocks(scene, fir, greens);
  blocks(scene, amber, lights);
  blocks(scene, clay, Array.from({ length: wide ? 8 : 5 }, (_, index) => [start + index * 2.15, 0.116, front + 0.064, 0.135, 0.13, 0.048]));
}

export function addCoastalSanctuary(scene, random, materials, { wide = false, extendedWater = false } = {}) {
  const setSeaTime = addSea(scene, extendedWater);
  addIslands(scene, random);
  addWaterfront(scene, materials, wide);
  addGarland(scene, materials, wide);
  const boats = [addBoat(scene, wide ? 9.52 : 5.02, -4.4, -0.78), addBoat(scene, wide ? -9.25 : -5.25, 0.63, 0.49)];
  const lit = new Color(0xffd692);
  const ember = new Color(0xd9915d);
  return (time) => {
    setSeaTime(time);
    materials.amber.color.copy(ember).lerp(lit, 0.7 + Math.sin(time * 1.4) * 0.25);
    boats.forEach((boat, index) => {
      boat.position.y = seaLevel + 0.08 + Math.sin(time * 1.45 + index) * 0.06;
      boat.rotation.z = Math.sin(time * 1.25 + index * 2.4) * 0.07;
    });
  };
}

export function addWinterSky(camera, random, { portraitAware = false } = {}) {
  const starGlow = new MeshBasicMaterial({ color: 0xffcf84, toneMapped: false, fog: false });
  const starLight = new MeshBasicMaterial({ color: 0xfff3d1, toneMapped: false, fog: false });
  const sky = new Group();
  sky.position.z = -36;
  const gradient = new ShaderMaterial({
    uniforms: {
      peach: { value: new Color(0xf9dac7) },
      dusk: { value: new Color(0xa5b8d7) },
      zenith: { value: new Color(0x829cce) },
      cloudLight: { value: new Color(0xffeadb) },
      cloudShade: { value: new Color(0xa1a9ca) },
      portrait: { value: 0 },
      drift: { value: 0 },
    },
    vertexShader: `
      varying vec2 field;
      void main() {
        field = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 dusk;
      uniform vec3 peach;
      uniform vec3 zenith;
      uniform vec3 cloudLight;
      uniform vec3 cloudShade;
      uniform float portrait;
      uniform float drift;
      varying vec2 field;

      float skyGrain(float cell) {
        return fract(sin(cell * 23.71 + 8.29) * 7193.78);
      }

      float skyNoise(float point) {
        float cell = floor(point);
        float k = fract(point);
        return mix(skyGrain(cell), skyGrain(cell + 1.0), k * k * (3.0 - 2.0 * k));
      }

      vec3 cloudShelf(vec3 color, vec2 point, float level, float span, float seed, float strength) {
        float x = point.x * span + seed;
        float belly = skyNoise(x * 0.83);
        float puffs = skyNoise(x * 2.29 + 3.7);
        float shape = belly * 0.67 + puffs * 0.33;
        float lower = level - 0.007 + skyNoise(x * 2.3 - 7.5) * 0.010;
        float upper = max(lower + 0.012, level + 0.027 * shape + 0.003);
        float coverage = smoothstep(0.31, 0.65, shape)
          * smoothstep(lower, lower + 0.009, point.y)
          * (1.0 - smoothstep(upper - 0.005, upper, point.y));
        vec3 tint = mix(cloudShade, cloudLight, smoothstep(lower, upper, point.y));
        return mix(color, tint, coverage * strength);
      }

      void main() {
        float band = floor(field.y * 27.0) / 27.0;
        float height = clamp((band - 0.49) * 2.08, 0.0, 1.0);
        vec3 color = mix(peach, dusk, height);
        if (portrait > 0.0) {
          float top = floor(field.y * 36.0) / 36.0;
          vec3 portraitSky = mix(peach, dusk, smoothstep(0.29, 0.75, top));
          portraitSky = mix(portraitSky, zenith, smoothstep(0.65, 1.0, top) * 0.78);
          vec2 pixels = floor(field * vec2(160.0, 250.0)) / vec2(160.0, 250.0);
          portraitSky = cloudShelf(portraitSky, pixels + vec2(drift * 0.006, 0.0), 0.58, 7.4, 9.0, 0.54);
          portraitSky = cloudShelf(portraitSky, pixels + vec2(drift * 0.003, 0.0), 0.675, 5.8, 3.0, 0.48);
          portraitSky = cloudShelf(portraitSky, pixels - vec2(drift * 0.003, 0.0), 0.821, 4.6, 4.6, 0.40);
          portraitSky = cloudShelf(portraitSky, pixels + vec2(drift * 0.004, 0.0), 0.925, 5.4, 8.0, 0.28);
          color = mix(color, portraitSky, portrait);
        }
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  sky.add(new Mesh(new PlaneGeometry(2, 2), gradient));
  const sun = new Group();
  sky.add(sun);
  blocks(sun, starGlow, [[0.67, 0.73, 0.02, 0.13, 0.046, 0.012], [0.67, 0.73, 0.02, 0.028, 0.19, 0.012]]);
  blocks(sun, starLight, [[0.67, 0.73, 0.04, 0.053, 0.094, 0.011]]);
  blocks(sky, starLight, [
    [-0.58, 0.78, 0.05, 0.017, 0.027, 0.01],
    [-0.23, 0.67, 0.04, 0.014, 0.02, 0.01], [0.13, 0.87, 0.05, 0.015, 0.023, 0.01],
    [0.87, 0.60, 0.04, 0.016, 0.023, 0.01], [0.4, 0.55, 0.04, 0.013, 0.017, 0.01],
  ]);
  camera.add(sky);

  const flakes = Array.from({ length: 35 }, () => [random() * 2, random() * 2, random() * 2.7]);
  const snowGeometry = new BufferGeometry();
  const position = new Float32BufferAttribute(new Float32Array(flakes.length * 3), 3);
  snowGeometry.setAttribute('position', position);
  const snowfall = new Points(snowGeometry, new PointsMaterial({
    color: 0xfffbf2, size: 1.25, sizeAttenuation: false, transparent: true,
    opacity: 0.70, depthWrite: false, toneMapped: false, fog: false,
  }));
  snowfall.frustumCulled = false;
  snowfall.position.z = -1.2;
  camera.add(snowfall);
  const setTime = (time) => {
    if (portraitAware) gradient.uniforms.drift.value = time;
    flakes.forEach(([x, y, phase], index) => {
      const drift = Math.sin(phase + time * 0.7) * 0.09;
      const height = (y - time * (0.12 + phase * 0.035) % 2 + 2) % 2;
      position.setXYZ(index, x - 1 + drift, height - 1, 0);
    });
    position.needsUpdate = true;
  };
  setTime(0);
  return {
    resize(width, height, portrait = 0, retreat = 0) {
      sky.scale.set(width, height, 1);
      snowfall.scale.set(width, height, 1);
      if (portraitAware) {
        gradient.uniforms.portrait.value = portrait;
        sky.position.z = -36 - retreat;
        const portraitAspect = Math.min(1, width / (height * 1.12));
        const sunHeight = 1 - (1 - portraitAspect) * portrait;
        sun.scale.y = sunHeight;
        sun.position.set(0.10 * portrait, 0.73 * (1 - sunHeight) - 0.275 * portrait, 0);
      }
    },
    setTime,
  };
}
