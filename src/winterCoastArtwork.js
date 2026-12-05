const snow = '#fff8eb';
const snowShadow = '#c9d7e0';
const limestone = '#f3e2cb';
const stoneShade = '#b5a89d';
const gold = '#ffcf84';
const fire = '#fff4bf';
const fir = '#356758';
const cranberry = '#a84a52';

function randomSource(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function painter(ctx) {
  function rect(x, y, w, h, color) {
    const left = Math.round(x);
    const top = Math.round(y);
    ctx.fillStyle = color;
    ctx.fillRect(left, top, Math.round(x + w) - left, Math.round(y + h) - top);
  }

  function polygon(points, color) {
    const ys = points.map((point) => point[1]);
    const first = Math.max(0, Math.floor(Math.min(...ys)));
    const last = Math.min(ctx.canvas.height, Math.ceil(Math.max(...ys)));
    for (let y = first; y < last; y++) {
      const scan = y + 0.5;
      const edges = [];
      for (let i = 0; i < points.length; i++) {
        const [x1, y1] = points[i];
        const [x2, y2] = points[(i + 1) % points.length];
        if ((y1 > scan) === (y2 > scan)) continue;
        edges.push(x1 + (x2 - x1) * (scan - y1) / (y2 - y1));
      }
      edges.sort((a, b) => a - b);
      for (let i = 0; i < edges.length; i += 2) rect(edges[i], y, edges[i + 1] - edges[i], 1, color);
    }
  }

  return { rect, polygon };
}

function paintDusk({ rect, polygon }, width, height, horizon, random) {
  const relative = (points) => points.map(([x, y]) => [x * width, y * height]);
  const bands = [
    [0, '#bacfe9'], [0.13, '#c3d7ec'], [0.22, '#cddded'], [0.30, '#dae3ec'],
    [0.35, '#e9e6e8'], [0.40, '#f7e3da'], [0.45, '#f9dac7'],
  ];
  bands.forEach(([start, color], i) => rect(0, height * start, width, (bands[i + 1]?.[0] ?? 0.50) * height - height * start + 1, color));

  const starX = width * 0.88;
  const starY = height * 0.098;
  const radius = Math.max(5, Math.round(height * 0.017));
  rect(starX - radius, starY, radius * 2 + 1, 1, '#fae5b7');
  rect(starX, starY - radius - 2, 1, radius * 2 + 5, '#fff2cb');
  rect(starX - 2, starY - 2, 5, 5, '#fff6d7');
  rect(starX - 1, starY - 1, 3, 3, '#fffdf0');

  for (let i = 0; i < 23; i++) {
    const x = width * (0.53 + random() * 0.46);
    const y = height * (0.02 + random() * 0.14);
    rect(x, y, 1, 1, i % 3 === 0 ? '#fff9e5' : '#e9edf1');
  }

  for (const [x, y, span] of [[0.04, 0.27, 0.29], [0.32, 0.14, 0.22], [0.54, 0.285, 0.27], [0.01, 0.37, 0.34]]) {
    rect(width * x, height * y, width * span, 1, '#eef1f0');
    rect(width * (x + 0.035), height * y - 2, width * (span - 0.06), 2, '#e7edf1');
    rect(width * (x + 0.095), height * y - 3, width * (span - 0.14), 1, '#f3f2ec');
  }

  polygon(relative([[0, 0.47], [0.028, 0.421], [0.086, 0.393], [0.120, 0.368], [0.187, 0.393], [0.23, 0.419],
    [0.29, 0.412], [0.33, 0.390], [0.38, 0.395], [0.44, 0.428], [0.50, 0.437], [0.565, 0.402], [0.63, 0.429],
    [0.676, 0.383], [0.733, 0.391], [0.793, 0.417], [0.86, 0.403], [1, 0.439], [1, 0.50], [0, 0.50]]), '#a5b8cc');
  polygon(relative([[0.048, 0.413], [0.12, 0.368], [0.167, 0.386], [0.196, 0.41], [0.165, 0.402],
    [0.138, 0.400], [0.121, 0.388], [0.092, 0.410]]), '#dce5e8');
  polygon(relative([[0.622, 0.439], [0.676, 0.383], [0.733, 0.391], [0.766, 0.411], [0.711, 0.4], [0.685, 0.413], [0.671, 0.4]]), '#cfdde4');
  polygon(relative([[0, 0.471], [0.077, 0.432], [0.144, 0.433], [0.189, 0.459], [0.244, 0.468], [0.298, 0.446],
    [0.354, 0.454], [0.392, 0.469], [0.464, 0.472], [0.511, 0.451], [0.559, 0.446], [0.63, 0.474], [0.7, 0.46],
    [0.742, 0.43], [0.812, 0.433], [0.887, 0.458], [0.93, 0.441], [1, 0.437], [1, 0.505], [0, 0.505]]), '#8faabd');
  rect(0, horizon - 1, width, 2, '#c6dfe0');
}

function paintWater({ rect, polygon }, width, height, horizon, random) {
  const depth = height - horizon;
  rect(0, horizon, width, depth, '#70acc2');
  rect(0, horizon, width, depth * 0.26, '#9bc4d1');
  rect(0, horizon + depth * 0.15, width, depth * 0.21, '#93bed0');
  polygon([[0, horizon + depth * 0.32], [width * 0.26, horizon + depth * 0.26], [width * 0.50, horizon + depth * 0.34],
    [width * 0.78, horizon + depth * 0.28], [width, horizon + depth * 0.36], [width, horizon + depth * 0.55],
    [width * 0.39, horizon + depth * 0.56], [0, horizon + depth * 0.53]], '#85b7c9');
  polygon([[0, horizon + depth * 0.77], [width * 0.24, horizon + depth * 0.70], [width * 0.53, horizon + depth * 0.81],
    [width, horizon + depth * 0.69], [width, height], [0, height]], '#639fb9');

  const colors = ['#b5d8da', '#9bc9d2', '#a9d3d8', '#72afc4', '#82b8c8'];
  for (let i = 0; i < 305; i++) {
    const x = random() * width;
    const t = random();
    const y = horizon + 2 + t * depth;
    const span = 2 + Math.floor(random() * (4 + 17 * t));
    rect(x, y, span, i % 19 === 0 && t > 0.3 ? 2 : 1, colors[i % colors.length]);
  }

  const x = width * 0.27;
  const y = horizon + depth * 0.42;
  const s = Math.max(8, height * 0.037);
  polygon([[x - s, y], [x + s * 1.10, y], [x + s * 0.82, y + 4], [x - s * 0.58, y + 4]], '#416679');
  rect(x - s + 2, y + 1, s * 1.72, 1, '#f2d3a6');
  rect(x, y - s * 1.65, 1, s * 1.65, '#596c80');
  polygon([[x - 1, y - s * 1.58], [x - 1, y - 2], [x - s * 0.86, y - 2]], '#fff2db');
  polygon([[x + 2, y - s * 1.27], [x + s * 0.67, y - 2], [x + 2, y - 2]], '#e4e9e4');
  rect(x + 1, y - s * 1.65, s * 0.44, 2, cranberry);
  rect(x - s * 1.22, y + 6, s * 2.56, 1, '#b4d9d9');
}

function paintTemple({ rect, polygon }, x, y, size, lights) {
  const at = (points) => points.map(([px, py]) => [x + px * size, y + py * size]);
  const shape = (points, color) => polygon(at(points), color);
  const piece = (px, py, w, h, color) => rect(x + px * size, y + py * size, w * size, h * size, color);
  const light = (px, py) => lights.push([x + px * size, y + py * size]);

  shape([[0.02, 0.63], [0.83, 0.63], [1.03, 0.52], [0.19, 0.52]], '#ebeee7');
  piece(0.02, 0.63, 0.81, 0.045, '#d4beac');
  shape([[0.83, 0.63], [1.03, 0.52], [1.03, 0.56], [0.83, 0.674]], '#a9a59e');
  piece(0.06, 0.595, 0.77, 0.038, snow);
  piece(0.09, 0.565, 0.72, 0.027, '#e8d1b8');
  shape([[0.77, 0.28], [0.95, 0.185], [0.95, 0.50], [0.77, 0.595]], '#c9bbad');
  shape([[0.79, 0.31], [0.92, 0.24], [0.92, 0.47], [0.79, 0.54]], '#a5a3a2');
  piece(0.105, 0.28, 0.675, 0.287, '#9f968d');
  piece(0.337, 0.36, 0.17, 0.206, '#796e70');
  piece(0.393, 0.405, 0.074, 0.157, '#dca576');
  piece(0.405, 0.417, 0.024, 0.13, '#f4c88f');

  for (const col of [0.118, 0.226, 0.334, 0.442, 0.55, 0.658, 0.766]) {
    piece(col - 0.019, 0.295, 0.079, 0.028, '#fff3d8');
    piece(col, 0.319, 0.049, 0.218, limestone);
    piece(col + 0.006, 0.321, 0.012, 0.21, '#fff4db');
    piece(col + 0.039, 0.321, 0.010, 0.21, '#d4b38c');
    piece(col - 0.01, 0.535, 0.068, 0.022, '#fff1d9');
    piece(col - 0.017, 0.555, 0.083, 0.012, '#d4bca1');
  }

  for (const side of [0, 1, 2]) {
    const px = 0.828 + side * 0.055;
    const py = 0.314 - side * 0.03;
    piece(px, py, 0.019, 0.196, '#ded2c3');
    piece(px + 0.017, py, 0.009, 0.196, '#ab9d97');
  }

  shape([[0.053, 0.258], [0.433, 0.037], [0.819, 0.258]], '#ce9e89');
  shape([[0.433, 0.037], [0.611, -0.065], [1.001, 0.151], [0.819, 0.258]], '#8b7485');
  shape([[0.434, 0.018], [0.615, -0.077], [1.007, 0.140], [0.959, 0.153], [0.743, 0.066],
    [0.640, 0.013], [0.584, -0.019], [0.509, 0.03]], snow);
  shape([[0.046, 0.251], [0.43, 0.024], [0.814, 0.247], [0.782, 0.269], [0.43, 0.070], [0.085, 0.273]], '#fff6e6');
  shape([[0.136, 0.242], [0.432, 0.079], [0.735, 0.242]], '#e7c3a1');
  shape([[0.401, 0.154], [0.455, 0.121], [0.445, 0.167], [0.476, 0.168], [0.423, 0.23], [0.430, 0.182], [0.398, 0.182]], '#997290');
  piece(0.074, 0.26, 0.729, 0.043, '#f7e0bf');
  piece(0.088, 0.295, 0.704, 0.012, '#d4b38c');

  for (let i = 0; i < 7; i++) {
    const center = 0.14 + i * 0.100;
    shape([[center - 0.04, 0.305], [center - 0.02, 0.323], [center + 0.019, 0.323], [center + 0.04, 0.305],
      [center + 0.04, 0.325], [center + 0.020, 0.342], [center - 0.022, 0.341], [center - 0.04, 0.326]], fir);
    piece(center - 0.008, 0.323, 0.014, 0.012, gold);
    light(center, 0.330);
  }

  // A gold bow and evergreen wreath mark the doorway.
  shape([[0.387, 0.379], [0.403, 0.357], [0.444, 0.355], [0.459, 0.377], [0.455, 0.405], [0.417, 0.416], [0.389, 0.398]], fir);
  piece(0.405, 0.373, 0.034, 0.025, '#8d7770');
  piece(0.404, 0.360, 0.040, 0.011, cranberry);
  piece(0.420, 0.365, 0.013, 0.016, gold);
  light(0.424, 0.370);
  light(0.442, 0.48);
}

function paintFir({ rect, polygon }, x, y, size, lights, decorated = false) {
  rect(x - size * 0.04, y - size * 0.16, size * 0.08, size * 0.17, '#836d62');
  for (let i = 0; i < 4; i++) {
    const base = y - size * (0.05 + i * 0.177);
    const half = size * (0.36 - i * 0.059);
    const top = base - size * (0.48 - i * 0.024);
    polygon([[x, top], [x + half, base - 3], [x + half * 0.85, base], [x - half, base]], i % 2 ? '#427767' : '#356758');
    polygon([[x, top], [x + half, base - 3], [x + half * 0.45, base - 5], [x + half * 0.24, base - 8]], '#668f7e');
    polygon([[x, top + 2], [x - half * 0.83, base - 5], [x - half * 0.20, base - 6], [x + half * 0.03, base - 9]], snowShadow);
    if (decorated) {
      for (const j of [-1, 1]) {
        const lightX = x + j * half * (0.55 - i * 0.045);
        const lightY = base - (j === 1 ? size * 0.10 : size * 0.16);
        rect(lightX - 1, lightY - 1, 3, 3, i % 2 ? cranberry : gold);
        rect(lightX, lightY - 1, 1, 1, fire);
        lights.push([lightX, lightY]);
      }
    }
  }
  if (decorated) {
    const starY = y - size * 1.03;
    rect(x - 2, starY, 5, 1, gold);
    rect(x, starY - 2, 1, 5, fire);
    lights.push([x, starY]);
  }
}

function paintVillageHouse({ rect, polygon }, x, y, width, height, lights, blueRoof) {
  const top = y - height;
  const depth = width * 0.31;
  rect(x, top, width, height, limestone);
  polygon([[x + width, top], [x + width + depth, top - depth * 0.54],
    [x + width + depth, y - depth * 0.54], [x + width, y]], stoneShade);
  polygon([[x - 1, top], [x + width * 0.45, top - height * 0.43], [x + width + 1, top],
    [x + width + depth, top - depth * 0.54], [x + width * 0.45 + depth, top - height * 0.43 - depth * 0.54]], blueRoof ? '#748ba2' : '#ab7772');
  polygon([[x - 1, top - 1], [x + width * 0.451, top - height * 0.48], [x + width + 1, top - 1],
    [x + width * 0.83, top - 1], [x + width * 0.45, top - height * 0.33], [x + width * 0.14, top - 1]], snow);
  rect(x + width * 0.16, top + height * 0.28, width * 0.17, height * 0.25, '#857481');
  rect(x + width * 0.19, top + height * 0.32, width * 0.10, height * 0.16, gold);
  rect(x + width * 0.64, top + height * 0.57, width * 0.16, height * 0.43, '#87959f');
  rect(x, y - 1, width, 2, snow);
  lights.push([x + width * 0.23, top + height * 0.40]);
}

function paintCoast(draw, width, height, horizon, random, lights) {
  const { rect, polygon } = draw;
  const p = (points) => points.map(([x, y]) => [x * width, y * height]);

  polygon(p([[0.45, 0.83], [0.523, 0.796], [0.586, 0.741], [0.626, 0.655], [0.667, 0.631], [0.707, 0.555],
    [0.75, 0.45], [0.811, 0.365], [0.888, 0.334], [0.943, 0.33], [1, 0.355], [1, 1], [0.59, 1], [0.483, 0.905]]), '#aab6c0');
  polygon(p([[0.463, 0.832], [0.532, 0.794], [0.594, 0.732], [0.632, 0.650], [0.677, 0.62], [0.712, 0.548],
    [0.759, 0.432], [0.825, 0.358], [0.905, 0.326], [0.962, 0.331], [1, 0.352], [1, 0.83], [0.877, 0.848],
    [0.813, 0.794], [0.725, 0.805], [0.650, 0.828], [0.605, 0.861], [0.533, 0.884], [0.487, 0.879]]), '#e1e8e7');
  polygon(p([[0.483, 0.823], [0.536, 0.782], [0.608, 0.717], [0.663, 0.624], [0.714, 0.539], [0.76, 0.434],
    [0.825, 0.365], [0.917, 0.33], [1, 0.354], [1, 0.498], [0.94, 0.491], [0.886, 0.528],
    [0.823, 0.508], [0.78, 0.555], [0.738, 0.566], [0.714, 0.642], [0.667, 0.686], [0.631, 0.753], [0.55, 0.812]]), snow);
  polygon(p([[0.551, 0.851], [0.627, 0.798], [0.713, 0.777], [0.797, 0.752], [0.879, 0.769], [0.942, 0.718],
    [1, 0.735], [1, 1], [0.676, 1], [0.636, 0.936], [0.579, 0.911]]), '#c9d6dc');
  polygon(p([[0.592, 0.862], [0.668, 0.824], [0.746, 0.814], [0.815, 0.784], [0.903, 0.819], [0.949, 0.773],
    [1, 0.789], [1, 0.936], [0.884, 0.918], [0.793, 0.935], [0.731, 0.883], [0.679, 0.91]]), '#e0e7e9');

  // Footpaths, rock ledges, and the glacier-white surf trace the hillside.
  polygon(p([[0.809, 0.379], [0.769, 0.432], [0.745, 0.504], [0.736, 0.55], [0.672, 0.636], [0.644, 0.671],
    [0.614, 0.738], [0.574, 0.771], [0.602, 0.760], [0.647, 0.719], [0.67, 0.674], [0.748, 0.588],
    [0.773, 0.516], [0.801, 0.458], [0.85, 0.385]]), '#d8c4b3');
  polygon(p([[0, 0.885], [0.05, 0.891], [0.09, 0.917], [0.168, 0.929], [0.232, 0.965], [0.3, 1], [0, 1]]), '#dce8e9');
  polygon(p([[0, 0.936], [0.091, 0.929], [0.136, 0.947], [0.199, 0.958], [0.24, 0.986], [0.302, 1], [0, 1]]), '#f1f3ee');
  polygon(p([[0, 0.963], [0.077, 0.960], [0.119, 0.973], [0.191, 0.975], [0.248, 1], [0, 1]]), snow);
  rect(width * 0.438, height * 0.851, width * 0.041, 1, '#d7eae4');
  rect(width * 0.398, height * 0.86, width * 0.061, 1, '#b4d5d6');
  rect(width * 0.478, height * 0.8, width * 0.041, 1, '#c8e0de');

  for (let i = 0; i < 85; i++) {
    const x = 0.59 + random() * 0.41;
    const y = 0.84 - (x - 0.59) * 1.02 + random() * 0.27;
    if (y < 0.58 && i % 3) continue;
    rect(x * width, y * height, 2 + (i % 7), 1, ['#b9c6ce', '#d4dcdf', '#f5f3e8', '#c3c9cd'][i % 4]);
  }

  const size = Math.min(width * 0.27, height * 0.51);
  const templeX = width * (width / height < 0.75 ? 0.687 : 0.711);
  const templeY = Math.max(height * 0.156, horizon * 0.80 - size * 0.64);
  paintTemple(draw, templeX, templeY, size, lights);

  for (const [x, y, factor, blue] of [[0.91, 0.434, 0.139, false], [0.935, 0.502, 0.17, true], [0.857, 0.515, 0.11, false],
    [0.874, 0.579, 0.18, true], [0.79, 0.55, 0.135, false], [0.765, 0.631, 0.13, true], [0.895, 0.681, 0.18, false],
    [0.817, 0.715, 0.187, true], [0.705, 0.733, 0.145, false], [0.716, 0.803, 0.14, true], [0.953, 0.791, 0.174, true]]) {
    paintVillageHouse(draw, x * width, y * height, size * factor, size * factor * 0.77, lights, blue);
  }

  for (const [x, y, factor, festive] of [[0.958, 0.437, 0.34, true], [0.70, 0.457, 0.28, true], [0.667, 0.641, 0.15, false],
    [0.73, 0.565, 0.13, false], [0.904, 0.599, 0.19, false], [0.961, 0.674, 0.21, true], [0.642, 0.76, 0.17, true],
    [0.838, 0.721, 0.24, true], [0.925, 0.825, 0.24, false], [0.983, 0.874, 0.29, true], [0.074, 0.986, 0.25, true]]) {
    paintFir(draw, width * x, height * y, Math.max(9, size * factor), lights, festive);
  }

  for (const [x, y] of [[0.765, 0.492], [0.734, 0.552], [0.725, 0.608], [0.657, 0.694], [0.605, 0.775], [0.755, 0.772], [0.887, 0.824]]) {
    const postX = width * x;
    const postY = height * y;
    rect(postX, postY - 7, 1, 7, '#a48778');
    rect(postX - 1, postY - 9, 3, 3, gold);
    rect(postX - 1, postY - 10, 3, 1, '#bc9280');
    rect(postX, postY - 9, 1, 2, fire);
    lights.push([postX, postY - 8]);
  }
}

export function paintWinterCoast(ctx) {
  const { width, height } = ctx.canvas;
  const horizon = Math.round(height * 0.48);
  const random = randomSource(19227);
  const draw = painter(ctx);
  const lights = [];
  paintDusk(draw, width, height, horizon, random);
  paintWater(draw, width, height, horizon, random);
  paintCoast(draw, width, height, horizon, random, lights);
  return { horizon, lights };
}
