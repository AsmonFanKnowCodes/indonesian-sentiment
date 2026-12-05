import {
  ACESFilmicToneMapping, BoxGeometry, BufferGeometry, Color, CylinderGeometry, DirectionalLight,
  Float32BufferAttribute, Fog, Group, HemisphereLight, InstancedMesh, LineBasicMaterial, LineSegments,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, OrthographicCamera, PCFShadowMap, Scene, WebGLRenderer,
} from 'three';
import { addCoastalSanctuary, addWinterSky } from './coastalSanctuary.js';
import { addShrineVisitor } from './shrineVisitor.js';

const columnPositions = [-2.9, 0, 2.9];
const maxShaftHeight = 3.25;
const terraceTop = 0.30;
const pixelScale = 0.53;
const maxPixelHeight = 172;
const waveRate = 12;

const ditherFragment = `
  #include <dithering_fragment>
  vec2 cell = mod(gl_FragCoord.xy, 4.0);
  vec2 lowBit = mod(cell, 2.0);
  vec2 highBit = floor(cell * 0.5);
  float fine = 2.0 * lowBit.x + 3.0 * lowBit.y - 4.0 * lowBit.x * lowBit.y;
  float coarse = 2.0 * highBit.x + 3.0 * highBit.y - 4.0 * highBit.x * highBit.y;
  float threshold = (4.0 * fine + coarse + 0.5) / 16.0;
  vec3 stepped = floor(clamp(gl_FragColor.rgb, 0.0, 1.0) * 54.0 + threshold) / 54.0;
  gl_FragColor.rgb = mix(gl_FragColor.rgb, stepped, 0.63);
`;

export function applyPixelShading(scene) {
  const materials = new Set();
  scene.traverse(({ material }) => {
    if (material && !material.isShaderMaterial) materials.add(material);
  });
  for (const material of materials) {
    material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <dithering_fragment>', ditherFragment);
    };
    material.customProgramCacheKey = () => 'coast-pixel-shading';
  }
}

export function seededRandom() {
  let seed = 0x9f8c3d71;
  return () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  };
}

export function box(parent, material, size, position) {
  const mesh = new Mesh(new BoxGeometry(...size), material);
  mesh.position.set(...position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function cylinder(parent, material, top, bottom, height, y, segments = 24) {
  const mesh = new Mesh(new CylinderGeometry(top, bottom, height, segments), material);
  mesh.position.y = y;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

export function addScoreColumn(scene, x, marble, stone, bronze, inlay) {
  const pedestal = new Group();
  pedestal.position.set(x, terraceTop, 1.08);
  scene.add(pedestal);
  box(pedestal, stone, [1.28, 0.14, 1.25], [0, 0.07, 0]);
  box(pedestal, marble, [1.07, 0.09, 1.05], [0, 0.18, 0]);
  cylinder(pedestal, marble, 0.36, 0.49, 0.16, 0.3);
  box(pedestal, inlay, [0.70, 0.079, 0.041], [0, 0.10, 0.633]);

  const shaft = cylinder(pedestal, marble, 0.29, 0.36, 1, 0.38, 72);
  const position = shaft.geometry.attributes.position;
  for (let index = 0; index < position.count; index++) {
    const vx = position.getX(index);
    const vz = position.getZ(index);
    const radius = 0.90 + 0.10 * Math.cos(Math.atan2(vz, vx) * 12);
    position.setX(index, vx * radius);
    position.setZ(index, vz * radius);
  }
  shaft.geometry.computeVertexNormals();

  const capital = new Group();
  pedestal.add(capital);
  cylinder(capital, marble, 0.49, 0.3, 0.15, 0.05);
  box(capital, marble, [0.99, 0.13, 0.88], [0, 0.16, 0]);
  box(capital, inlay, [0.59, 0.05, 0.036], [0, 0.162, 0.449]);
  box(capital, bronze, [0.87, 0.037, 0.78], [0, 0.238, 0]);

  return (score) => {
    const height = score * maxShaftHeight;
    shaft.visible = height > 0.001;
    capital.visible = height > 0.001;
    shaft.scale.y = Math.max(0.001, height);
    shaft.position.y = 0.38 + height / 2;
    capital.position.y = 0.38 + height;
    capital.scale.y = Math.min(1, height / 0.42);
  };
}

function addTerrace(scene, { stone, limestone, shadow }, random) {
  box(scene, shadow, [10.22, 0.38, 5.56], [0, -0.47, 0]);
  box(scene, stone, [10.0, 0.26, 5.32], [0, -0.17, 0.015]);
  box(scene, limestone, [9.69, 0.19, 5.12], [0, 0.04, 0.04]);
  box(scene, stone, [9.30, 0.15, 4.81], [0, 0.19, 0.025]);

  const tiles = new InstancedMesh(
    new BoxGeometry(1.123, 0.045, 1.154),
    new MeshStandardMaterial({ roughness: 1 }),
    32,
  );
  const tile = new Object3D();
  const tones = [0xf2eadc, 0xfff8eb, 0xe7e9e9, 0xf6ede2, 0xdde5ec].map((color) => new Color(color));
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 8; col++) {
      const index = row * 8 + col;
      tile.position.set((col - 3.5) * 1.147, 0.274 + random() * 0.012, (row - 1.5) * 1.172 + 0.025);
      tile.rotation.y = (random() - 0.5) * 0.018;
      tile.updateMatrix();
      tiles.setMatrixAt(index, tile.matrix);
      tiles.setColorAt(index, tones[Math.floor(random() * tones.length)]);
    }
  }
  tiles.receiveShadow = true;
  scene.add(tiles);

  const key = [[0, 0], [0, 0.112], [0.17, 0.112], [0.17, 0.038], [0.055, 0.038], [0.055, 0.077]];
  const lines = [];
  for (let tileIndex = 0; tileIndex < 29; tileIndex++) {
    for (let pointIndex = 1; pointIndex < key.length; pointIndex++) {
      for (const [x, y] of [key[pointIndex - 1], key[pointIndex]]) {
        lines.push(-4.49 + tileIndex * 0.313 + x, -0.218 + y, 2.71);
      }
    }
  }
  const ornament = new BufferGeometry();
  ornament.setAttribute('position', new Float32BufferAttribute(lines, 3));
  scene.add(new LineSegments(ornament, new LineBasicMaterial({ color: 0x8d695c })));
}

export function matte(color) {
  return new MeshStandardMaterial({ color, roughness: 0.91, flatShading: true });
}

export function createSentimentScene(canvas, onContextLost) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power' });
  if (!gl) throw new Error('WebGL 2 is unavailable');
  const renderer = new WebGLRenderer({ canvas, context: gl });
  renderer.setClearColor(0xa5b8d7);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  scene.fog = new Fog(0xaaaec6, 20, 48);
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.05, 38);
  camera.position.set(-3.35, 4.58, 16.6);
  camera.lookAt(0.43, 1.93, -0.35);
  scene.add(camera, new HemisphereLight(0xe7ecff, 0xb29d9f, 1.30));

  const key = new DirectionalLight(0xffdeb3, 2.16);
  key.position.set(-5.0, 9.3, 5.9);
  key.castShadow = true;
  key.shadow.mapSize.set(512, 512);
  Object.assign(key.shadow.camera, { left: -7.0, right: 7.0, top: 5, bottom: -5, far: 20 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias = 0.017;
  key.shadow.bias = -0.00075;
  scene.add(key);

  const materials = {
    limestone: matte(0xffefda),
    stone: matte(0xd4b38c),
    shadow: matte(0xa48776),
    blue: matte(0x53708b),
    clay: matte(0xa84a52),
    snow: matte(0xfff8eb),
    fir: matte(0x356758),
    firShade: matte(0x315a53),
    amber: new MeshBasicMaterial({ color: 0xffcf84, toneMapped: false, fog: false }),
  };
  const marble = [matte(0xe8efdd), matte(0xe9eff8), matte(0xf9e3de)];
  const inlay = [matte(0x356758), matte(0x557b9d), matte(0xa84a52)];
  const bronze = matte(0xc2a26d);
  const random = seededRandom();
  addTerrace(scene, materials, random);
  const setHarborTime = addCoastalSanctuary(scene, random, materials);
  const sky = addWinterSky(camera, random);
  const columns = columnPositions.map((x, i) => addScoreColumn(scene, x, marble[i], materials.stone, bronze, inlay[i]));
  const disposeVisitor = addShrineVisitor(scene, camera);
  applyPixelShading(scene);

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let motion = true;
  let visible = false;
  let lost = false;
  let scoreFrame = 0;
  let waveTimer = 0;
  let tideTime = 0;
  let scores = [0, 0, 0];
  let target = scores;

  function draw(shadows = false) {
    if (lost) return;
    if (shadows) renderer.shadowMap.needsUpdate = true;
    renderer.render(scene, camera);
  }

  function setHeights(next) {
    scores = next;
    columns.forEach((setHeight, index) => setHeight(next[index]));
    draw(true);
  }

  function stopWaves() {
    window.clearInterval(waveTimer);
    waveTimer = 0;
  }

  function syncMotion() {
    const enabled = motion && visible && !reducedMotion.matches && !document.hidden && !lost;
    if (!enabled) {
      stopWaves();
      return;
    }
    if (waveTimer) return;
    waveTimer = window.setInterval(() => {
      tideTime += 1 / waveRate;
      setHarborTime(tideTime);
      sky.setTime(tideTime);
      draw();
    }, 1000 / waveRate);
  }

  function resize() {
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    const aspect = width / height;
    const halfHeight = Math.max(3.70, 5.96 / aspect);
    const halfWidth = halfHeight * aspect;
    camera.left = -halfWidth;
    camera.right = halfWidth;
    camera.top = halfHeight;
    camera.bottom = -halfHeight;
    camera.updateProjectionMatrix();
    sky.resize(halfWidth, halfHeight);

    const pixelHeight = Math.max(1, Math.round(Math.min(height * pixelScale, maxPixelHeight)));
    renderer.setSize(Math.max(1, Math.round(pixelHeight * aspect)), pixelHeight, false);
    draw(true);
  }

  function onLost(event) {
    event.preventDefault();
    lost = true;
    stopWaves();
    cancelAnimationFrame(scoreFrame);
    onContextLost?.();
  }

  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    syncMotion();
  });
  const size = new ResizeObserver(resize);
  size.observe(canvas);
  visibility.observe(canvas);
  canvas.addEventListener('webglcontextlost', onLost);
  document.addEventListener('visibilitychange', syncMotion);
  reducedMotion.addEventListener('change', syncMotion);
  columns.forEach((setHeight) => setHeight(0));
  resize();

  return {
    setMotion(enabled) {
      motion = enabled;
      syncMotion();
      if (!motion && scores !== target && !lost) {
        cancelAnimationFrame(scoreFrame);
        setHeights(target);
      }
    },
    setScores(next) {
      cancelAnimationFrame(scoreFrame);
      if (lost) return;
      target = columns.map((_, index) => Math.max(0, Math.min(1, Number(next?.[index]) || 0)));
      if (!motion || reducedMotion.matches || !visible || !next || scores.every((score, index) => score === target[index])) {
        setHeights(target);
        return;
      }

      const start = performance.now();
      const current = scores;
      const update = (now) => {
        const progress = Math.max(0, Math.min(1, (now - start) / 400));
        const ease = 1 - (1 - progress) ** 3;
        setHeights(progress === 1 ? target : current.map((score, index) => score + (target[index] - score) * ease));
        if (progress < 1) scoreFrame = requestAnimationFrame(update);
      };
      scoreFrame = requestAnimationFrame(update);
    },
    dispose() {
      stopWaves();
      cancelAnimationFrame(scoreFrame);
      size.disconnect();
      visibility.disconnect();
      canvas.removeEventListener('webglcontextlost', onLost);
      document.removeEventListener('visibilitychange', syncMotion);
      reducedMotion.removeEventListener('change', syncMotion);
      const geometries = new Set();
      const sceneMaterials = new Set();
      scene.traverse((object) => {
        if (object.geometry) geometries.add(object.geometry);
        if (object.material) sceneMaterials.add(object.material);
        if (object.isInstancedMesh) object.dispose();
      });
      geometries.forEach((geometry) => geometry.dispose());
      sceneMaterials.forEach((material) => material.dispose());
      disposeVisitor();
      key.shadow.dispose();
      renderer.dispose();
    },
  };
}
