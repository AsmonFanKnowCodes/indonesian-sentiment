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

const fps = 12;
const snowColor = new Color('#fffef7');
const waterColor = new Color('#e0f2ea');
const lightColor = new Color('#ffe5a4');

function particleField() {
  const geometry = new BufferGeometry();
  const material = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  let pointPositions;
  let pointColors;
  let flakes = [];
  let glints = [];
  let lanterns = [];
  let width;
  let height;

  function resize(w, h, { horizon, lights }) {
    width = w;
    height = h;
    let seed = 71021;
    function sample() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    const snowCount = Math.min(135, Math.max(70, Math.round(width * height / 1250)));
    flakes = Array.from({ length: snowCount }, () => ({
      x: sample() * width,
      y: sample() * height,
      depth: sample(),
      phase: sample() * Math.PI * 2,
    }));
    glints = Array.from({ length: 27 }, () => {
      const t = sample();
      return {
        x: width * (0.025 + sample() * Math.max(0.35, 0.68 - t * 0.30)),
        y: horizon + 3 + t * (height - horizon - 6),
        span: Math.max(2, width * (0.005 + sample() * 0.020) * (0.45 + t * 0.65)),
        phase: sample() * Math.PI * 2,
      };
    });
    lanterns = lights.map(([x, y]) => ({ x, y, phase: sample() * Math.PI * 2 }));
    const count = flakes.length + glints.length + lanterns.length;
    if (pointPositions?.count === count * 6) return;
    const oldGeometry = mesh.geometry;
    mesh.geometry = new BufferGeometry();
    pointPositions = new Float32BufferAttribute(new Float32Array(count * 18), 3).setUsage(DynamicDrawUsage);
    pointColors = new Float32BufferAttribute(new Float32Array(count * 24), 4).setUsage(DynamicDrawUsage);
    mesh.geometry.setAttribute('position', pointPositions);
    mesh.geometry.setAttribute('color', pointColors);
    oldGeometry.dispose();
  }

  function drawQuad(index, px, py, w, h, color, opacity) {
    const x = Math.round(px);
    const y = -Math.round(py);
    const first = index * 6;
    pointPositions.setXYZ(first, x, y, 0);
    pointPositions.setXYZ(first + 1, x, y - h, 0);
    pointPositions.setXYZ(first + 2, x + w, y, 0);
    pointPositions.setXYZ(first + 3, x + w, y, 0);
    pointPositions.setXYZ(first + 4, x, y - h, 0);
    pointPositions.setXYZ(first + 5, x + w, y - h, 0);
    for (let i = 0; i < 6; i++) pointColors.setXYZW(first + i, color.r, color.g, color.b, opacity);
  }

  function advance(time) {
    let i = 0;
    for (const flake of flakes) {
      const { depth, phase } = flake;
      const size = depth > 0.84 ? 2 : 1;
      const drift = Math.sin(time * (0.23 + depth * 0.26) + phase) * (3 + depth * 8);
      const x = ((flake.x + drift + time * (1.2 + depth * 1.8)) % width + width) % width;
      const y = (flake.y + time * (7 + depth * 11)) % (height + 9) - 4;
      drawQuad(i++, x, y, size, size, snowColor, 0.34 + depth * 0.52);
    }
    for (const glint of glints) {
      const wave = (1 + Math.sin(time * 1.3 + glint.phase)) / 2;
      drawQuad(i++, glint.x + wave * 3, glint.y, Math.round(glint.span * (0.43 + wave * 0.57)), 1, waterColor, 0.12 + wave * 0.37);
    }
    for (const lantern of lanterns) {
      const pulse = (1 + Math.sin(time * 1.55 + lantern.phase)) / 2;
      const size = pulse > 0.8 ? 3 : 1;
      drawQuad(i++, lantern.x - Math.floor(size / 2), lantern.y - Math.floor(size / 2), size, size, lightColor, 0.15 + pulse * 0.65);
    }
    pointPositions.needsUpdate = true;
    pointColors.needsUpdate = true;
  }

  return { mesh, resize, advance };
}

export function createWinterCoastScene(canvas, artwork, onContextLost) {
  const context = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power' });
  if (!context) throw new Error('WebGL2 tidak tersedia.');
  const renderer = new WebGLRenderer({ canvas, context, alpha: false, antialias: false });
  const scene = new Scene();
  const camera = new OrthographicCamera(0, 1, 0, -1, 0.01, 10);
  camera.position.z = 1;

  const texture = new CanvasTexture(artwork);
  texture.colorSpace = SRGBColorSpace;
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestFilter;
  texture.generateMipmaps = false;
  const background = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: texture }));
  const weather = particleField();
  scene.add(background, weather.mesh);

  let elapsed = 0;
  let timer = 0;
  let enabled = false;
  let ready = false;
  let lost = false;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  function render() {
    if (!ready || lost) return;
    weather.advance(elapsed);
    renderer.render(scene, camera);
  }

  function stop() {
    window.clearInterval(timer);
    timer = 0;
  }

  function syncMotion() {
    if (!enabled || !ready || document.hidden || reducedMotion.matches || lost) {
      stop();
      return;
    }
    if (timer) return;
    timer = window.setInterval(() => {
      elapsed += 1 / fps;
      render();
    }, 1000 / fps);
  }

  function handleContextLoss(event) {
    event.preventDefault();
    lost = true;
    stop();
    onContextLost();
  }

  canvas.addEventListener('webglcontextlost', handleContextLoss);
  document.addEventListener('visibilitychange', syncMotion);
  reducedMotion.addEventListener('change', syncMotion);

  return {
    resize(coast) {
      if (lost) return;
      const { width, height } = artwork;
      camera.right = width;
      camera.bottom = -height;
      camera.updateProjectionMatrix();
      background.scale.set(width, height, 1);
      background.position.set(width / 2, -height / 2, 0);
      texture.needsUpdate = true;
      weather.resize(width, height, coast);
      renderer.setSize(width, height, false);
      ready = true;
      render();
      syncMotion();
    },
    setMotion(value) {
      enabled = value;
      syncMotion();
    },
    dispose() {
      stop();
      canvas.removeEventListener('webglcontextlost', handleContextLoss);
      document.removeEventListener('visibilitychange', syncMotion);
      reducedMotion.removeEventListener('change', syncMotion);
      for (const object of [weather.mesh, background]) {
        object.geometry.dispose();
        object.material.dispose();
      }
      texture.dispose();
      renderer.dispose();
    },
  };
}
