import {
  BoxGeometry, Color, DirectionalLight, Group, HemisphereLight, InstancedMesh, Mesh,
  MeshBasicMaterial, Object3D, OrthographicCamera, Scene, Vector3, WebGLRenderer,
} from 'three';
import { applyPixelShading } from './sentimentScene.js';
import { addObservatoryWing, facet } from './orbitalScenery.js';

const models = ['mlp', 'svm', 'nb'];
const rowCenters = [1.45, 0, -1.45];
const railColors = [0xd8ae69, 0x8bc8c4, 0xb7a9de];
const tickValues = [0, 25, 50, 75, 100];
const railLength = 10.2;
const origin = -railLength / 2;
const axisY = -2.14;
const frameRate = 12;
const depth = 0.33;

function flat(color) {
  return new MeshBasicMaterial({ color, toneMapped: false });
}

function slab(parent, material, [width, height, thickness], [x, y, z]) {
  const mesh = new Mesh(new BoxGeometry(width, height, thickness), material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

function pieces(parent, material, items) {
  const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), material, items.length);
  const instance = new Object3D();
  for (const [index, [x, y, z, w, h, d]] of items.entries()) {
    instance.position.set(x, y, z);
    instance.scale.set(w, h, d);
    instance.updateMatrix();
    mesh.setMatrixAt(index, instance.matrix);
  }
  parent.add(mesh);
}

function addConsole(scene, palette) {
  const consoleFrame = new Group();
  scene.add(consoleFrame);

  facet(consoleFrame, palette.hullShadow, [11.84, 5.60, 0.64, 0.40], [0, -0.11, -0.56]);
  facet(consoleFrame, palette.hull, [11.62, 5.40, 0.36, 0.34], [0, -0.04, -0.22]);
  facet(consoleFrame, palette.rim, [11.30, 5.21, 0.19, 0.27], [0, 0, -0.02]);
  facet(consoleFrame, palette.black, [11.05, 5.01, 0.14, 0.22], [0, 0.002, 0.025]);
  facet(consoleFrame, palette.display, [10.87, 4.83, 0.10, 0.16], [0, 0.026, 0.066]);

  const trim = [];
  const light = [];
  for (const y of [-2.65, 2.61]) {
    for (const x of [-4.55, -2.99, 2.92, 4.53]) {
      trim.push([x, y, -0.026, 1.11, 0.068, 0.069]);
    }
    for (const x of [-5.62, 5.62]) {
      trim.push([x, y * 0.919, -0.042, 0.142, 0.112, 0.126]);
      light.push([x * 0.955, y, -0.035, 0.042, 0.026, 0.043]);
    }
  }
  for (let i = 0; i < 6; i++) {
    const x = (i - 2.5) * 0.23;
    trim.push([x, 2.63, -0.015, 0.18, 0.096, 0.078]);
    light.push([x, 2.626, 0.03, 0.097, 0.035, 0.022]);
  }
  const seams = [];
  for (const side of [-1, 1]) {
    for (const y of [-1.38, -0.08, 1.19]) {
      seams.push([side * 5.61, y, 0.064, 0.063, 0.14, 0.064]);
      seams.push([side * 5.61, y - 0.18, 0.061, 0.063, 0.06, 0.064]);
    }
    for (let i = 0; i < 5; i++) {
      seams.push([side * (1.68 + i * 0.126), -2.727, -0.020, 0.062, 0.053, 0.053]);
    }
  }
  pieces(consoleFrame, palette.brassDim, seams);
  pieces(consoleFrame, palette.brass, trim);
  pieces(consoleFrame, palette.lamp, light);

  const rulers = [[0, axisY + 0.15, 0.17, railLength, 0.028, 0.061]];
  for (let i = 0; i <= 20; i++) {
    const major = i % 5 === 0;
    rulers.push([
      origin + railLength * i / 20, axisY + (major ? 0.084 : 0.11), 0.17,
      major ? 0.027 : 0.015, major ? 0.116 : 0.06, 0.044,
    ]);
  }
  pieces(consoleFrame, palette.brassDim, rulers);
  return consoleFrame;
}

function addRail(parent, y, palette, tint) {
  slab(parent, palette.trackEdge, [railLength + 0.11, 0.34, 0.144], [0, y, 0.12]);
  slab(parent, palette.track, [railLength, 0.25, 0.11], [0, y, 0.193]);

  const tickStrokes = [];
  for (let i = 1; i < 20; i++) {
    tickStrokes.push([origin + railLength * i / 20, y, 0.254, 0.018, i % 5 ? 0.095 : 0.17, 0.01]);
  }
  pieces(parent, palette.trackTick, tickStrokes);

  const beam = new Group();
  beam.position.set(origin, y, depth);
  const color = new Color(tint);
  const shade = color.clone().multiplyScalar(0.52);
  const bright = color.clone().lerp(new Color(0xeaf7fc), 0.48);
  slab(beam, flat(shade), [1, 0.255, 0.075], [0.5, 0, 0]);
  slab(beam, flat(color), [1, 0.183, 0.075], [0.5, 0.016, 0.011]);
  slab(beam, flat(bright), [1, 0.035, 0.077], [0.5, 0.087, 0.022]);
  parent.add(beam);

  return (value) => {
    beam.visible = value > 0;
    beam.scale.x = value * railLength;
  };
}

function disposeScene(scene) {
  const geometries = new Set();
  const materials = new Set();
  scene.traverse((object) => {
    if (object.geometry) geometries.add(object.geometry);
    if (object.material) materials.add(object.material);
    if (object.isInstancedMesh) object.dispose();
  });
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose());
}

export function createBenchmarkScene(canvas, { onContextLost, onProject } = {}) {
  const context = canvas.getContext('webgl2', { alpha: true, antialias: false, powerPreference: 'low-power' });
  if (!context) throw new Error('WebGL 2 is unavailable');

  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: false });
  renderer.setClearColor(0x000000, 0);
  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.05, 50);
  camera.position.set(0, 2.12, 18);
  camera.lookAt(0, 0, 0);
  scene.add(camera, new HemisphereLight(0xd2ecff, 0x404769, 1.26));
  const lamplight = new DirectionalLight(0xf5dbbb, 2.1);
  lamplight.position.set(-3.7, 6.6, 7.4);
  scene.add(lamplight);

  const palette = {
    hullShadow: flat(0x080e20), hull: flat(0x222e4a), rim: flat(0x52627e),
    black: flat(0x101a31), display: flat(0x182742),
    trackEdge: flat(0x3c5270), track: flat(0x111f38), trackTick: flat(0x486177),
    brassDim: flat(0x856b58), brass: flat(0xbb9272), lamp: flat(0x9ad4d5),
  };
  const chart = addConsole(scene, palette);
  const rails = rowCenters.map((y, index) => addRail(chart, y, palette, railColors[index]));
  const observatory = addObservatoryWing(scene);
  applyPixelShading(scene);

  const projected = new Vector3();
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let motion = true;
  let alive = true;
  let ready = false;
  let visible = false;
  let interval = 0;
  let time = 0;
  let displayed = [0, 0, 0];
  let target = null;
  let transition = null;

  function applyValues(values) {
    displayed = values;
    rails.forEach((update, index) => update(values[index]));
  }

  function draw() {
    if (ready && alive) renderer.render(scene, camera);
  }

  function canAnimate() {
    return alive && ready && motion && visible && !document.hidden && !reducedMotion.matches;
  }

  function stopMotion() {
    clearInterval(interval);
    interval = 0;
  }

  function tick() {
    time += 1 / frameRate;
    observatory.update(time);
    if (transition) {
      const progress = Math.min(1, (performance.now() - transition.started) / 420);
      const ease = 1 - (1 - progress) ** 3;
      applyValues(transition.from.map((value, index) => value + (target[index] - value) * ease));
      if (progress === 1) transition = null;
    }
    draw();
  }

  function syncMotion() {
    if (!canAnimate()) {
      stopMotion();
      if (transition) {
        transition = null;
        applyValues(target);
        draw();
      }
    } else if (!interval) {
      interval = window.setInterval(tick, 1000 / frameRate);
    }
  }

  function project(x, y, z) {
    projected.set(x, y, z).project(camera);
    return { x: 0.5 + projected.x / 2, y: 0.5 - projected.y / 2 };
  }

  function resize() {
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height || !alive) return;
    const aspect = width / height;
    const wide = width >= 900 && aspect >= 1.65;
    const halfWidth = wide ? Math.max(10.25, 3.10 * aspect) : Math.max(6.21, 3.05 * aspect);
    const halfHeight = halfWidth / aspect;
    const pixelsPerUnit = width / (2 * halfWidth);
    const labelLift = Math.min(0.83, 24 / pixelsPerUnit);
    Object.assign(camera, { left: -halfWidth, right: halfWidth, top: halfHeight, bottom: -halfHeight });
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    chart.position.x = wide ? -2.34 : 0;
    chart.scale.y = wide ? 1 : Math.min(1.44, halfHeight / 3.12);
    const labelY = (row) => row * chart.scale.y + labelLift;
    const instrumentFloor = labelY(rowCenters[0]) + 16 / pixelsPerUnit;
    const instrumentCeiling = halfHeight - 0.17;
    const compactScale = Math.min(0.37, Math.max(0, (instrumentCeiling - instrumentFloor) / 4));
    const compactY = (instrumentFloor + 1.77 * compactScale + instrumentCeiling - 1.89 * compactScale) / 2;
    observatory.wing.visible = wide || compactScale >= 0.18;
    observatory.wing.position.set(wide ? 6.55 : 3.35, wide ? -0.42 : compactY, -0.02);
    observatory.wing.scale.setScalar(wide ? 1 : compactScale);

    const pixelHeight = Math.max(1, Math.round(Math.min(height * 0.60, 300, 720 / aspect)));
    renderer.setSize(Math.max(1, Math.round(pixelHeight * aspect)), pixelHeight, false);
    ready = true;
    draw();

    const anchor = (model, index) => [model, project(chart.position.x + origin, labelY(rowCenters[index]), depth)];
    const score = (model, index) => [model, project(chart.position.x - origin, labelY(rowCenters[index]), depth)];
    onProject?.({
      ...Object.fromEntries(models.map(anchor)),
      scores: Object.fromEntries(models.map(score)),
      ticks: tickValues.map((value) => ({
        value, ...project(chart.position.x + origin + railLength * value / 100, axisY * chart.scale.y - 10 / pixelsPerUnit, 0.17),
      })),
    });
    syncMotion();
  }

  function onLost(event) {
    event.preventDefault();
    alive = false;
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
  canvas.addEventListener('webglcontextlost', onLost);
  document.addEventListener('visibilitychange', syncMotion);
  reducedMotion.addEventListener('change', syncMotion);
  applyValues(displayed);
  resize();

  return {
    setValues(values) {
      if (!alive) return;
      const next = models.map((model) => {
        const value = values?.[model];
        return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
      });
      if (target && target.every((value, index) => value === next[index])) return;
      const animate = target !== null && canAnimate();
      target = next;
      if (animate) {
        transition = { from: displayed, started: performance.now() };
      } else {
        transition = null;
        applyValues(target);
        draw();
      }
    },
    setMotion(enabled) {
      motion = enabled;
      syncMotion();
    },
    dispose() {
      alive = false;
      stopMotion();
      visibility.disconnect();
      size.disconnect();
      canvas.removeEventListener('webglcontextlost', onLost);
      document.removeEventListener('visibilitychange', syncMotion);
      reducedMotion.removeEventListener('change', syncMotion);
      disposeScene(scene);
      renderer.dispose();
    },
  };
}
