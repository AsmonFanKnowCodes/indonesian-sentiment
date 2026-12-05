import { Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, Vector2, WebGLRenderer } from 'three';

const vertexShader = `
  void main() {
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const fragmentShader = `
  uniform vec2 resolution;
  uniform float progress;

  float hash21(vec2 point) {
    point = fract(point * vec2(123.34, 456.21));
    point += dot(point, point + 45.32);
    return fract(point.x * point.y);
  }

  float noise2(vec2 point) {
    vec2 cell = floor(point);
    vec2 blend = fract(point);
    blend = blend * blend * (3.0 - 2.0 * blend);
    return mix(
      mix(hash21(cell), hash21(cell + vec2(1.0, 0.0)), blend.x),
      mix(hash21(cell + vec2(0.0, 1.0)), hash21(cell + vec2(1.0)), blend.x),
      blend.y
    );
  }

  vec4 layer(vec4 under, vec3 color, float coverage) {
    float remaining = under.a * (1.0 - coverage);
    float alpha = remaining + coverage;
    return vec4((under.rgb * remaining + color * coverage) / max(0.0001, alpha), alpha);
  }

  vec4 cloud(vec4 under, vec2 point, float altitude, float seed, float light, float visibility) {
    float x = point.x + seed;
    float billows = noise2(vec2(x * 2.45, seed)) * 0.24;
    billows += noise2(vec2(x * 5.7, seed + 8.0)) * 0.09;
    billows += noise2(vec2(x * 12.1, seed + 2.0)) * 0.045;
    float lowerEdge = altitude - 0.16 + noise2(vec2(x * 3.1, seed + 15.0)) * 0.135;
    float upperEdge = altitude + billows;
    float edge = min(point.y - lowerEdge, upperEdge - point.y);
    float grain = noise2(vec2(x, point.y) * 31.0) * 0.038;
    float softness = smoothstep(-0.035, 0.025, edge + grain - 0.014);
    float shape = smoothstep(lowerEdge, upperEdge, point.y);
    float bands = floor(clamp(shape + grain * 1.8, 0.0, 1.0) * 7.0) / 7.0;
    vec3 shade = mix(vec3(0.355, 0.384, 0.542), vec3(0.63, 0.584, 0.656), light);
    vec3 cream = mix(vec3(0.748, 0.786, 0.892), vec3(1.0, 0.918, 0.827), light);
    vec3 color = mix(shade, cream, bands);
    return layer(under, color, softness * visibility);
  }

  vec3 stars(vec2 uv, float cellSize, vec2 drift, float rarity) {
    vec2 pixel = uv * resolution + drift;
    vec2 cell = floor(pixel / cellSize);
    vec2 local = mod(pixel, cellSize);
    float family = hash21(cell);
    float tone = hash21(cell + vec2(8.9, 12.4));
    vec2 anchor = 3.0 + floor(vec2(tone, hash21(cell + 37.29)) * (cellSize - 6.0));
    vec2 dist = abs(local - anchor);
    float smallDot = step(dist.x, 0.65) * step(dist.y, 0.65);
    float sparkle = step(dist.x, 0.65) * step(dist.y, 2.35) + step(dist.x, 2.35) * step(dist.y, 0.65);
    float glow = min(1.0, smallDot + max(0.0, sparkle - smallDot) * step(0.95, tone) * 0.53);
    vec3 tint = mix(vec3(0.42, 0.61, 0.9), vec3(1.0, 0.91, 0.72), tone);
    return tint * step(rarity, family) * glow * (0.32 + family * 0.61);
  }

  vec3 orbit(vec3 space, vec2 point, float viewportAspect) {
    // The same low, off-centre horizon survives both landscape and portrait crops.
    vec2 center = vec2(-viewportAspect * 0.21, -1.51 + 0.21 * smoothstep(0.71, 1.0, progress));
    vec2 delta = point - center;
    float radius = 1.0;
    float edge = length(delta) - radius;
    float atmosphere = exp(-max(edge, 0.0) * 54.0);
    float horizon = 1.0 - smoothstep(0.0, 0.012, edge);
    float visibility = smoothstep(0.72, 0.91, progress);
    float seam = max(0.0, 1.0 - abs(edge + 0.003) * 130.0);
    vec3 blue = vec3(0.352, 0.655, 1.0);
    vec3 color = space + visibility * atmosphere * blue * 0.28;
    float terrain = noise2(delta * 12.4) * 0.6 + noise2(delta * 30.0) * 0.4;
    float facing = smoothstep(-0.72, 0.18, delta.x);
    float bands = floor(terrain * 6.0) / 6.0;
    vec3 surface = mix(vec3(0.036, 0.076, 0.162), vec3(0.121, 0.311, 0.426), bands * facing);
    surface += max(0.0, 1.0 + edge * 35.0) * blue * (0.08 + facing * 0.16);
    return mix(color, surface, horizon * visibility) + seam * blue * visibility * 0.47;
  }

  void main() {
    vec2 uv = gl_FragCoord.xy / resolution;
    float aspect = resolution.x / resolution.y;
    vec2 point = (uv - 0.5) * vec2(aspect, 1.0);
    float height = floor(uv.y * 48.0) / 48.0;
    float outerSky = smoothstep(0.36, 0.83, progress);
    vec3 warmSky = mix(vec3(0.928, 0.729, 0.699), vec3(0.562, 0.674, 0.832), height);
    vec3 deepSky = mix(vec3(0.062, 0.087, 0.177), vec3(0.021, 0.032, 0.073), height);
    vec3 gradient = mix(warmSky, deepSky, outerSky);
    float starVisibility = smoothstep(0.49, 0.86, progress);
    float travel = smoothstep(0.39, 1.0, progress);
    vec3 far = stars(uv, 13.0, floor(vec2(11.0, 29.0) * travel), 0.89);
    vec3 near = stars(uv, 23.0, floor(vec2(-9.0, 68.0) * travel), 0.74);
    gradient += (far * 0.68 + near * 0.88) * starVisibility;
    gradient = orbit(gradient, point, aspect);
    vec4 color = vec4(gradient, smoothstep(0.05, 0.43, progress));

    float light = 1.0 - smoothstep(0.28, 0.76, progress);
    float climb = pow(progress, 1.24);
    float clouds = smoothstep(0.045, 0.18, progress) * (1.0 - smoothstep(0.69, 0.90, progress));
    color = cloud(color, point, 0.65 - climb * 1.70, 13.4, light, clouds * 0.78);
    color = cloud(color, point + vec2(progress * 0.17, 0.0), 0.82 - climb * 2.10, 3.1, light, clouds);
    color = cloud(color, point + vec2(-progress * 0.19, 0.0), 1.01 - climb * 2.53, 28.2, light, clouds * 0.93);

    gl_FragColor = color;
  }
`;

export function createLaunchScene(canvas, { onContextLost } = {}) {
  const renderer = new WebGLRenderer({
    canvas, alpha: true, antialias: false, premultipliedAlpha: false, powerPreference: 'low-power',
  });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(1);

  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.01, 10);
  camera.position.z = 1;
  const resolution = { value: new Vector2() };
  const progress = { value: 0 };
  const geometry = new PlaneGeometry(2, 2);
  const material = new ShaderMaterial({
    uniforms: { resolution, progress }, vertexShader, fragmentShader,
    depthTest: false, depthWrite: false, toneMapped: false,
  });
  const screen = new Mesh(geometry, material);
  screen.frustumCulled = false;
  scene.add(screen);
  let alive = true;

  function draw() {
    if (alive && resolution.value.x) renderer.render(scene, camera);
  }

  function resize() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height || !alive) return;
    const scale = Math.min(1, 540 / width, 300 / height);
    const pixelsX = Math.max(1, Math.round(width * scale));
    const pixelsY = Math.max(1, Math.round(height * scale));
    if (resolution.value.x === pixelsX && resolution.value.y === pixelsY) return;
    resolution.value.set(pixelsX, pixelsY);
    renderer.setSize(pixelsX, pixelsY, false);
    draw();
  }

  function loseContext(event) {
    event.preventDefault();
    alive = false;
    onContextLost?.();
  }

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  canvas.addEventListener('webglcontextlost', loseContext);
  resize();

  return {
    setProgress(value) {
      if (!Number.isFinite(value) || !alive) return;
      progress.value = Math.max(0, Math.min(1, value));
      draw();
    },
    dispose() {
      alive = false;
      observer.disconnect();
      canvas.removeEventListener('webglcontextlost', loseContext);
      geometry.dispose();
      material.dispose();
      renderer.dispose();
    },
  };
}
