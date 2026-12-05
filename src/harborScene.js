import {
  ACESFilmicToneMapping, BoxGeometry, BufferGeometry, Color, DirectionalLight,
  Fog, HemisphereLight, InstancedMesh, LineBasicMaterial, LineLoop, MathUtils, Mesh,
  MeshBasicMaterial, Object3D, OrthographicCamera, PCFShadowMap, Raycaster, Scene,
  Vector2, Vector3, WebGLRenderer,
} from 'three';
import { addCoastalSanctuary, addForegroundSailboat, addWinterSky } from './coastalSanctuary.js';
import { createHarborDesk } from './harborDesk.js';
import { addScoreColumn, applyPixelShading, box, matte, seededRandom } from './sentimentScene.js';
import { addShrineVisitor } from './shrineVisitor.js';

const classIds = ['pos', 'neu', 'neg'];
const columnPositions = [-0.18, 2.57, 5.32];
const deck = 0.30;
const cameraOffset = new Vector3(-2.66, 6.73, 19.93);
const cameraBackward = cameraOffset.clone().normalize();
const verticalScreenAxis = Math.sqrt(1 - cameraBackward.y ** 2);
const frames = {
  overview: [0, 3.22, 1],
  desk: [-1.36, 2.81, 0.96],
  pillars: [1.28, 2.85, 0.94],
};

function addPromenade(scene, { stone, limestone, shadow, snow }, random) {
  box(scene, shadow, [16.68, 0.39, 6.38], [0, -0.48, -0.16]);
  box(scene, stone, [16.36, 0.27, 6.23], [0, -0.15, -0.10]);
  box(scene, limestone, [16.13, 0.16, 6.10], [0, 0.07, -0.07]);
  box(scene, snow, [15.93, 0.12, 5.91], [0, 0.20, -0.05]);

  // The desk, temple, and score bases stand on one continuous paving grid.
  const columns = 14;
  const rows = 5;
  const tiles = new InstancedMesh(new BoxGeometry(1.109, 0.045, 1.135), matte(0xffffff), columns * rows);
  const tile = new Object3D();
  const tones = [0xf2eadc, 0xfff8eb, 0xe7e9e9, 0xf6ede2, 0xdde5ec].map((color) => new Color(color));
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const index = row * columns + column;
      tile.position.set((column - 6.5) * 1.134, 0.274 + random() * 0.009, (row - 2) * 1.163 - 0.05);
      tile.rotation.y = (random() - 0.5) * 0.018;
      tile.updateMatrix();
      tiles.setMatrixAt(index, tile.matrix);
      tiles.setColorAt(index, tones[Math.floor(random() * tones.length)]);
    }
  }
  tiles.receiveShadow = true;
  scene.add(tiles);

  // Three shallow steps connect the snowy harbor landing to the plaza.
  box(scene, shadow, [4.14, 0.24, 2.98], [-4.59, -0.50, 3.40]);
  box(scene, stone, [4.01, 0.20, 2.28], [-4.59, -0.29, 3.09]);
  box(scene, limestone, [3.86, 0.18, 1.72], [-4.59, -0.10, 2.94]);
  box(scene, snow, [3.73, 0.13, 1.18], [-4.59, 0.055, 2.83]);

  const trim = [
    [-7.17, 0.27, 1.88, 1.22, 0.078, 0.34], [-6.53, 0.29, -2.19, 1.17, 0.076, 0.41],
    [7.34, 0.28, 0.73, 0.82, 0.086, 1.63], [5.35, 0.27, -1.07, 0.98, 0.088, 0.33],
    [-2.80, 0.28, -2.26, 1.83, 0.085, 0.55], [0.43, 0.28, -2.49, 1.18, 0.106, 0.26],
  ];
  for (const [x, y, z, w, h, d] of trim) box(scene, snow, [w, h, d], [x, y, z]);
}

function addMarkers(scene, deskPosition) {
  const volumes = [];
  const hitMaterial = new MeshBasicMaterial({ visible: false });
  const outlineMaterial = new LineBasicMaterial({ color: 0xffdd8f, toneMapped: false });
  const outlines = new Map();

  function hitVolume(id, size, position) {
    const mesh = new Mesh(new BoxGeometry(...size), hitMaterial);
    mesh.userData.station = id;
    mesh.position.set(...position);
    scene.add(mesh);
    volumes.push(mesh);
  }

  function outline(id, x, z, width, depth) {
    const outline = new LineLoop(new BufferGeometry().setFromPoints([
      [-width, -depth], [width, -depth], [width, depth], [-width, depth],
    ].map(([px, pz]) => new Vector3(x + px, deck + 0.027, z + pz))), outlineMaterial);
    outline.visible = false;
    scene.add(outline);
    outlines.set(id, outline);
  }

  hitVolume('desk', [3.98, 2.25, 2.65], [deskPosition.x, 1.43, deskPosition.z]);
  outline('desk', deskPosition.x, deskPosition.z, 1.93, 1.24);
  columnPositions.forEach((x, index) => {
    hitVolume(classIds[index], [1.98, 4.03, 1.93], [x, 2.18, 1.18]);
    outline(classIds[index], x, 1.08, 0.79, 0.77);
  });
  hitVolume('pillars', [8.2, 0.16, 2.52], [2.56, deck, 1.19]);
  return { volumes, outlines };
}

function releaseScene(scene) {
  const geometries = new Set();
  const materials = new Set();
  scene.traverse((object) => {
    if (object.geometry) geometries.add(object.geometry);
    if (object.material) materials.add(object.material);
    if (object.isInstancedMesh) object.dispose();
  });
  materials.forEach((material) => material.dispose());
  geometries.forEach((geometry) => geometry.dispose());
}

export function createHarborScene(canvas, { onReady, onContextLost, onSelect, onProject } = {}) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power' });
  if (!gl) throw new Error('WebGL 2 is unavailable');

  const renderer = new WebGLRenderer({ canvas, context: gl });
  renderer.setClearColor(0xa5b8d7);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  scene.fog = new Fog(0xaaaec6, 23, 48);
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.05, 58);
  scene.add(camera, new HemisphereLight(0xe7ecff, 0xb29d9f, 1.34));
  const key = new DirectionalLight(0xffdeb3, 2.16);
  key.position.set(-5, 9.3, 5.9);
  key.castShadow = true;
  key.shadow.mapSize.set(768, 768);
  Object.assign(key.shadow.camera, { left: -10.9, right: 10.9, top: 6.4, bottom: -6.4, far: 29 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias = 0.018;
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
  const inlay = [materials.fir, matte(0x557b9d), materials.clay];
  const bronze = matte(0xc2a26d);
  const random = seededRandom();

  addPromenade(scene, materials, random);
  const setHarborTime = addCoastalSanctuary(scene, random, materials, { wide: true, extendedWater: true });
  const foregroundSailboat = addForegroundSailboat(scene);
  const sky = addWinterSky(camera, random, { portraitAware: true });
  const columns = columnPositions.map((x, i) => addScoreColumn(scene, x, marble[i], materials.stone, bronze, inlay[i]));
  const desk = createHarborDesk();
  desk.mesh.position.set(-4.80, deck, 1.19);
  scene.add(desk.mesh);

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const projectPoint = new Vector3();
  const stationAnchors = {
    desk: desk.anchor.clone().add(desk.mesh.position),
    pillars: new Vector3(2.56, 1.33, 0.58),
    ...Object.fromEntries(classIds.map((id, i) => [id, new Vector3(columnPositions[i], 0.48, 1.92)])),
  };
  const { volumes, outlines } = addMarkers(scene, desk.mesh.position);
  const raycaster = new Raycaster();
  const cursor = new Vector2();
  let hovered = null;
  let selected = null;
  let motion = true;
  let visible = false;
  let lost = false;
  let ready = false;
  let hasDrawn = false;
  let timer = 0;
  let animation = 0;
  let time = 0;
  let ascent = 0;
  let aspect = 1.6;
  let frame = frames.overview;
  let frameTarget = frame;
  let values = [0, 0, 0];
  let valueTarget = values;
  let frameChange = null;
  let valueChange = null;
  let projected = null;
  const cameraTarget = new Vector3();

  function positionCamera() {
    const [x, y, zoom] = frame;
    const altitude = 24 * ascent * (0.25 + 0.75 * ascent);
    const halfWidth = Math.max(10.94, 5.65 * aspect) * zoom;
    const halfHeight = halfWidth / aspect;
    const portrait = 1 - MathUtils.smoothstep(aspect, 0.72, 1.22);
    const portraitLift = halfHeight * 0.255 * portrait;
    cameraTarget.set(x, y + altitude + portraitLift, -0.23);
    camera.position.copy(cameraTarget).add(cameraOffset);

    // Move along the same sightline so the lowest portrait rays start above the sea.
    const minCameraY = halfHeight * verticalScreenAxis + 0.4;
    const retreat = Math.max(0, (minCameraY - camera.position.y) / cameraBackward.y);
    camera.position.addScaledVector(cameraBackward, retreat);
    camera.far = 58 + retreat;
    scene.fog.near = 23 + retreat;
    scene.fog.far = 48 + retreat;
    Object.assign(camera, { left: -halfWidth, right: halfWidth, top: halfHeight, bottom: -halfHeight });
    camera.lookAt(cameraTarget);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    sky.resize(halfWidth, halfHeight, portrait, retreat);
    foregroundSailboat.resize(halfHeight / zoom, portrait);
  }

  positionCamera();
  const disposeVisitor = addShrineVisitor(scene, camera);
  applyPixelShading(scene);

  function publishAnchors() {
    if (!onProject || ascent > 0) return;
    const next = {};
    let changed = !projected;
    for (const [id, anchor] of Object.entries(stationAnchors)) {
      projectPoint.copy(anchor).project(camera);
      const x = Math.round((0.5 + projectPoint.x / 2) * 10000) / 10000;
      const y = Math.round((0.5 - projectPoint.y / 2) * 10000) / 10000;
      if (projected?.[id]?.x !== x || projected?.[id]?.y !== y) changed = true;
      next[id] = { x, y };
    }
    if (changed) {
      projected = next;
      onProject(next);
    }
  }

  function draw(shadows = false) {
    if (!ready || lost) return;
    if (shadows) renderer.shadowMap.needsUpdate = true;
    renderer.render(scene, camera);
    publishAnchors();
    if (!hasDrawn) {
      hasDrawn = true;
      onReady?.();
    }
  }

  function updateOutlines() {
    for (const [id, outline] of outlines) outline.visible = id === hovered || id === selected;
  }

  function stationAt(event) {
    if (!ready || lost) return null;
    const bounds = canvas.getBoundingClientRect();
    cursor.set((event.clientX - bounds.left) / bounds.width * 2 - 1, 1 - (event.clientY - bounds.top) / bounds.height * 2);
    raycaster.setFromCamera(cursor, camera);
    return raycaster.intersectObjects(volumes, false)[0]?.object.userData.station ?? null;
  }

  function onPointerMove(event) {
    if (event.pointerType === 'touch') return;
    const next = stationAt(event);
    if (next === hovered) return;
    hovered = next;
    canvas.style.cursor = next ? 'pointer' : '';
    updateOutlines();
    draw();
  }

  function onPointerLeave() {
    if (!hovered) return;
    hovered = null;
    canvas.style.cursor = '';
    updateOutlines();
    draw();
  }

  function onClick(event) {
    const station = stationAt(event);
    if (station) onSelect?.(station);
  }

  function updateValues(next) {
    values = next;
    columns.forEach((column, i) => column(next[i]));
  }

  function canAnimate() {
    return motion && visible && !document.hidden && !reducedMotion.matches && !lost;
  }

  function stopMotion() {
    clearInterval(timer);
    cancelAnimationFrame(animation);
    timer = 0;
    animation = 0;
  }

  function finishTransitions() {
    if (!frameChange && !valueChange) return;
    const shadows = Boolean(valueChange);
    frameChange = null;
    valueChange = null;
    frame = frameTarget;
    positionCamera();
    updateValues(valueTarget);
    draw(shadows);
  }

  function syncMotion() {
    if (!canAnimate()) {
      stopMotion();
      finishTransitions();
      return;
    }
    if (timer) return;
    timer = window.setInterval(() => {
      time += 1 / 12;
      setHarborTime(time);
      foregroundSailboat.setTime(time);
      sky.setTime(time);
      desk.setTime(time);
      if (!animation) draw();
    }, 1000 / 12);
  }

  let previousAnimation = 0;

  function animateStations(now) {
    animation = 0;
    if (!canAnimate()) {
      finishTransitions();
      return;
    }
    if (now - previousAnimation >= 1000 / 31) {
      previousAnimation = now;
      function positionAt(change, target, duration) {
        const progress = Math.max(0, Math.min(1, (now - change.started) / duration));
        const ease = 1 - (1 - progress) ** 3;
        return progress === 1 ? target : change.from.map((value, i) => value + (target[i] - value) * ease);
      }
      if (frameChange) {
        frame = positionAt(frameChange, frameTarget, 570);
        positionCamera();
        if (frame === frameTarget) frameChange = null;
      }
      const shadows = Boolean(valueChange);
      if (valueChange) {
        updateValues(positionAt(valueChange, valueTarget, 420));
        if (values === valueTarget) valueChange = null;
      }
      draw(shadows);
    }
    if (frameChange || valueChange) animation = requestAnimationFrame(animateStations);
  }

  function startTransition() {
    if (!canAnimate()) {
      finishTransitions();
    } else if (!animation) {
      animation = requestAnimationFrame(animateStations);
    }
  }

  function resize() {
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height || lost) return;
    aspect = width / height;
    positionCamera();
    const pixelHeight = Math.max(1, Math.round(Math.min(height * 0.53, 270, 640 / aspect)));
    renderer.setSize(Math.max(1, Math.round(pixelHeight * aspect)), pixelHeight, false);
    ready = true;
    draw(true);
  }

  function onLost(event) {
    event.preventDefault();
    lost = true;
    stopMotion();
    onContextLost?.();
  }

  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    syncMotion();
  });
  const size = new ResizeObserver(resize);
  visibility.observe(canvas);
  size.observe(canvas);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('click', onClick);
  canvas.addEventListener('webglcontextlost', onLost);
  document.addEventListener('visibilitychange', syncMotion);
  reducedMotion.addEventListener('change', syncMotion);
  updateValues(values);
  resize();

  return {
    setAscent(progress) {
      if (lost || ascent === progress) return;
      ascent = progress;
      positionCamera();
      draw();
    },
    setMotion(enabled) {
      motion = enabled;
      syncMotion();
    },
    setView(view) {
      const next = frames[view];
      if (lost || !next || frameTarget === next) return;
      frameTarget = next;
      frameChange = { from: frame, started: performance.now() };
      startTransition();
    },
    setScores(scores) {
      if (lost) return;
      const next = columns.map((_, i) => Math.max(0, Math.min(1, Number(scores?.[i]) || 0)));
      if (next.every((score, i) => score === valueTarget[i])) return;
      valueTarget = next;
      valueChange = { from: values, started: performance.now() };
      startTransition();
    },
    setSelectedClass(id) {
      if (lost || selected === id) return;
      selected = id;
      updateOutlines();
      draw();
    },
    dispose() {
      lost = true;
      stopMotion();
      size.disconnect();
      visibility.disconnect();
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('click', onClick);
      canvas.removeEventListener('webglcontextlost', onLost);
      document.removeEventListener('visibilitychange', syncMotion);
      reducedMotion.removeEventListener('change', syncMotion);
      canvas.style.cursor = '';
      releaseScene(scene);
      disposeVisitor();
      key.shadow.dispose();
      renderer.dispose();
    },
  };
}
