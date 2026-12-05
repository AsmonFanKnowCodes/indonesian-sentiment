import {
  BufferGeometry,
  CanvasTexture,
  Color,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial,
  NearestFilter,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  SRGBColorSpace,
  WebGLRenderer,
} from 'three';

const frameRate = 12;
const glintRows = [
  [18, 93, 17, 0.1], [58, 106, 13, 0.3], [94, 116, 22, 0.5],
  [172, 94, 15, 0.6], [200, 108, 23, 0.4], [238, 93, 13, 0.9],
  [35, 122, 16, 0.7], [71, 131, 22, 0.15], [163, 137, 23, 0.22],
  [194, 123, 17, 0.8], [217, 114, 11, 0.45], [113, 137, 12, 0.65],
];

function setRectangle(array, i, x, y, w, h) {
  array.set([
    x, -y, 0, x, -y - h, 0, x + w, -y, 0,
    x + w, -y, 0, x, -y - h, 0, x + w, -y - h, 0,
  ], i * 18);
}

function makeCloud(scene, bounds, position, highlight, shade, opacity) {
  const [width, height] = bounds;
  const rows = [
    [0.40, 0, 0.34, 0.20, highlight],
    [0.27, 0.20, 0.57, 0.24, highlight],
    [0.12, 0.44, 0.82, 0.27, highlight],
    [0, 0.71, 1, 0.16, highlight],
    [0.05, 0.87, 0.90, 0.13, shade],
  ];
  const geometry = new BufferGeometry();
  const vertices = new Float32Array(rows.length * 18);
  const colors = [];
  rows.forEach(([x, y, w, h, fill], i) => {
    const left = Math.round(x * width);
    const top = Math.round(y * height);
    setRectangle(vertices, i, left, top, Math.round((x + w) * width) - left, Math.round((y + h) * height) - top);
    const { r, g, b } = new Color(fill);
    for (let vertex = 0; vertex < 6; vertex++) colors.push(r, g, b);
  });
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  const material = new MeshBasicMaterial({ vertexColors: true, opacity, transparent: true, depthTest: false });
  const cloud = new Mesh(geometry, material);
  cloud.renderOrder = 1;
  cloud.position.set(...position, 0.1);
  scene.add(cloud);
  return cloud;
}

function makeGlints(scene) {
  const geometry = new BufferGeometry();
  const positions = new Float32BufferAttribute(new Float32Array(glintRows.length * 18), 3).setUsage(DynamicDrawUsage);
  const colors = new Float32BufferAttribute(new Float32Array(glintRows.length * 24), 4).setUsage(DynamicDrawUsage);
  geometry.setAttribute('position', positions);
  geometry.setAttribute('color', colors);
  const material = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false });
  const glints = new Mesh(geometry, material);
  glints.renderOrder = 2;
  glints.frustumCulled = false;
  scene.add(glints);
  const color = new Color('#e0f5dd');

  return (time) => {
    glintRows.forEach(([x, y, width, offset], i) => {
      const phase = Math.floor((time / (3.8 + i % 4 * 0.65) + offset) * 16) / 16;
      const crest = (1 - Math.cos(phase * Math.PI * 2)) / 2;
      setRectangle(positions.array, i, x + Math.round((phase % 1) * 6), y, Math.round(width * (0.45 + crest * 0.55)), 1);
      for (let vertex = 0; vertex < 6; vertex++) {
        colors.setXYZW(i * 6 + vertex, color.r, color.g, color.b, 0.13 + crest * 0.62);
      }
    });
    positions.needsUpdate = true;
    colors.needsUpdate = true;
  };
}

export function createPanoramaScene(canvas, artwork, onContextLost) {
  const context = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power' });
  if (!context) throw new Error('WebGL2 tidak tersedia.');

  const { width, height } = artwork;
  const renderer = new WebGLRenderer({ canvas, context, alpha: false, antialias: false });
  renderer.setSize(width, height, false);
  const scene = new Scene();
  const camera = new OrthographicCamera(0, width, 0, -height, 0.01, 10);
  camera.position.z = 1;

  const texture = new CanvasTexture(artwork);
  texture.colorSpace = SRGBColorSpace;
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestFilter;
  texture.generateMipmaps = false;
  const ground = new Mesh(new PlaneGeometry(width, height), new MeshBasicMaterial({ map: texture }));
  ground.position.set(width / 2, -height / 2, 0);
  scene.add(ground);

  const cloudNear = makeCloud(scene, [80, 10], [154, -17], '#fff8df', '#e3ebe0', 0.97);
  const cloudFar = makeCloud(scene, [44, 6], [348, -23], '#f3f7df', '#d5f0ed', 0.64);
  const setGlints = makeGlints(scene);
  let elapsed = 0;
  let timer = 0;
  let enabled = false;
  let intersects = false;
  let contextLost = false;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  function draw() {
    cloudNear.position.x = Math.round((234 + elapsed * 6.7) % (width + 80)) - 80;
    cloudFar.position.x = Math.round((392 + elapsed * 3.8) % (width + 44)) - 44;
    setGlints(elapsed);
    renderer.render(scene, camera);
  }

  function stop() {
    window.clearInterval(timer);
    timer = 0;
  }

  function syncMotion() {
    if (!enabled || !intersects || document.hidden || reducedMotion.matches || contextLost) {
      stop();
      return;
    }
    if (!timer) {
      timer = window.setInterval(() => {
        elapsed += 1 / frameRate;
        draw();
      }, 1000 / frameRate);
    }
  }

  function handleContextLoss(event) {
    event.preventDefault();
    contextLost = true;
    stop();
    onContextLost();
  }

  const visibility = new IntersectionObserver(([entry]) => {
    intersects = entry.isIntersecting;
    syncMotion();
  });
  draw();
  visibility.observe(canvas);
  canvas.addEventListener('webglcontextlost', handleContextLoss);
  document.addEventListener('visibilitychange', syncMotion);
  reducedMotion.addEventListener('change', syncMotion);

  return {
    setMotion(value) {
      enabled = value;
      syncMotion();
    },
    dispose() {
      stop();
      visibility.disconnect();
      canvas.removeEventListener('webglcontextlost', handleContextLoss);
      document.removeEventListener('visibilitychange', syncMotion);
      reducedMotion.removeEventListener('change', syncMotion);
      scene.traverse((object) => {
        object.geometry?.dispose();
        object.material?.dispose();
      });
      texture.dispose();
      renderer.dispose();
    },
  };
}
